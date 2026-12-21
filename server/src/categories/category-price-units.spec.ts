import { expect, it } from '@jest/globals'
import { CATEGORIES_DATA, validateCategories, type CategoryInput } from '../../prisma/data/categories'
import { PriceUnit } from '@/generated/prisma/enums'

const flatten = (categories: readonly CategoryInput[]): CategoryInput[] =>
  categories.flatMap(category => [category, ...flatten(category.children ?? [])])

it('defines valid and ordered price units explicitly for every selectable category', () => {
  const categories = flatten(CATEGORIES_DATA)
  const leaves = categories.filter(category => !category.children?.length)
  expect(leaves.length).toBeGreaterThan(500)
  for (const category of categories) {
    expect(category.priceUnits.length).toBeGreaterThan(0)
    expect(new Set(category.priceUnits).size).toBe(category.priceUnits.length)
    expect(category.priceUnits.every(unit => Object.hasOwn(PriceUnit, unit))).toBe(true)
  }
  expect(leaves.find(category => category.id === 'cat_0abat4y')?.priceUnits).toEqual([
    'TON',
    'LITER',
    'KG',
    'M3',
    'ITEM'
  ])
  expect(leaves.find(category => category.id === 'cat_0hcxiwr')?.priceUnits).toEqual(['KG', 'LITER', 'ITEM'])
})

it('rejects empty, duplicate or unrecognized price units instead of falling back to ITEM', () => {
  const leaf = flatten(CATEGORIES_DATA).find(category => !category.children?.length)!
  for (const priceUnits of [[], ['KG', 'KG'], ['UNKNOWN']] as PriceUnit[][]) {
    expect(validateCategories([{ ...leaf, priceUnits }])).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'INVALID_PRICE_UNITS', severity: 'error' })])
    )
  }
})
