import { expect, it } from '@jest/globals'
import {
  canonicalUnit,
  compatibleUnits,
  convertUnit,
  getUnitPolicy,
  parseMeasurement,
  recordMeasurementUnits
} from './measurement-units'
import { featureRangeErrors } from './feature-range'

it('defines one consistent conversion policy for homogeneous and mixed choices', () => {
  expect(canonicalUnit('лет')).toBe('год')
  expect(getUnitPolicy(['Га', 'Сотка', 'м²'])).toEqual({
    units: ['га', 'сотка', 'м²'],
    unitAliases: { Га: 'га', Сотка: 'сотка' },
    unitFactors: { га: 10000, сотка: 100, 'м²': 1 }
  })
  expect(getUnitPolicy(['кг', 'т', 'л']).unitFactors).toBeUndefined()
  expect(convertUnit(1, 'г', 'т')).toBe(0.000001)
  expect(convertUnit(2, 'дес.', 'шт.')).toBe(20)
  expect(convertUnit(1, 'Га', 'Сотка')).toBe(100)
  expect(convertUnit(2, 'кг', 'л')).toBeUndefined()
  expect(compatibleUnits('гол.', 'шт.')).toBe(false)
})

it('preserves legacy values on unrelated edits and records units for new measurements', () => {
  const definition = { name: 'quantity', type: 'NUMBER', units: ['кг', 'л'] }
  const old = { quantity: 25 }
  expect(recordMeasurementUnits(old, [definition], old)).toEqual(old)
  expect(recordMeasurementUnits({ quantity: 26 }, [definition], old)).toEqual({ quantity: 26, quantity__unit: 'кг' })
  expect(recordMeasurementUnits({ quantity: 25, quantity__unit: 'л' }, [definition])).toEqual({
    quantity: 25,
    quantity__unit: 'л'
  })
  expect(
    recordMeasurementUnits({ area: 3, area__unit: 'Га' }, [{ name: 'area', type: 'NUMBER', units: ['га'] }])
  ).toEqual({ area: 3, area__unit: 'га' })
})

it('validates numeric values, compatible bounds, quantities, and unchanged legacy records', () => {
  const feature = { name: 'weight', label: 'Вес', type: 'NUMBER', units: ['кг', 'г'], min: 1, max: 10 }
  expect(featureRangeErrors([feature], { weight: 1500, weight__unit: 'г' })).toEqual([])
  expect(featureRangeErrors([feature], { weight: 500, weight__unit: 'г' })).not.toEqual([])
  expect(featureRangeErrors([feature], { weight: 2, weight__unit: 'л' })).not.toEqual([])
  const legacy = { weight: 'неизвестно' }
  expect(featureRangeErrors([feature], legacy, legacy)).toEqual([])
  expect(featureRangeErrors([feature], legacy)).not.toEqual([])
  const count = { name: 'quantity', label: 'Количество', type: 'NUMBER', units: ['шт.', 'дес.'] }
  expect(featureRangeErrors([count], { quantity: 1.5, quantity__unit: 'дес.' })).toEqual([])
  expect(featureRangeErrors([count], { quantity: 1.5, quantity__unit: 'шт.' })).not.toEqual([])
})

it('parses feed units explicitly without converting between dimensions', () => {
  expect(parseMeasurement('2,5 т', ['кг', 'т'])).toEqual({ value: 2.5, unit: 'т' })
  expect(parseMeasurement('2 Га', ['га', 'м²'])).toEqual({ value: 2, unit: 'га' })
  expect(parseMeasurement('2 л', ['кг', 'т'])).toBeUndefined()
  expect(parseMeasurement('2 т', ['кг'])).toEqual({ value: 2000, unit: 'кг' })
  expect(parseMeasurement('25', ['кг', 'л'])).toEqual({ value: 25, unit: 'кг' })
})
