import { expect, it } from '@jest/globals'
import { plainToInstance } from 'class-transformer'
import { validateSync } from 'class-validator'
import { UpdateAdDto } from './update-ad.dto'
import { adPricePatch, toStoredAdPrice } from '../utils/ad-price.util'

it('distinguishes omitted, cleared and supplied price in multipart and JSON patches', () => {
  const cases: [Record<string, unknown>, number | null | undefined][] = [
    [{}, undefined],
    [{ price: '' }, null],
    [{ price: '  ' }, null],
    [{ price: null }, null],
    [{ price: '0' }, 0],
    [{ price: '15,5' }, 15.5],
    [{ price: 42 }, 42]
  ]
  for (const [body, expected] of cases) {
    const dto = plainToInstance(UpdateAdDto, body)
    expect(validateSync(dto)).toEqual([])
    expect(dto.price).toBe(expected)
  }
})

it.each(['-15', 'abc', '0x10', 'Infinity', -1, Number.MAX_SAFE_INTEGER + 1, true])(
  'rejects invalid price %p',
  price => {
    expect(validateSync(plainToInstance(UpdateAdDto, { price })).some(error => error.property === 'price')).toBe(true)
  }
)

it('preserves partial price updates, clears the from flag for absent price, and rounds consistently', () => {
  const current = { price: 100n, priceFrom: true }
  expect(adPricePatch(current, {})).toEqual({})
  expect(adPricePatch(current, { price: null })).toEqual({ price: null, priceFrom: false })
  expect(adPricePatch(current, { price: 0 })).toEqual({ price: 0n, priceFrom: false })
  expect(adPricePatch(current, { price: 12.6 })).toEqual({ price: 13n, priceFrom: true })
  expect(adPricePatch(current, { priceFrom: false })).toEqual({ priceFrom: false })
  expect(adPricePatch({ price: null, priceFrom: false }, { priceFrom: true })).toEqual({ priceFrom: false })
  expect(toStoredAdPrice(undefined)).toBeNull()
})
