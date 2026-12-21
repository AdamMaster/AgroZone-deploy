import 'reflect-metadata'
import { describe, expect, it } from '@jest/globals'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { FindAdsQueryDto, VatFilter } from './find-ads-query.dto'

describe('VAT catalog filter', () => {
  it.each([VatFilter.INCLUDED, VatFilter.EXCLUDED, VatFilter.SPECIFIED, undefined])('accepts %p', async vat => {
    expect(await validate(plainToInstance(FindAdsQueryDto, { vat }))).toEqual([])
  })

  it('rejects unsupported values', async () => {
    const errors = await validate(plainToInstance(FindAdsQueryDto, { vat: 'unknown' }))
    expect(errors.map(error => error.property)).toEqual(['vat'])
  })
})
