import { expect, it } from '@jest/globals'
import { categoryProfiles } from './catalog-profiles'
import { categoryPriceUnits } from './price-units'

it('сохраняет единицу по умолчанию и не дублирует варианты', () => {
  for (const [id, profile] of categoryProfiles) {
    const units = categoryPriceUnits(id, ['ITEM'])
    expect(units[0]).toBe('ITEM')
    expect(units.includes('PIECE')).toBe(Boolean(profile.supply && profile.supply.units !== 'гол.'))
    expect(categoryPriceUnits(id, units)).toEqual(units)
  }
})

it('разделяет цену за штуку и за весь лот в товарах с несколькими единицами', () => {
  const id = 'cat_01wc55w'
  expect(categoryPriceUnits(id, ['LITER', 'KG', 'ITEM'])).toEqual(['LITER', 'KG', 'PIECE', 'ITEM'])
  expect(categoryPriceUnits(id, ['KG', 'TON'])).toEqual(['KG', 'TON', 'PIECE', 'ITEM'])
  expect(categoryPriceUnits(id, ['HEAD', 'ITEM'])).toEqual(['HEAD', 'ITEM'])
  expect(categoryPriceUnits('unknown', ['HOUR'])).toEqual(['HOUR'])
  expect(categoryPriceUnits('unknown', ['KG', 'KG', 'TON'])).toEqual(['KG', 'TON'])
})
