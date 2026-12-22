/// <reference types="jest" />
import { randomUUID } from 'node:crypto'
import { BadRequestException, ConflictException, NotFoundException, ValidationPipe } from '@nestjs/common'
import { PrismaService } from '@/prisma/prisma.service'
import { AdsService } from '../ads.service'
import { AdImportService } from './ad-import.service'
import { EditImportDto, SelectRowsDto } from './ad-import.dto'
import { readImportRow } from './import-payload'

const payload = { title: 'Яблоки', description: 'Собственный урожай', address: 'Краснодар', categoryId: 'apples' }
const target = { id: randomUUID(), userId: randomUUID() }
const pipe = new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true })

describe('Массовое размещение', () => {
  it.each([
    ['8 (900) 123-45-67', '+79001234567'],
    ['79001234567', '+79001234567'],
    ['900 123 45 67', '+79001234567'],
    [' +7 (900) 123‑45‑67 ', '+79001234567'],
    ['+375 29 123-45-67', '+375291234567'],
    ['+84 91 234 56 78', '+84912345678'],
    ['  ', undefined]
  ])('обрабатывает контактный телефон «%s» перед проверкой объявления', (phone, expected) => {
    expect(readImportRow({ ...payload, phone }).phone).toBe(expected)
  })

  it.each(['+7', '79001234567abc', '++79001234567', '+7 900 123 45 67 123456', '+7999999999'])(
    'не обрезает и не принимает некорректный телефон «%s»',
    phone => {
      expect(() => readImportRow({ ...payload, phone })).toThrow(BadRequestException)
    }
  )

  it('проверяет владельца, версию, индексы и суммарный лимит до загрузки файлов', async () => {
    const findFirst = jest.fn().mockResolvedValue({ images: ['a', 'b'] })
    const saveWithImages = jest.fn()
    const service = new AdImportService(
      { adImportRow: { findFirst } } as unknown as PrismaService,
      { photoLimit: async () => 2, saveWithImages } as unknown as AdsService
    )
    const rowId = randomUUID()
    for (const keep of ['0,1', '1,1', '2']) {
      await expect(service.photos(target, rowId, { revision: '3', keep }, [{} as Express.Multer.File])).rejects.toThrow(
        BadRequestException
      )
    }
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: rowId,
          importId: target.id,
          batch: { userId: target.userId, revision: 3 },
          submittedAt: null
        }
      })
    )
    findFirst.mockResolvedValue(null)
    await expect(service.photos(target, rowId, { revision: '3', keep: '' }, [])).rejects.toThrow(ConflictException)
    expect(saveWithImages).not.toHaveBeenCalled()
  })
  it('принимает адрес без координат, телефона и цены', () => {
    expect(readImportRow(payload)).toMatchObject({ ...payload, lat: 0, lng: 0 })
  })
  it.each([
    { price: '25,50' },
    { price: '-5' },
    { status: 'PUBLISHED' },
    { images: ['foreign'] },
    { lat: 45 },
    { description: '  ' },
    { features: 'bad' }
  ])('отклоняет %j', field => {
    expect(() => readImportRow({ ...payload, ...field })).toThrow(BadRequestException)
  })
  it('проверяет лимит и уникальность выбранных строк', async () => {
    const ids = Array.from({ length: 21 }, () => randomUUID())
    const select = (rowIds: string[]) =>
      pipe.transform({ revision: 0, rowIds }, { type: 'body', metatype: SelectRowsDto })
    await expect(select(ids)).rejects.toThrow(BadRequestException)
    await expect(select([ids[0], ids[0]])).rejects.toThrow(BadRequestException)
    await expect(select(ids.slice(1))).resolves.toBeInstanceOf(SelectRowsDto)
    await expect(
      pipe.transform({ revision: 0, rows: [[]] }, { type: 'body', metatype: EditImportDto })
    ).rejects.toThrow(BadRequestException)
  })

  function setup() {
    const rows = Array.from({ length: 20 }, () => ({
      id: randomUUID(),
      payload: { ...payload },
      images: [] as string[],
      submittedAt: null,
      adId: null
    }))
    const dto = { revision: 1, rowIds: rows.map(r => r.id) }
    const prepare = jest.fn().mockResolvedValue({ ...payload, status: 'PENDING' })
    const createMany = jest.fn()
    const claim = jest.fn().mockResolvedValue({ count: 1 })
    const load = jest.fn().mockResolvedValue({ revision: 1, rows })
    const query = jest.fn().mockResolvedValue([])
    const tx = {
      $queryRaw: query,
      adImport: { updateMany: claim },
      ad: { createMany },
      $executeRaw: jest.fn().mockResolvedValue(19)
    }
    const prisma = {
      $queryRaw: query,
      adImport: { findUnique: load },
      $transaction: (cb: (t: typeof tx) => Promise<void>) => cb(tx)
    }
    const service = new AdImportService(
      prisma as unknown as PrismaService,
      { createAdPreparer: () => prepare, photoLimit: async () => 5 } as unknown as AdsService
    )
    return { service, rows, dto, createMany, claim, load, prepare, query, tx }
  }

  it('оставляет совпадение в таблице, пока продавец не подтвердит именно эту пару', async () => {
    const { service, rows, dto, createMany, claim, query, tx } = setup()
    const rowId = rows[0].id
    const adId = randomUUID()
    const match = { id: adId, title: payload.title, address: payload.address, status: 'PUBLISHED' }
    rows.splice(1)
    dto.rowIds = [rowId]
    query.mockResolvedValue([{ index: 0, ...match }])
    expect((await service.processRows(target, dto, false)).rows[0].match).toEqual(match)
    for (const confirmed of [[], [{ rowId, adId: randomUUID() }], [{ rowId: randomUUID(), adId }]]) {
      const result = await service.processRows(target, { ...dto, confirmed }, true)
      expect(result.rows[0].match).toEqual(match)
      expect(result.revision).toBe(dto.revision)
    }
    expect(createMany).not.toHaveBeenCalled()
    expect(claim).not.toHaveBeenCalled()
    tx.$executeRaw.mockResolvedValue(1)
    const result = await service.processRows(target, { ...dto, confirmed: [{ rowId, adId }] }, true)
    expect(result.rows[0].submittedAt).toBeInstanceOf(Date)
    expect(result.rows[0].adId).not.toBe(adId)
    expect(createMany).toHaveBeenCalledTimes(1)
  })

  it('перепроверяет при отправке и пропускает только появившееся совпадение', async () => {
    const { service, dto, query, createMany } = setup()
    const preview = await service.processRows(target, dto, false)
    expect(preview.rows.every(row => !row.match)).toBe(true)
    const id = randomUUID()
    query.mockResolvedValue([{ index: 2, id }])
    const result = await service.processRows(target, dto, true)
    expect(result.rows.filter(row => row.match?.id === id && !row.submittedAt)).toHaveLength(1)
    expect(createMany.mock.calls[0][0].data).toHaveLength(19)
  })

  it('проверяет без записи и отправляет только корректные строки одним запросом', async () => {
    const { service, rows, dto, createMany } = setup()
    rows[0].payload.title = ''
    rows[1].images = ['photo-1', 'photo-2']
    const preview = await service.processRows(target, dto, false)
    expect(preview.rows[0].errors).toHaveLength(1)
    expect(createMany).not.toHaveBeenCalled()
    const result = await service.processRows(target, dto, true)
    expect(result.revision).toBe(2)
    expect(result.rows.filter(r => r.adId)).toHaveLength(19)
    expect(createMany).toHaveBeenCalledTimes(1)
    expect(createMany.mock.calls[0][0].data).toHaveLength(19)
    expect(createMany.mock.calls[0][0].data).toContainEqual(expect.objectContaining({ images: rows[1].images }))
  })
  it('прерывает отправку при конфликте версий после проверки', async () => {
    const { service, dto, claim, createMany } = setup()
    claim.mockResolvedValue({ count: 0 })
    await expect(service.processRows(target, dto, true)).rejects.toThrow(ConflictException)
    expect(createMany).not.toHaveBeenCalled()
  })
  it('повтор запроса после удаления объявления не создаёт его заново', async () => {
    const { service, dto, load, rows, prepare, createMany } = setup()
    load.mockResolvedValue({ revision: 2, rows: rows.map(row => ({ ...row, submittedAt: new Date() })) })
    const result = await service.processRows(target, dto, true)
    expect(result.revision).toBe(2)
    expect(prepare).not.toHaveBeenCalled()
    expect(createMany).not.toHaveBeenCalled()
  })
  it('запрашивает только свою партию', async () => {
    const { service, dto, load, prepare } = setup()
    load.mockResolvedValue(null)
    await expect(service.processRows(target, dto, true)).rejects.toThrow(NotFoundException)
    expect(load).toHaveBeenCalledWith(expect.objectContaining({ where: target }))
    expect(prepare).not.toHaveBeenCalled()
  })
})
