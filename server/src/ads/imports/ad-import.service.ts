import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import { Prisma, AdImportSource } from '@/generated/prisma/client'
import { PrismaService } from '@/prisma/prisma.service'
import { enqueuePhotoDeletion } from '../workers/purge-ad-with-photos'
import { AdsService } from '../ads.service'
import { EditImportDto, ImportPhotosDto, MAX_BATCH_ROWS, SelectRowsDto } from './ad-import.dto'
import { checkPayload, readImportRow } from './import-payload'

const summary = { id: true, source: true, revision: true, createdAt: true, updatedAt: true } as const
const stale = () => new ConflictException('Партия изменилась. Обновите данные перед сохранением')
type Target = { id: string; userId: string }
type ReadyRow = { id: string; data: Prisma.AdCreateManyInput & { id: string } }
type Match = { id: string; title: string; address: string; status: string }
type RowResult = { id: string; errors: string[]; submittedAt: Date | null; adId: string | null; match?: Match }
type Candidate = { title: string; categoryId?: string }

// В том числе для баз с локалью C, где lower не меняет регистр кириллицы.
const normalized = (column: Prisma.Sql) => Prisma.sql`btrim(regexp_replace(
  lower(translate(${column}, 'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯё', 'абвгдеежзийклмнопрстуфхцчшщъыьэюяе')),
  '[[:space:]\u00a0]+', ' ', 'g'))`

@Injectable()
export class AdImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ads: AdsService
  ) {}

  create(userId: string, source: AdImportSource) {
    return this.prisma.adImport.create({ data: { userId, source }, select: summary })
  }

  list(userId: string, page: number) {
    const take = 20
    return this.prisma.adImport.findMany({
      where: { userId },
      select: { ...summary, _count: { select: { rows: true } } },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * take,
      take
    })
  }

  async get(target: Target) {
    const batch = await this.prisma.adImport.findUnique({
      where: target,
      select: {
        ...summary,
        rows: {
          orderBy: { position: 'asc' },
          select: {
            id: true,
            position: true,
            images: true,
            payload: true,
            submittedAt: true,
            adId: true,
            ad: { select: { status: true } }
          }
        }
      }
    })
    if (!batch) throw new NotFoundException('Партия не найдена')
    return batch
  }

  async statuses(target: Target) {
    const batch = await this.prisma.adImport.findUnique({
      where: target,
      select: {
        rows: {
          where: { submittedAt: { not: null } },
          select: { id: true, submittedAt: true, adId: true, ad: { select: { status: true } } }
        }
      }
    })
    if (!batch) throw new NotFoundException('Партия не найдена')
    return batch.rows
  }

  async remove(target: Target, revision: number) {
    await this.prisma.$transaction(async tx => {
      await this.claim(tx, target, revision)
      const photos = await this.draftPhotos(tx, target.id)
      await tx.adImport.delete({ where: target })
      await enqueuePhotoDeletion(tx, photos)
    })

    return { id: target.id }
  }

  private async draftPhotos(tx: Prisma.TransactionClient, importId: string, ids?: string[]) {
    const rows = await tx.adImportRow.findMany({
      where: { importId, submittedAt: null, images: { isEmpty: false }, ...(ids && { id: { in: ids } }) },
      select: { images: true }
    })
    return rows.flatMap(row => row.images)
  }

  async photos(target: Target, rowId: string, dto: ImportPhotosDto, files: Express.Multer.File[]) {
    const revision = Number(dto.revision)
    if (revision > 2147483646) throw stale()
    const row = await this.prisma.adImportRow.findFirst({
      where: { id: rowId, importId: target.id, batch: { userId: target.userId, revision }, submittedAt: null },
      select: { images: true }
    })
    if (!row) throw stale()
    const indexes = dto.keep ? dto.keep.split(',').map(Number) : []
    const kept = indexes.map(i => row.images[i])
    if (kept.some(url => !url) || new Set(kept).size !== kept.length)
      throw new BadRequestException('Проверьте список фото')
    const limit = await this.ads.photoLimit(target.userId)
    if (kept.length + files.length > limit)
      throw new BadRequestException('На одно объявление доступно до ' + limit + ' фото')
    return this.ads.saveWithImages(row.images, kept, files, (images, removed) =>
      this.prisma.$transaction(async tx => {
        await this.claim(tx, target, revision)
        const saved = await tx.adImportRow.updateMany({
          where: { id: rowId, importId: target.id, submittedAt: null },
          data: { images }
        })
        if (!saved.count) throw stale()
        await enqueuePhotoDeletion(tx, removed)
        return { images, revision: revision + 1 }
      })
    )
  }

  private async claim(tx: Prisma.TransactionClient, target: Target, revision: number) {
    const changed = await tx.adImport.updateMany({
      where: { ...target, revision },
      data: { revision: { increment: 1 } }
    })
    if (!changed.count) throw stale()
  }

  async edit(target: Target, dto: EditImportDto) {
    const { rows, removeIds, revision } = dto
    const ids = new Set([...rows.map(row => row.id), ...removeIds])
    if (
      !ids.size ||
      ids.size !== rows.length + removeIds.length ||
      new Set(rows.map(row => row.position)).size !== rows.length
    )
      throw new BadRequestException('Укажите изменения без повторяющихся строк')
    for (const row of rows) checkPayload(row.payload)
    try {
      await this.prisma.$transaction(async tx => {
        await this.claim(tx, target, revision)
        const existing = await tx.adImportRow.findMany({
          where: { importId: target.id },
          select: { id: true, position: true, submittedAt: true }
        })
        const current = new Map(existing.map(row => [row.id, row]))
        const added = rows.filter(row => !current.has(row.id))
        if (existing.length + added.length - removeIds.length > MAX_BATCH_ROWS)
          throw new BadRequestException('В партии допускается до ' + MAX_BATCH_ROWS + ' строк')
        if (removeIds.some(id => !current.has(id)) || [...ids].some(id => current.get(id)?.submittedAt)) throw stale()
        const photos = removeIds.length ? await this.draftPhotos(tx, target.id, removeIds) : []
        if (removeIds.length)
          await tx.adImportRow.deleteMany({ where: { importId: target.id, id: { in: removeIds }, submittedAt: null } })
        const edited = rows.filter(row => current.has(row.id))
        if (edited.some(row => current.get(row.id)?.position !== row.position))
          throw new BadRequestException('Номер существующей строки менять нельзя')
        if (edited.length) {
          const count = await tx.$executeRaw`
         UPDATE ad_import_rows AS r SET payload = patch.payload
         FROM jsonb_to_recordset(${JSON.stringify(edited)}::jsonb) AS patch(id text,payload jsonb)
         WHERE r.import_id=${target.id} AND r.id=patch.id AND r.submitted_at IS NULL`
          if (count !== edited.length) throw stale()
        }
        if (added.length)
          await tx.adImportRow.createMany({
            data: added.map(({ id, position, payload }) => ({ id, position, payload, importId: target.id }))
          })
        await enqueuePhotoDeletion(tx, photos)
      })

      return { revision: revision + 1 }
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw stale()
      throw error
    }
  }

  matches(userId: string, products: Candidate[], db: Prisma.TransactionClient = this.prisma) {
    const input = products.map(({ title, categoryId }, index) => ({ title, category: categoryId || null, index }))
    if (input.some(row => row.title.includes('\0') || row.category?.includes('\0')))
      throw new BadRequestException('Недопустимый символ в названии или категории')
    return db.$queryRaw<(Match & { index: number })[]>`
      WITH incoming AS MATERIALIZED (
        SELECT i.index, i.category, ${normalized(Prisma.sql`i.title`)} AS key
        FROM jsonb_to_recordset(${JSON.stringify(input)}::jsonb) AS i(index int, title text, category text)
      ), own AS MATERIALIZED (
        SELECT a.id, a.title, a.address, a.status::text AS status, a.created_at, a.category_id,
               ${normalized(Prisma.sql`a.title`)} AS key
        FROM ads a WHERE a.user_id = ${userId} AND a.status IN ('PUBLISHED','PENDING','SUSPENDED')
      )
      SELECT DISTINCT ON (i.index) i.index, a.id, a.title, a.address, a.status
      FROM incoming i JOIN own a ON i.key = a.key AND (i.category IS NULL OR i.category = a.category_id)
      WHERE i.key <> '' ORDER BY i.index, a.created_at DESC, a.id DESC`
  }

  async processRows(target: Target, dto: SelectRowsDto, submit: boolean) {
    const batch = await this.prisma.adImport.findUnique({
      where: target,
      select: {
        revision: true,
        rows: {
          where: { id: { in: dto.rowIds } },
          orderBy: { position: 'asc' },
          select: { id: true, payload: true, images: true, submittedAt: true, adId: true }
        }
      }
    })
    if (!batch || batch.rows.length !== dto.rowIds.length) throw new NotFoundException('Партия или строки не найдены')
    if (batch.revision !== dto.revision && batch.rows.some(row => !row.submittedAt)) throw stale()
    const prepare = this.ads.createAdPreparer(target.userId)
    const limit = batch.rows.some(row => row.images.length) ? await this.ads.photoLimit(target.userId) : 0
    const ready: ReadyRow[] = []
    const results: RowResult[] = batch.rows.map(({ id, submittedAt, adId }) => ({ id, submittedAt, adId, errors: [] }))
    // Ограничиваем число одновременных запросов к геокодеру.
    const check = async (index: number) => {
      const row = batch.rows[index]
      if (row.submittedAt) return
      try {
        if (row.images.length > limit) throw new BadRequestException('Оставьте до ' + limit + ' фото в объявлении')
        const data = await prepare(readImportRow(row.payload))
        ready.push({ id: row.id, data: { ...data, images: row.images, id: randomUUID() } })
      } catch (error) {
        if (!(error instanceof BadRequestException || error instanceof NotFoundException)) throw error
        const response = error.getResponse()
        const message = typeof response === 'object' && 'message' in response ? response.message : error.message
        results[index].errors = Array.isArray(message) ? message.map(String) : [String(message)]
      }
    }
    for (let i = 0; i < batch.rows.length; i += 4) {
      await Promise.all(batch.rows.slice(i, i + 4).map((_, offset) => check(i + offset)))
    }
    if (!ready.length) return { revision: batch.revision, rows: results }
    const filterMatches = async (db: Prisma.TransactionClient) => {
      const matches = await this.matches(
        target.userId,
        ready.map(row => row.data),
        db
      )
      const confirmed = new Map(dto.confirmed?.map(item => [item.rowId, item.adId]))
      const blocked = new Set<string>()
      for (const { index, ...match } of matches) {
        const rowId = ready[index].id
        if (submit && confirmed.get(rowId) === match.id) continue
        const result = results.find(item => item.id === rowId)
        if (result) result.match = match
        blocked.add(rowId)
      }
      return ready.filter(row => !blocked.has(row.id))
    }
    if (!submit) {
      await filterMatches(this.prisma)
      return { revision: batch.revision, rows: results }
    }
    const submittedAt = new Date()
    const links = await this.prisma.$transaction(async tx => {
      // Две партии одного продавца не должны одновременно пройти проверку по старому списку.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${target.userId} FOR UPDATE`
      const accepted = await filterMatches(tx)
      if (!accepted.length) return []
      await this.claim(tx, target, dto.revision)
      const links = accepted.map(row => ({ id: row.id, ad_id: row.data.id }))
      await tx.ad.createMany({ data: accepted.map(row => row.data) })
      const count = await tx.$executeRaw`
       UPDATE ad_import_rows AS r SET submitted_at=${submittedAt},ad_id=link.ad_id,images=ARRAY[]::text[]
       FROM jsonb_to_recordset(${JSON.stringify(links)}::jsonb) AS link(id text,ad_id text)
       WHERE r.import_id=${target.id} AND r.id=link.id AND r.submitted_at IS NULL`
      if (count !== accepted.length) throw stale()
      return links
    })
    if (!links.length) return { revision: batch.revision, rows: results }
    const adIds = new Map(links.map(link => [link.id, link.ad_id]))
    return {
      revision: batch.revision + 1,
      rows: results.map(row => (adIds.has(row.id) ? { ...row, submittedAt, adId: adIds.get(row.id) } : row))
    }
  }
}
