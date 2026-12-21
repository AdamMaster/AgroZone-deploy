import { expect, it } from '@jest/globals'
import { FEATURE_KEYS, normalizeFeatureKeys, resolveFeatureKey } from './feature-keys'
import { CATEGORIES_DATA, type CategoryInput } from '../../prisma/data/categories'

it('resolves equivalent legacy keys without conflating country of production and origin', () => {
  expect(resolveFeatureKey('country', [{ name: FEATURE_KEYS.productionCountry }])).toBe(FEATURE_KEYS.productionCountry)
  expect(resolveFeatureKey('country', [{ name: FEATURE_KEYS.originCountry }])).toBe(FEATURE_KEYS.originCountry)
  expect(
    resolveFeatureKey('country', [{ name: FEATURE_KEYS.originCountry }, { name: FEATURE_KEYS.productionCountry }])
  ).toBe('country')
  expect(resolveFeatureKey('physical_state', [{ name: 'thermal_state' }])).toBe('physical_state')
  expect(resolveFeatureKey('packaging_description', [{ name: FEATURE_KEYS.packaging }])).toBe('packaging_description')
  expect(resolveFeatureKey('packaging_form', [{ name: FEATURE_KEYS.packaging }])).toBe('packaging_form')
})

it('preserves scalar and array legacy values, auxiliary values and unknown keys', () => {
  const values = {
    packaging_options: ['Мешок', 'Ящик'],
    new_or_used: 'Б/у',
    country: 'Россия',
    country__unit: 'legacy',
    other: 42
  }
  const definitions = [
    { name: FEATURE_KEYS.packaging },
    { name: FEATURE_KEYS.equipmentCondition },
    { name: FEATURE_KEYS.originCountry }
  ]
  expect(normalizeFeatureKeys(values, definitions)).toEqual({
    packaging_type: ['Мешок', 'Ящик'],
    condition: 'Б/у',
    origin_country: 'Россия',
    origin_country__unit: 'legacy',
    other: 42
  })
  expect(normalizeFeatureKeys({ packaging_options: 'Мешок', packaging_type: ['Ящик'] }, definitions)).toEqual({
    packaging_type: ['Ящик']
  })
  expect(normalizeFeatureKeys({ packaging_options: 'Мешок' }, [])).toEqual({ packaging_options: 'Мешок' })
})

it('uses canonical keys and one packaging type in every source category', () => {
  let packagingCount = 0
  const visit = (categories: CategoryInput[]) => {
    for (const category of categories) {
      const fields = category.categoryFeatures ?? []
      expect(new Set(fields.map(f => f.name)).size).toBe(fields.length)
      expect(fields.some(f => ['packaging_options', 'new_or_used', 'country'].includes(f.name))).toBe(false)
      for (const field of fields.filter(f => f.name === FEATURE_KEYS.packaging)) {
        expect(field.type).toBe('MULTI_SELECT')
        packagingCount++
      }
      visit(category.children ?? [])
    }
  }
  visit(CATEGORIES_DATA)
  expect(packagingCount).toBeGreaterThan(300)
})
