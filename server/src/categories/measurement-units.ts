import { isDeepStrictEqual } from 'node:util'

/** Scale factors use a common base within each physical dimension. */
const groups: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  mass: { г: 1, кг: 1000, т: 1_000_000 },
  volume: { мл: 1, л: 1000, 'м³': 1_000_000 },
  area: { 'м²': 1, сотка: 100, га: 10_000 },
  length: { мм: 1, см: 10, м: 1000, км: 1_000_000, мкм: 0.001 },
  power: { кВт: 1, 'л.с.': 0.7355 },
  // Calendar durations are approximate, consistent with the existing catalogue convention.
  time: { 'дн.': 1, 'нед.': 7, 'мес.': 30, год: 365 },
  count: { 'шт.': 1, 'дес.': 10 },
  animals: { 'гол.': 1 }
}

export const UNIT_ALIASES: Readonly<Record<string, string>> = { лет: 'год', Га: 'га', Сотка: 'сотка' }

const registry = new Map(
  Object.entries(groups).flatMap(([dimension, units]) =>
    Object.entries(units).map(([unit, factor]) => [unit, { dimension, factor }] as const)
  )
)

export function canonicalUnit(unit: string): string {
  return Object.hasOwn(UNIT_ALIASES, unit) ? UNIT_ALIASES[unit] : unit
}

export function unitDefinition(unit: string): { dimension: string; factor: number } {
  const name = canonicalUnit(unit)
  return registry.get(name) ?? { dimension: 'unit:' + name, factor: 1 }
}

export function normalizeUnits(units: readonly string[]): string[] {
  return [...new Set(units.map(canonicalUnit))]
}

export function compatibleUnits(first: string, second: string): boolean {
  return unitDefinition(first).dimension === unitDefinition(second).dimension
}

export function convertUnit(value: number, from: string, to: string): number | undefined {
  if (!compatibleUnits(from, to)) return undefined
  return (value * unitDefinition(from).factor) / unitDefinition(to).factor
}

export function getUnitPolicy(rawUnits: readonly string[]) {
  const units = normalizeUnits(rawUnits)
  const aliases = Object.fromEntries(Object.entries(UNIT_ALIASES).filter(([, current]) => units.includes(current)))
  // Only fully homogeneous fields have a canonical storage scale. Mixed fields
  // retain the seller's number and selected unit, without implicit conversion.
  const factors =
    units.length && units.every(unit => compatibleUnits(unit, units[0]))
      ? Object.fromEntries(units.map(unit => [unit, unitDefinition(unit).factor]))
      : undefined
  return { units, unitAliases: aliases, unitFactors: factors }
}

export function unitSpellings(unit: string): string[] {
  const canonical = canonicalUnit(unit)
  return [canonical, ...Object.keys(UNIT_ALIASES).filter(alias => UNIT_ALIASES[alias] === canonical)]
}

/** Explicitly supported choices between distinct physical dimensions. */
const mixedDimensions: Readonly<Record<string, readonly string[]>> = {
  package_size: ['mass', 'volume', 'count'],
  package_weight: ['mass', 'volume'],
  batch_weight: ['mass', 'volume', 'count'],
  batch_volume: ['mass', 'volume'],
  capacity: ['mass', 'volume']
}

export function isSupportedMixedUnits(name: string, units: readonly string[]): boolean {
  const permitted = mixedDimensions[name]
  const dimensions = new Set(units.map(unit => unitDefinition(unit).dimension))
  return dimensions.size <= 1 || (!!permitted && [...dimensions].every(dimension => permitted.includes(dimension)))
}

/** Explicitly record the default for newly submitted values, preserving old data on unrelated edits. */
export function recordMeasurementUnits(
  values: Record<string, unknown>,
  definitions: readonly { name: string; type: string; units?: readonly string[] }[],
  previous?: unknown
): Record<string, unknown> {
  const result = { ...values }
  const old = previous && typeof previous === 'object' ? (previous as Record<string, unknown>) : undefined
  for (const field of definitions) {
    if (field.type !== 'NUMBER' || !field.units?.length || values[field.name] == null || values[field.name] === '')
      continue
    const name = field.name
    const key = name + '__unit'
    if (
      old &&
      ['', '__unit', '__sellerValue', '__sellerUnit'].every(suffix =>
        isDeepStrictEqual(old[name + suffix], values[name + suffix])
      )
    )
      continue
    const selected = values[key]
    if (selected === undefined || selected === null) result[key] = canonicalUnit(field.units[0])
    else if (typeof selected === 'string') result[key] = canonicalUnit(selected)
    const sellerKey = name + '__sellerUnit'
    if (typeof values[sellerKey] === 'string') result[sellerKey] = canonicalUnit(values[sellerKey])
  }
  return result
}

/** A feed may specify a unit, or omit it and use the category's default. */
export function parseMeasurement(
  raw: string,
  rawUnits: readonly string[]
): { value: number; unit?: string } | undefined {
  const match = raw.trim().match(/^([-+]?(?:\d+(?:[.,]\d+)?|[.,]\d+))\s*(.*?)$/)
  if (!match) return undefined
  const value = Number(match[1].replace(',', '.'))
  if (!Number.isFinite(value)) return undefined
  const units = normalizeUnits(rawUnits)
  const unit = match[2] ? canonicalUnit(match[2]) : units[0]
  if (unit && !units.includes(unit)) {
    const compatible = units.find(candidate => compatibleUnits(unit, candidate))
    if (!compatible) return undefined
    const converted = convertUnit(value, unit, compatible)
    if (converted === undefined || !Number.isFinite(converted)) return undefined
    return { value: Number(converted.toPrecision(15)), unit: compatible }
  }
  return { value, unit }
}
