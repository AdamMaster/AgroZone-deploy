/// <reference types="jest" />
import { AD_PHONE_ERROR } from '@/ads/constants/ads.constants'
import type { PrismaService } from '@/prisma/prisma.service'
import { DealerFeedParserService } from './dealer-feed-parser.service'
import * as downloader from '../utils/download-public-resource'

it('проверяет телефон владельца XML и сохраняет старый контакт только для той же позиции', async () => {
  const legacy = '79000000001'
  const own = '79000000002'
  const db = {
    userPhone: { findMany: jest.fn().mockResolvedValue([{ phone: own }]) },
    ad: { findMany: jest.fn().mockResolvedValue([{ externalId: 'old', phone: legacy }]) },
    category: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ id: 'fruit', status: 'ACTIVE', isSelectable: true, categoryFeatures: [] })
    }
  }
  const offer = (id: string, phone = '') =>
    `<offer id="${id}"><name>Яблоки</name><description>Свежие яблоки из сада</description><price>65</price><categoryCode>fruit</categoryCode><address>Баксан</address>${phone ? '<phone>' + phone + '</phone>' : ''}</offer>`
  const xml = '<offers>' + offer('old') + offer('new', own) + offer('foreign', legacy) + offer('chat') + '</offers>'
  const fetchMock = jest
    .spyOn(downloader, 'downloadPublicResource')
    .mockResolvedValueOnce({ buffer: Buffer.from(xml), contentType: 'application/xml' })
  try {
    const parser = new DealerFeedParserService(db as unknown as PrismaService)
    const result = await parser.fetchAndParse({ id: 'feed', userId: 'owner', url: 'https://example.test/items.xml' })
    expect(result.errors).toEqual([expect.objectContaining({ offerId: 'foreign', reason: AD_PHONE_ERROR })])
    expect(result.valid.map(row => row.phone)).toEqual([legacy, own, ''])
    expect(db.userPhone.findMany).toHaveBeenCalledTimes(1)
    expect(db.userPhone.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'owner', isVerified: true } })
    )
  } finally {
    fetchMock.mockRestore()
  }
})

it.each([
  ['-100', 0, null],
  ['12,50', 1, 12.5],
  ['12.50', 1, 12.5],
  ['abc100', 0, null]
])('валидирует цену XML %s', async (price, expected, amount) => {
  const db = {
    ad: { findMany: jest.fn().mockResolvedValue([]) },
    category: {
      findUnique: jest
        .fn()
        .mockResolvedValue({ id: 'fruit', status: 'ACTIVE', isSelectable: true, categoryFeatures: [] })
    }
  }
  const xml = `<offers><offer id="item"><name>Яблоки</name><description>Описание</description><price>${price}</price><categoryCode>fruit</categoryCode><address>Баксан</address></offer></offers>`
  const download = jest
    .spyOn(downloader, 'downloadPublicResource')
    .mockResolvedValueOnce({ buffer: Buffer.from(xml), contentType: 'application/xml' })
  try {
    const parser = new DealerFeedParserService(db as unknown as PrismaService)
    const result = await parser.fetchAndParse({ id: 'feed', userId: 'owner', url: 'https://example.test/items.xml' })
    expect(result.valid).toHaveLength(expected)
    expect(result.valid[0]?.price ?? null).toBe(amount)
  } finally {
    download.mockRestore()
  }
})

it('отклоняет незавершённый XML целиком', async () => {
  const download = jest
    .spyOn(downloader, 'downloadPublicResource')
    .mockResolvedValueOnce({ buffer: Buffer.from('<offers><offer id="test"></offer>'), contentType: 'application/xml' })
  try {
    const result = await new DealerFeedParserService({} as PrismaService).fetchAndParse({
      id: 'feed',
      userId: 'owner',
      url: 'https://example.test/items.xml'
    })
    expect(result.globalError).toBeTruthy()
    expect(result.valid).toHaveLength(0)
  } finally {
    download.mockRestore()
  }
})
