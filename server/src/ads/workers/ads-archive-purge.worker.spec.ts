import { PrismaService } from '@/prisma/prisma.service'
import { AdsArchivePurgeWorker } from './ads-archive-purge.worker'

describe('Очистка архива', () => {
  it.each([0, 1])('ставит фото в очередь только при удалении записи (count=%i)', async count => {
    const ad = { id: 'a', images: ['photo.jpg'], updatedAt: new Date() }
    const findMany = jest.fn().mockResolvedValue([ad])
    const deleteMany = jest.fn().mockResolvedValue({ count })
    const createMany = jest.fn()
    const tx = { ad: { deleteMany }, draftPhotoDeletion: { createMany } }
    const prisma = {
      ad: { findMany },
      $transaction: (callback: (client: typeof tx) => Promise<void>) => callback(tx)
    }
    await new AdsArchivePurgeWorker(prisma as unknown as PrismaService).purgeArchivedAds()
    expect(deleteMany).toHaveBeenCalledWith({
      where: { ...findMany.mock.calls[0][0].where, id: ad.id, updatedAt: ad.updatedAt, images: { equals: ad.images } }
    })
    expect(createMany).toHaveBeenCalledTimes(count)
    if (count) expect(createMany).toHaveBeenCalledWith({ data: [{ url: 'photo.jpg' }] })
  })
})
