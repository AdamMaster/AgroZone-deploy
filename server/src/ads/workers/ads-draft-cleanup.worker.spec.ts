import { AdsDraftCleanupWorker } from './ads-draft-cleanup.worker'

const DAY_MS = 24 * 60 * 60 * 1000

describe('AdsDraftCleanupWorker', () => {
  let prisma: {
    $queryRaw: jest.Mock
    $transaction: jest.Mock
    draftPhotoDeletion: typeof queue
    ad: { findMany: jest.Mock; deleteMany: jest.Mock }
  }
  let queue: { createMany: jest.Mock; findMany: jest.Mock; updateMany: jest.Mock; deleteMany: jest.Mock }
  let fileService: { deleteFileByUrl: jest.Mock }
  let worker: AdsDraftCleanupWorker

  const NOW = new Date('2026-11-30T03:30:00.000Z').getTime()

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW)

    queue = { createMany: jest.fn(), findMany: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() }
    prisma = {
      $queryRaw: jest.fn().mockResolvedValue([{ used: false }]),
      draftPhotoDeletion: queue,
      $transaction: jest.fn((callback: (tx: typeof prisma) => Promise<void>) => callback(prisma)),
      ad: { findMany: jest.fn().mockResolvedValue([]), deleteMany: jest.fn().mockResolvedValue({ count: 1 }) }
    }
    fileService = { deleteFileByUrl: jest.fn().mockResolvedValue(undefined) }
    worker = new AdsDraftCleanupWorker(prisma as any, fileService as any)
  })

  afterEach(() => jest.useRealTimers())

  describe('удаление', () => {
    it('берёт черновики, которые не менялись 30+ суток', async () => {
      await worker.cleanupDrafts()

      expect(prisma.ad.findMany.mock.calls[0][0].where).toEqual({
        status: 'DRAFT',
        updatedAt: { lte: new Date(NOW - 30 * DAY_MS) }
      })
    })

    it('ставит фотографии в очередь только после успешного удаления подходящего черновика', async () => {
      const images = ['a.jpg', 'b.jpg']
      prisma.ad.findMany.mockResolvedValueOnce([{ id: 'd1', images }])

      await worker.cleanupDrafts()

      expect(prisma.ad.deleteMany).toHaveBeenCalledWith({
        where: {
          id: 'd1',
          status: 'DRAFT',
          updatedAt: { lte: new Date(NOW - 30 * DAY_MS) },
          images: { equals: images }
        }
      })
      expect(queue.createMany).toHaveBeenCalledWith({ data: images.map(url => ({ url })) })
      expect(prisma.ad.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
        queue.createMany.mock.invocationCallOrder[0]
      )
    })

    it('сохраняет фото, если черновик изменился или ушёл на модерацию после выборки', async () => {
      prisma.ad.findMany.mockResolvedValueOnce([{ id: 'd1', images: ['a.jpg'] }])
      prisma.ad.deleteMany.mockResolvedValueOnce({ count: 0 })

      await worker.cleanupDrafts()

      expect(queue.createMany).not.toHaveBeenCalled()
    })

    it('при ошибке БД сохраняет фото и продолжает очистку остальных черновиков', async () => {
      prisma.ad.findMany.mockResolvedValueOnce(
        [
          { id: 'd1', images: ['a.jpg'] },
          { id: 'd2', images: ['b.jpg'] }
        ]
      )
      prisma.ad.deleteMany.mockRejectedValueOnce(new Error('db down'))

      await worker.cleanupDrafts()

      expect(queue.createMany).toHaveBeenCalledTimes(1)
      expect(queue.createMany).toHaveBeenCalledWith({ data: [{ url: 'b.jpg' }] })
    })
    it('черновик без фото удаляется без обращений к S3', async () => {
      prisma.ad.findMany.mockResolvedValueOnce([{ id: 'd1', images: [] }])

      await worker.cleanupDrafts()

      expect(queue.createMany).not.toHaveBeenCalled()
      expect(prisma.ad.deleteMany).toHaveBeenCalledTimes(1)
    })

  })
  it('повторяет удаление после сбоя S3 и завершает задание только после успеха', async () => {
    const job = { id: 'job', url: 'a.jpg', attempts: 0 }
    queue.findMany.mockResolvedValueOnce([job]).mockResolvedValueOnce([{ ...job, attempts: 1 }])
    queue.updateMany.mockResolvedValue({ count: 1 })
    fileService.deleteFileByUrl.mockRejectedValueOnce(new Error('S3 down'))

    await worker.deleteQueuedPhotos()
    expect(queue.deleteMany).not.toHaveBeenCalled()
    expect(queue.updateMany).toHaveBeenCalledWith({
      where: { id: job.id, attempts: 0 },
      data: { attempts: { increment: 1 }, dueAt: new Date(NOW + 60_000) }
    })
    jest.advanceTimersByTime(60_000)
    await worker.deleteQueuedPhotos()
    expect(fileService.deleteFileByUrl).toHaveBeenCalledTimes(2)
    expect(queue.deleteMany).toHaveBeenCalledWith({ where: { id: job.id, attempts: 2 } })
  })

  it('сохраняет фото с действующей ссылкой', async () => {
    queue.findMany.mockResolvedValue([{ id: 'job', url: 'a.jpg', attempts: 0 }])
    queue.updateMany.mockResolvedValue({ count: 1 })
    prisma.$queryRaw.mockResolvedValue([{ used: true }])
    await worker.deleteQueuedPhotos()
    expect(fileService.deleteFileByUrl).not.toHaveBeenCalled()
    expect(queue.deleteMany).toHaveBeenCalledTimes(1)
  })

  it('пропускает задание, которое уже забрал другой процесс', async () => {
    queue.findMany.mockResolvedValue([{ id: 'job', url: 'a.jpg', attempts: 0 }])
    queue.updateMany.mockResolvedValue({ count: 0 })
    await worker.deleteQueuedPhotos()
    expect(fileService.deleteFileByUrl).not.toHaveBeenCalled()
  })
})
