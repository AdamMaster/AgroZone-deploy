import type { FeatureFiltersMap } from '../types/filter.types'

export function readFeatureFilterValue(
  values: FeatureFiltersMap,
  feature: { name: string; legacyKeys?: readonly string[] }
) {
  if (Object.hasOwn(values, feature.name)) return values[feature.name]
  const alias = feature.legacyKeys?.find(key => Object.hasOwn(values, key))
  return alias ? values[alias] : undefined
}
