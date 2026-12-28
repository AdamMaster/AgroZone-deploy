import { AdsDraftCleanupWorker } from './ads-draft-cleanup.worker'

const DAY_MS = 24 * 60 * 60 * 1000

describe('AdsDraftCleanupWorker', () => {
  let prisma: { ad: { findMany: jest.Mock; deleteMany: jest.Mock } }
  let fileService: { deleteFilesQuietly: jest.Mock }
  let notificationsService: { notifyDraftsExpiring: jest.Mock }
  let worker: AdsDraftCleanupWorker

  const NOW = new Date('2026-11-30T03:30:00.000Z').getTime()

  // Первый findMany — окно предупреждения, второй — просроченные.
  const mockQueries = (expiring: unknown[], expired: unknown[]) => {
    prisma.ad.findMany.mockResolvedValueOnce(expiring).mockResolvedValueOnce(expired)
  }

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(NOW)

    prisma = {
      ad: { findMany: jest.fn().mockResolvedValue([]), deleteMany: jest.fn().mockResolvedValue({ count: 1 }) }
    }
    fileService = { deleteFilesQuietly: jest.fn().mockResolvedValue(undefined) }
    notificationsService = { notifyDraftsExpiring: jest.fn().mockResolvedValue({}) }
    worker = new AdsDraftCleanupWorker(prisma as any, fileService as any, notificationsService as any)
  })

  afterEach(() => jest.useRealTimers())

  describe('предупреждение', () => {
    it('ищет черновики, которые не менялись 27–28 суток, у живых аккаунтов', async () => {
      await worker.cleanupDrafts()

      expect(prisma.ad.findMany.mock.calls[0][0].where).toEqual({
        status: 'DRAFT',
        updatedAt: { gt: new Date(NOW - 28 * DAY_MS), lte: new Date(NOW - 27 * DAY_MS) },
        user: { deletedAt: null }
      })
    })

    it('одно предупреждение на владельца со всеми его черновиками', async () => {
      mockQueries(
        [
          { id: 'd1', title: 'Трактор', userId: 'u1' },
          { id: 'd2', title: 'Зерно', userId: 'u2' },
          { id: 'd3', title: 'Семена', userId: 'u1' }
        ],
        []
      )

      await worker.cleanupDrafts()

      expect(notificationsService.notifyDraftsExpiring).toHaveBeenCalledTimes(2)
      expect(notificationsService.notifyDraftsExpiring).toHaveBeenCalledWith(
        'u1',
        [
          { id: 'd1', title: 'Трактор' },
          { id: 'd3', title: 'Семена' }
        ],
        3
      )
      expect(notificationsService.notifyDraftsExpiring).toHaveBeenCalledWith('u2', [{ id: 'd2', title: 'Зерно' }], 3)
    })

    it('сбой у одного владельца не лишает предупреждения остальных', async () => {
      mockQueries(
        [
          { id: 'd1', title: 'A', userId: 'u1' },
          { id: 'd2', title: 'B', userId: 'u2' }
        ],
        []
      )
      notificationsService.notifyDraftsExpiring.mockRejectedValueOnce(new Error('db down'))

      await worker.cleanupDrafts()

      expect(notificationsService.notifyDraftsExpiring).toHaveBeenCalledTimes(2)
    })

    it('нет черновиков в окне — ничего не отправляется', async () => {
      await worker.cleanupDrafts()

      expect(notificationsService.notifyDraftsExpiring).not.toHaveBeenCalled()
    })
  })

  describe('удаление', () => {
    it('берёт черновики, которые не менялись 30+ суток', async () => {
      await worker.cleanupDrafts()

      expect(prisma.ad.findMany.mock.calls[1][0].where).toEqual({
        status: 'DRAFT',
        updatedAt: { lte: new Date(NOW - 30 * DAY_MS) }
      })
    })

    it('удаляет фотографии только после успешного удаления подходящего черновика', async () => {
      const images = ['a.jpg', 'b.jpg']
      mockQueries([], [{ id: 'd1', images }])

      await worker.cleanupDrafts()

      expect(prisma.ad.deleteMany).toHaveBeenCalledWith({
        where: {
          id: 'd1',
          status: 'DRAFT',
          updatedAt: { lte: new Date(NOW - 30 * DAY_MS) },
          images: { equals: images }
        }
      })
      expect(fileService.deleteFilesQuietly).toHaveBeenCalledWith(images)
      expect(prisma.ad.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
        fileService.deleteFilesQuietly.mock.invocationCallOrder[0]
      )
    })

    it('сохраняет фото, если черновик изменился или ушёл на модерацию после выборки', async () => {
      mockQueries([], [{ id: 'd1', images: ['a.jpg'] }])
      prisma.ad.deleteMany.mockResolvedValueOnce({ count: 0 })

      await worker.cleanupDrafts()

      expect(fileService.deleteFilesQuietly).not.toHaveBeenCalled()
    })

    it('при ошибке БД сохраняет фото и продолжает очистку остальных черновиков', async () => {
      mockQueries(
        [],
        [
          { id: 'd1', images: ['a.jpg'] },
          { id: 'd2', images: ['b.jpg'] }
        ]
      )
      prisma.ad.deleteMany.mockRejectedValueOnce(new Error('db down'))

      await worker.cleanupDrafts()

      expect(fileService.deleteFilesQuietly).toHaveBeenCalledTimes(1)
      expect(fileService.deleteFilesQuietly).toHaveBeenCalledWith(['b.jpg'])
    })
    it('черновик без фото удаляется без обращений к S3', async () => {
      mockQueries([], [{ id: 'd1', images: [] }])

      await worker.cleanupDrafts()

      expect(fileService.deleteFilesQuietly).not.toHaveBeenCalled()
      expect(prisma.ad.deleteMany).toHaveBeenCalledTimes(1)
    })

    it('сбой предупреждений не мешает удалению', async () => {
      prisma.ad.findMany.mockRejectedValueOnce(new Error('db down')).mockResolvedValueOnce([{ id: 'd1', images: [] }])

      await worker.cleanupDrafts()

      expect(prisma.ad.deleteMany).toHaveBeenCalledTimes(1)
    })
  })
})
