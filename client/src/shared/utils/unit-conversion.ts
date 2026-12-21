type UnitFactors = Readonly<Record<string, number>>

export function normalizeUnit(unit: string, aliases?: Readonly<Record<string, string>>): string {
  return aliases && Object.hasOwn(aliases, unit) ? aliases[unit] : unit
}

/** Conversion policy is supplied by the category API. Mixed dimensions have no factors. */
export function isConvertible(units: readonly string[], factors?: UnitFactors): boolean {
  return units.length <= 1 || (!!factors && units.every(unit => Object.hasOwn(factors, unit)))
}

export function convertToCanonical(value: number, from: string, to: string, factors?: UnitFactors): number {
  if (from === to || !factors || !Object.hasOwn(factors, from) || !Object.hasOwn(factors, to)) return value
  // Remove floating-point noise while retaining small positive values.
  return Number((value * (factors[from] / factors[to])).toPrecision(15))
}
