import { isDeepStrictEqual } from 'node:util'
import { canonicalUnit, unitDefinition, normalizeUnits, convertUnit } from './measurement-units'
import { categoryProfiles } from './catalog-profiles'

type BoundedFeature = {
  name: string
  label: string
  type: string
  units?: readonly string[]
  min?: number | null
  max?: number | null
  perPack?: boolean
}

export function featureRangeError(feature: BoundedFeature, raw: unknown): string | undefined {
  const { type, min, max, label } = feature
  if (type !== 'NUMBER' || (min == null && max == null) || raw == null || raw === '') return
  const value = typeof raw === 'string' && /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(raw.trim()) ? Number(raw) : raw
  if (typeof value !== 'number' || !Number.isFinite(value)) return `«${label}»: введите число`
  if ((min == null || value >= min) && (max == null || value <= max)) return
  const bounds = [min != null && `от ${min}`, max != null && `до ${max}`, feature.units?.[0]]
  return `«${label}»: допустимое значение ${bounds.filter(Boolean).join(' ')}`
}

export function featureRangeErrors(
  definitions: readonly BoundedFeature[],
  values: unknown,
  previous?: unknown
): string[] {
  if (!values || typeof values !== 'object') return []
  const fields = values as Record<string, unknown>
  const old = previous && typeof previous === 'object' ? (previous as Record<string, unknown>) : undefined
  const errors: string[] = []
  for (const feature of definitions) {
    if (feature.type !== 'NUMBER') continue
    const raw = fields[feature.name]
    if (raw == null || raw === '') continue
    // Existing values are preserved on unrelated edits and publication/renewal.
    if (
      old &&
      ['', '__unit', '__sellerValue', '__sellerUnit'].every(suffix =>
        isDeepStrictEqual(old[feature.name + suffix], fields[feature.name + suffix])
      )
    )
      continue

    const units = normalizeUnits(feature.units ?? [])
    const selected = fields[feature.name + '__unit']
    const unit = typeof selected === 'string' ? canonicalUnit(selected) : units[0]
    if (
      selected != null &&
      (typeof selected !== 'string' || !unit || (feature.units !== undefined && !units.includes(unit)))
    ) {
      errors.push('«' + feature.label + '»: неверная единица измерения')
      continue
    }

    if (feature.name === 'caliber' && Array.isArray(raw)) {
      if (raw.some(value => typeof value !== 'string' || !/^\d+\+?$/.test(value))) {
        errors.push('«' + feature.label + '»: укажите калибр числом')
      }
      continue
    }

    const multiple = feature.perPack && Array.isArray(raw)
    const inputs = multiple ? raw : [raw]
    for (const input of inputs) {
      const value =
        typeof input === 'string' && !multiple && /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(input.trim())
          ? Number(input)
          : input
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        errors.push('«' + feature.label + '»: введите число')
        break
      }
      if (feature.perPack && value <= 0) {
        errors.push('«' + feature.label + '»: укажите положительные числа')
        break
      }
      if (
        unit &&
        (unitDefinition(unit).dimension === 'count' || unitDefinition(unit).dimension === 'animals') &&
        !Number.isInteger(value * unitDefinition(unit).factor)
      ) {
        errors.push('«' + feature.label + '»: укажите целое количество')
        break
      }
      // Bounds are defined in the first unit when compatible. Zero bounds
      // (non-negative quantity) also apply to choices of other dimensions.
      const converted = unit && units[0] ? convertUnit(value, unit, units[0]) : value
      if (
        converted === undefined &&
        ((feature.min != null && feature.min !== 0) || (feature.max != null && feature.max !== 0))
      ) {
        errors.push('«' + feature.label + '»: неверная единица для диапазона')
        break
      }
      const error = featureRangeError(feature, converted ?? value)
      if (error) {
        errors.push(error)
        break
      }
    }
  }
  return errors
}

// Проверяем только ввод продавца. Старые объявления можно продлевать без пересмотра объёмов.
export function saleQuantityError(categoryId: string, values: unknown, previous?: unknown): string | undefined {
  const supply = categoryProfiles.get(categoryId)?.supply
  if (!supply || !values || typeof values !== 'object') return
  const data = values as Record<string, unknown>
  const old = previous as Record<string, unknown> | undefined
  const allowed = normalizeUnits(supply.units.split(' '))
  const keys = [supply.key, 'minimum_order']
  const unitOf = (record: Record<string, unknown>, key: string) => {
    const unit = record[key + '__unit'] ?? allowed[0]
    if (typeof unit !== 'string') return ''
    return allowed[0] === 'гол.' && unit === 'шт.' ? 'гол.' : canonicalUnit(unit)
  }
  if (
    old &&
    keys.every(
      key =>
        (old[key] === data[key] || Number(old[key]) === Number(data[key])) && unitOf(old, key) === unitOf(data, key)
    )
  )
    return

  let stock: { dimension: string; value: number } | undefined
  for (const key of keys) {
    const raw = data[key]
    if (raw == null || raw === '') continue
    const unit = unitOf(data, key)
    const conversion = unitDefinition(unit)
    const label = key === supply.key ? 'В наличии' : 'Продажа от'
    if (!allowed.includes(unit)) return 'Проверьте единицу измерения поля «' + label + '»'
    const { dimension, factor } = conversion
    const value = Number(raw) * factor
    if (!['string', 'number'].includes(typeof raw) || !Number.isFinite(value) || value <= 0) {
      return 'В поле «' + label + '» укажите число больше нуля'
    }
    if ((dimension === 'count' || dimension === 'animals') && !Number.isInteger(value))
      return 'Укажите целое количество товара'
    if (key === supply.key) stock = { dimension, value }
    else if (stock) {
      if (stock.dimension !== dimension) return 'Выберите одинаковые единицы для «В наличии» и «Продажа от»'
      if (value > stock.value + Number.EPSILON * stock.value) return 'Минимальный заказ больше количества в наличии'
    }
  }
}
