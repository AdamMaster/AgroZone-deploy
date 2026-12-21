import { describe, it, expect } from '@jest/globals'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { CreateAdDto } from './create-ad.dto'
import { UpdateAdDto } from './update-ad.dto'
import { SaveDraftDto } from './save-draft.dto'

describe.each([CreateAdDto, UpdateAdDto, SaveDraftDto])('%p VAT', Dto => {
  it.each([
    ['true', true],
    ['false', false],
    ['', null],
    [undefined, undefined]
  ] as const)('maps multipart %p to %p', async (value, expected) => {
    const dto = plainToInstance<object, object>(Dto, value === undefined ? {} : { vatIncluded: value })
    expect(Reflect.get(dto, 'vatIncluded')).toBe(expected)
    expect((await validate(dto)).some(error => error.property === 'vatIncluded')).toBe(false)
  })

  it('rejects invalid input', async () => {
    const dto = plainToInstance<object, object>(Dto, { vatIncluded: 'yes' })
    expect((await validate(dto)).some(error => error.property === 'vatIncluded')).toBe(true)
  })
})
