import type { UseFormSetError } from 'react-hook-form'
import { toast } from 'sonner-native'

import type { CategoryFeature } from '@/features/categories/types/category.types'

import type { AdFormFields } from '../schemas/ad-form.schema'
import { normalizeFeatureUnits } from './feature-values'

function packageRangeError(
  feature: { label: string; units?: readonly string[]; min?: number | null; max?: number | null },
  values: unknown[],
  unit: unknown
): string | undefined {
  if (typeof unit !== 'string' || !feature.units?.includes(unit))
    return '«' + feature.label + '»: неверная единица измерения'
  if (values.some(value => typeof value !== 'number' || !Number.isFinite(value) || value <= 0))
    return '«' + feature.label + '»: укажите положительные числа'
  if (unit === 'шт.' && values.some(value => !Number.isInteger(value)))
    return '«' + feature.label + '»: укажите целое количество'
  return undefined
}

function featureRangeError(feature: CategoryFeature, raw: unknown): string | undefined {
  const { type, min, max, label } = feature
  if (type !== 'NUMBER' || (min == null && max == null) || raw == null || raw === '') return
  const value = typeof raw === 'string' && /^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(raw.trim()) ? Number(raw) : raw
  if (typeof value !== 'number' || !Number.isFinite(value)) return `«${label}»: введите число`
  if ((min == null || value >= min) && (max == null || value <= max)) return
  const bounds = [min != null && `от ${min}`, max != null && `до ${max}`, feature.units?.[0]]
  return `«${label}»: допустимое значение ${bounds.filter(Boolean).join(' ')}`
}

export function validateFeatureBounds(
  values: Record<string, unknown> | undefined,
  features: readonly CategoryFeature[],
  setError: UseFormSetError<AdFormFields>
): boolean {
  const normalized = normalizeFeatureUnits(values, features)
  let firstError: string | undefined
  for (const feature of features) {
    const raw = normalized[feature.name]
    const unit = normalized[feature.name + '__unit'] ?? feature.units?.[0]
    const message =
      feature.perPack && Array.isArray(raw) ? packageRangeError(feature, raw, unit) : featureRangeError(feature, raw)
    if (!message) continue
    setError(`categoryFeatures.${feature.name}`, { type: 'range', message }, { shouldFocus: !firstError })
    firstError ??= message
  }
  if (firstError) toast.error(firstError)
  return !firstError
}
