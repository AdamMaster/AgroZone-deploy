import { describe, expect, it } from '@jest/globals'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { CreateAdDto } from './create-ad.dto'
import { SaveDraftDto } from './save-draft.dto'
import { UpdateAdDto } from './update-ad.dto'

describe.each([CreateAdDto, UpdateAdDto, SaveDraftDto])('%p starting price', Dto => {
  it.each([
    ['true', true],
    ['false', false],
    [true, true],
    [false, false],
    [undefined, undefined]
  ] as const)('accepts %p as %p', async (value, expected) => {
    const dto = plainToInstance<object, object>(Dto, value === undefined ? {} : { priceFrom: value })
    expect(Reflect.get(dto, 'priceFrom')).toBe(expected)
    expect((await validate(dto)).some(error => error.property === 'priceFrom')).toBe(false)
  })

  it('rejects invalid input', async () => {
    const dto = plainToInstance<object, object>(Dto, { priceFrom: 'yes' })
    expect((await validate(dto)).some(error => error.property === 'priceFrom')).toBe(true)
  })
})
