import { Prisma } from '@/generated/prisma/client'
import { PrismaService } from '@/prisma/prisma.service'

export async function enqueuePhotoDeletion(tx: Prisma.TransactionClient, urls: string[]) {
  if (urls.length) {
    await tx.draftPhotoDeletion.createMany({ data: [...new Set(urls)].map(url => ({ url })) })
  }
}

export async function purgeAdWithPhotos(
  prisma: PrismaService,
  ad: { id: string; images: string[] },
  condition: Prisma.AdWhereInput
) {
  await prisma.$transaction(async tx => {
    const { count } = await tx.ad.deleteMany({
      where: { ...condition, id: ad.id, images: { equals: ad.images } }
    })
    if (count === 1) await enqueuePhotoDeletion(tx, ad.images)
  })
}
