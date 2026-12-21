import type { CategoryFeature } from '@/features/categories/types/category.types'

import { convertToCanonical, isConvertible, normalizeUnit } from '@/shared/utils/unit-conversion'

import { parsePackageValues } from './package-values'
import { preparePackaging } from './packaging'

export type FeatureValues = Record<string, unknown>

// Служебные поля значения характеристики: выбранная единица и исходное
// значение продавца до пересчёта (для показа «130 л.с. (≈95.62 кВт)»).
const FEATURE_VALUE_SUFFIXES = ['__unit', '__sellerValue', '__sellerUnit'] as const

export const unitKey = (name: string) => `${name}__unit`

const baseFeatureName = (key: string): string =>
  FEATURE_VALUE_SUFFIXES.reduce((name, suffix) => (key.endsWith(suffix) ? key.slice(0, -suffix.length) : name), key)

// Сменили категорию — оставляем значения только тех характеристик, что есть
// в обеих категориях под тем же именем и с тем же типом; остальное —
// мусор прежней категории, на сервер он уйти не должен. Как
// reconcileCategoryFeatures сайта.
export function reconcileCategoryFeatures(
  values: FeatureValues | undefined,
  oldFeatures: readonly CategoryFeature[],
  newFeatures: readonly CategoryFeature[]
): FeatureValues {
  if (!values) return {}

  const oldTypeByName = new Map(oldFeatures.map(feature => [feature.name, feature.type]))
  const keptNames = new Set(
    newFeatures.filter(feature => oldTypeByName.get(feature.name) === feature.type).map(feature => feature.name)
  )

  return Object.fromEntries(Object.entries(values).filter(([key]) => keptNames.has(baseFeatureName(key))))
}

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

// Перед отправкой числа с выбранной единицей приводятся к канонической
// (если величина одна), а исходное значение продавца запоминается рядом —
// как normalizeFeatureUnits сайта. После этого значение
// values[name] всегда выражено в единице values[name__unit].
export function normalizeFeatureUnits(
  values: FeatureValues | undefined,
  features: readonly CategoryFeature[],
  original?: FeatureValues
): FeatureValues {
  if (!values) return {}

  const result: FeatureValues = { ...values }

  // При правке другого поля сохраняем исходные единицы, точность и старые значения.
  const initial = original && restoreSellerUnits(original)
  const unchanged = (name: string) => {
    if (!initial || initial[unitKey(name)] !== values[unitKey(name)]) return false
    const before = initial[name]
    const after = values[name]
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

    const raw = values[feature.name]
    if (raw === null || raw === undefined || raw === '') continue

    // Список фасовок хранится в выбранной единице без потери точности.
    if (feature.perPack && Array.isArray(raw)) {
      const parsed = parsePackageValues(raw)
      if (!parsed) continue
      result[feature.name] = parsed.length ? parsed : null
      const key = feature.name + '__unit'
      if (parsed.length) result[key] = normalizeUnit(String(values[key] ?? feature.units[0]), feature.unitAliases)
      else delete result[key]
      delete result[feature.name + '__sellerValue']
      delete result[feature.name + '__sellerUnit']
      continue
    }

    const value = Number(raw)
    if (!Number.isFinite(value)) continue

    const canonicalUnit = feature.units[0]
    const chosenUnit = normalizeUnit(String(values[unitKey(feature.name)] ?? canonicalUnit), feature.unitAliases)
    const convertible = feature.units.includes(chosenUnit) && isConvertible(feature.units, feature.unitFactors)
    const sellerValueKey = `${feature.name}__sellerValue`
    const sellerUnitKey = `${feature.name}__sellerUnit`

    result[feature.name] = convertible
      ? convertToCanonical(value, chosenUnit, canonicalUnit, feature.unitFactors)
      : value
    result[unitKey(feature.name)] = convertible ? canonicalUnit : chosenUnit

    if (convertible && chosenUnit !== canonicalUnit) {
      result[sellerValueKey] = value
      result[sellerUnitKey] = chosenUnit
    } else {
      // Продавец выбрал каноническую единицу (в том числе вернул её при
      // повторной правке) — прежний «исходно введено в …» уже неверен.
      delete result[sellerValueKey]
      delete result[sellerUnitKey]
    }
  }

  const packaging = features.find(feature => feature.aliases)
  if (packaging && !unchanged(packaging.name)) preparePackaging(result, features)
  return result
}
