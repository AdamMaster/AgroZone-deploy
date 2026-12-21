import { convertToCanonical, isConvertible, normalizeUnit } from '@/shared/utils'

import { ICategoryFeature } from '../types/ad.types'
import { parsePackageValues } from './package-values'
import { preparePackaging } from './packaging'

type FeatureValues = Record<string, unknown>
const unitKey = (name: string) => name + '__unit'

// Объявление открыли на правку — в полях то, что вводил продавец («130
// л.с.»), а не пересчитанное («95.62 кВт»); при сохранении
// normalizeFeatureUnits посчитает заново то же самое.
export function restoreSellerUnits(values: FeatureValues): FeatureValues {
  const result: FeatureValues = { ...values }

  for (const key of Object.keys(values)) {
    if (!key.endsWith('__sellerValue')) continue

    const name = key.slice(0, -'__sellerValue'.length)
    const sellerUnit = values[`${name}__sellerUnit`]
    if (typeof sellerUnit !== 'string' || typeof values[key] !== 'number' || typeof values[name] !== 'number') continue

    result[name] = values[key]
    result[unitKey(name)] = sellerUnit
    delete result[key]
    delete result[`${name}__sellerUnit`]
  }

  return result
}

/**
 * Приводит числовые характеристики объявления к канонической единице
 * перед отправкой на сервер.
 *
 * dynamic-field.tsx для NUMBER-полей с несколькими единицами на выбор
 * (например power: ['кВт', 'л.с.']) пишет в форму как само число
 * (`categoryFeatures.power`), так и выбранную единицу отдельным полем
 * (`categoryFeatures.power__unit`) — раньше единица нигде не сохранялась
 * и не показывалась вовсе (см. обсуждение с пользователем). Тут, перед
 * отправкой формы, оба поля сводятся в одну пару: числовое значение
 * пересчитывается в каноническую единицу (units[0] у фичи), если единицы
 * физически совместимы (см. isConvertible в unit-conversion.ts) — тогда
 * `power__unit` в итоге всегда равен канонической единице. Если единицы
 * разной физической природы (например package_size: ['мл', 'л', 'г',
 * 'кг'] — выбор между объёмом и массой, а не единицы одной величины) —
 * пересчёт не производится, число остаётся как ввёл продавец, но выбранная
 * единица всё равно сохраняется — только уже как есть, без конвертации.
 * В обоих случаях после normalizeFeatureUnits верно: значение
 * `categoryFeatures[name]` всегда выражено именно в той единице, что
 * указана в `categoryFeatures[name + '__unit']`.
 *
 * Технические (не относящиеся к товару) `${name}__unit`-поля не мешают
 * бэкенду: AdsService.resolveFeatureFilters сверяет ключи с реальными
 * CategoryFeature.name текущей категории и молча игнорирует всё
 * незнакомое (в т.ч. "power__unit" — там просто нет такой фичи).
 *
 * `${name}__sellerValue` / `${name}__sellerUnit` (задача U3, ROADMAP.md) —
 * когда продавец вводил значение НЕ в канонической единице (130 л.с., а не
 * 95.62 кВт), пересчёт в каноническую — это удобно для фильтров/сортировки
 * по диапазону (нужна одна единица для сравнения), но теряет то "круглое"
 * число, с которым продавец реально работал. Запоминаем его отдельно —
 * только для показа на странице объявления (см. formatFeatureValue:
 * "130 л.с. (≈95.62 кВт)"), в фильтрах эти поля не участвуют по той же
 * причине, что и `__unit` выше — резолвер их просто не знает.
 */
export function normalizeFeatureUnits(
  categoryFeatures: Record<string, unknown> | undefined,
  features: ICategoryFeature[],
  original?: FeatureValues
): Record<string, unknown> {
  if (!categoryFeatures) return {}

  const result: Record<string, unknown> = { ...categoryFeatures }

  // При правке другого поля сохраняем исходные единицы, точность и старые значения.
  const initial = original && restoreSellerUnits(original)
  const unchanged = (name: string) => {
    if (!initial || initial[unitKey(name)] !== categoryFeatures[unitKey(name)]) return false
    const before = initial[name]
    const after = categoryFeatures[name]
    return (
      before === after ||
      (Array.isArray(before) &&
        Array.isArray(after) &&
        before.length === after.length &&
        before.every((item, index) => item === after[index]))
    )
  }

  if (original) {
    for (const key of Object.keys(original)) {
      if (!key.endsWith('__sellerValue')) continue
      const name = key.slice(0, -'__sellerValue'.length)
      if (!unchanged(name)) continue
      for (const suffix of ['', '__unit', '__sellerValue', '__sellerUnit']) {
        const field = name + suffix
        if (Object.hasOwn(original, field)) result[field] = original[field]
        else delete result[field]
      }
    }
  }

  for (const feature of features) {
    if (unchanged(feature.name)) continue
    if (feature.type !== 'NUMBER' || !feature.units?.length) continue

    const raw = categoryFeatures[feature.name]
    if (raw === null || raw === undefined || raw === '') continue

    // Список фасовок хранится в выбранной единице без потери точности.
    if (feature.perPack && Array.isArray(raw)) {
      const parsed = parsePackageValues(raw)
      if (!parsed) continue
      result[feature.name] = parsed.length ? parsed : null
      const key = feature.name + '__unit'
      if (parsed.length)
        result[key] = normalizeUnit(String(categoryFeatures[key] ?? feature.units[0]), feature.unitAliases)
      else delete result[key]
      delete result[feature.name + '__sellerValue']
      delete result[feature.name + '__sellerUnit']
      continue
    }

    const value = Number(raw)
    if (!Number.isFinite(value)) continue

    const canonicalUnit = feature.units[0]
    const chosenUnit = normalizeUnit(
      String(categoryFeatures[unitKey(feature.name)] ?? canonicalUnit),
      feature.unitAliases
    )
    const convertible = feature.units.includes(chosenUnit) && isConvertible(feature.units, feature.unitFactors)
    const sellerValueKey = `${feature.name}__sellerValue`
    const sellerUnitKey = `${feature.name}__sellerUnit`

    // Единицы физически несовместимы (объём/масса и т.п.) — пересчёт не
    // производится (см. convertToCanonical), сохраняем ровно то, что
    // ввёл продавец, и подписываем именно chosenUnit, а не canonicalUnit.
    result[feature.name] = convertible
      ? convertToCanonical(value, chosenUnit, canonicalUnit, feature.unitFactors)
      : value
    result[`${feature.name}__unit`] = convertible ? canonicalUnit : chosenUnit

    if (convertible && chosenUnit !== canonicalUnit) {
      result[sellerValueKey] = value
      result[sellerUnitKey] = chosenUnit
    } else {
      // Продавец либо и так выбрал каноническую единицу, либо переключил
      // её на каноническую при повторном редактировании — не оставляем
      // задел от предыдущего сохранения, иначе на странице объявления
      // показался бы устаревший "исходно введено в ..." пересчёт.
      delete result[sellerValueKey]
      delete result[sellerUnitKey]
    }
  }

  const packaging = features.find(feature => feature.aliases)
  if (packaging && !unchanged(packaging.name)) preparePackaging(result, features)
  return result
}
