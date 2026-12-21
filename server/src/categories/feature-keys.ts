/** Stable keys used by new definitions. Old keys remain accepted at the API boundary. */
export const FEATURE_KEYS = {
  packaging: 'packaging_type',
  equipmentCondition: 'condition',
  originCountry: 'origin_country',
  productionCountry: 'production_country'
} as const

interface FeatureKeyDefinition {
  name: string
}

const legacyKeys: Readonly<Record<string, readonly string[]>> = {
  packaging_options: [FEATURE_KEYS.packaging],
  new_or_used: [FEATURE_KEYS.equipmentCondition],
  country: [FEATURE_KEYS.originCountry, FEATURE_KEYS.productionCountry]
}

/**
 * Resolve a legacy key only using definitions of the current category.
 * An ambiguous or unknown field is left alone for compatibility with old ads.
 */
export function resolveFeatureKey(key: string, definitions: readonly FeatureKeyDefinition[]): string {
  if (definitions.some(definition => definition.name === key)) return key
  const candidates = Object.hasOwn(legacyKeys, key) ? legacyKeys[key] : undefined
  if (!candidates) return key
  const matches = definitions.filter(definition => candidates.includes(definition.name))
  return matches.length === 1 ? matches[0].name : key
}

export function legacyKeysFor(name: string, definitions: readonly FeatureKeyDefinition[]): string[] {
  return Object.keys(legacyKeys).filter(key => key !== name && resolveFeatureKey(key, definitions) === name)
}

const suffixes = ['__unit', '__sellerValue', '__sellerUnit'] as const

export function normalizeFeatureKeys(
  values: Record<string, unknown>,
  definitions: readonly FeatureKeyDefinition[]
): Record<string, unknown> {
  const result = { ...values }
  for (const [key, value] of Object.entries(values)) {
    const suffix = suffixes.find(item => key.endsWith(item)) ?? ''
    const base = suffix ? key.slice(0, -suffix.length) : key
    const target = resolveFeatureKey(base, definitions) + suffix
    if (target === key) continue
    // A current key is authoritative if an older client submits both spellings.
    if (!Object.hasOwn(result, target)) result[target] = value
    delete result[key]
  }
  return result
}
