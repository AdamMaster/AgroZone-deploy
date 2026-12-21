import { expect, it } from '@jest/globals'
import { featureRangeErrors } from './feature-range'
import { numericFeatureFilter } from '../ads/utils/numeric-feature-filter.util'

const weight = {
  name: 'package_weight',
  label: 'Масса упаковки',
  perPack: true,
  type: 'NUMBER',
  units: ['кг', 'г', 'т'],
  min: 0
}

it('accepts multiple weights, their chosen unit, and old scalar values', () => {
  expect(featureRangeErrors([weight], { package_weight: [15, 25, 50], package_weight__unit: 'кг' })).toEqual([])
  expect(featureRangeErrors([weight], { package_weight: [0.5, 1, 2], package_weight__unit: 'г' })).toEqual([])
  expect(featureRangeErrors([weight], { package_weight: 50 })).toEqual([])
  expect(featureRangeErrors([weight], { package_weight: null })).toEqual([])
})

it.each([
  { values: [0, 25] },
  { values: [-1, 15] },
  { values: ['25'] },
  { values: [true] },
  { values: [null] },
  { values: [Infinity] }
])('rejects invalid packaging values %p', ({ values }) => {
  expect(featureRangeErrors([weight], { package_weight: values, package_weight__unit: 'кг' })).not.toEqual([])
})

it('rejects unsupported units and fractional piece counts', () => {
  expect(featureRangeErrors([weight], { package_weight: [15, 25], package_weight__unit: 'л' })).not.toEqual([])
  const count = { ...weight, name: 'quantity_per_pack', units: ['шт.'] }
  expect(featureRangeErrors([count], { quantity_per_pack: [12, 24] })).toEqual([])
  expect(featureRangeErrors([count], { quantity_per_pack: [1.5] })).not.toEqual([])
})

it('filters each weight independently, converting stored units and requiring both bounds for one element', () => {
  const query = numericFeatureFilter('package_weight', weight.units, { min: 20, max: 30, unit: 'кг' })
  expect(query?.sql).toContain('jsonb_array_elements_text')
  expect(query?.sql).toContain('WHERE n >= ?::numeric * ?::numeric AND n <= ?::numeric * ?::numeric')
  expect(query?.values).toContain('package_weight__unit')
  expect(query?.values).toContain(1000)
})
