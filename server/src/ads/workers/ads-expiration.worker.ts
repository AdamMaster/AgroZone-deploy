import { Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'
import { PrismaService } from '@/prisma/prisma.service'
import { AdStatus } from '@/generated/prisma/client'
import { MailService } from '@/libs/mail/mail.service'
import { PushService } from '@/push/push.service'

const channels = [
  { key: 'expiryEmailDueAt', warning: false, email: true },
  { key: 'expiryPushDueAt', warning: false, email: false },
  { key: 'warningEmailDueAt', warning: true, email: true },
  { key: 'warningPushDueAt', warning: true, email: false }
] as const

@Injectable()
export class AdsExpirationWorker {
  private readonly logger = new Logger(AdsExpirationWorker.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly push: PushService
  ) {}

  @Cron('*/5 * * * *', { waitForCompletion: true })
  async handleExpiredAds() {
    const now = new Date()
    await this.prisma.ad.updateMany({
      where: { status: AdStatus.PUBLISHED, expiresAt: { lte: now } },
      data: {
        status: AdStatus.EXPIRED,
        expiryEmailDueAt: now,
        expiryPushDueAt: now,
        warningEmailDueAt: null,
        warningPushDueAt: null
      }
    })

    // Маркер привязан к конкретной дате окончания. Продление создаёт новый цикл.
    const horizon = new Date(now.getTime() + 3 * 86_400_000)
    await this.prisma.$executeRaw`
      UPDATE ads SET warning_for_expiry = expires_at, warning_email_due_at = ${now}, warning_push_due_at = ${now}
      WHERE status = 'PUBLISHED' AND expires_at > ${now} AND expires_at <= ${horizon}
        AND warning_for_expiry IS DISTINCT FROM expires_at
    `

    for (const channel of channels) {
      await this.deliver(channel, now)
    }
  }

  private async deliver({ key, warning, email }: (typeof channels)[number], now: Date) {
    const status = warning ? AdStatus.PUBLISHED : AdStatus.EXPIRED
    const pending = await this.prisma.ad.findMany({
      where: {
        status,
        [key]: { lte: now },
        ...(warning && { expiresAt: { gt: now, equals: this.prisma.ad.fields.warningForExpiry } })
      },
      select: {
        id: true,
        title: true,
        userId: true,
        expiresAt: true,
        expiryEmailDueAt: true,
        expiryPushDueAt: true,
        warningEmailDueAt: true,
        warningPushDueAt: true,
        user: { select: { email: true, deletedAt: true } }
      },
      orderBy: [{ [key]: 'asc' }, { id: 'asc' }],
      take: 100
    })
    for (const ad of pending) {
      try {
        const retryAt = new Date(Date.now() + 3_600_000)
        const where = { id: ad.id, status, expiresAt: ad.expiresAt, [key]: ad[key] }
        const claimed = await this.prisma.ad.updateMany({ where, data: { [key]: retryAt } })
        if (!claimed.count) continue
        if (ad.user && !ad.user.deletedAt) {
          if (email && ad.user.email) {
            await this.mail.sendAdExpiredEmail(ad.user.email, ad.id, ad.title, warning ? ad.expiresAt : null)
          } else if (!email) {
            await this.push.sendToUser(
              ad.userId,
              {
                title: warning ? 'Срок размещения скоро закончится' : 'Объявление снято с публикации',
                body: warning
                  ? `До окончания размещения «${ad.title}» осталось не более трёх дней.`
                  : `Срок размещения «${ad.title}» закончился. Опубликуйте объявление снова.`,
                channel: 'events',
                link: `/ads/${ad.id}/my`
              },
              { retryOnFailure: true }
            )
          }
        }
        await this.prisma.ad.updateMany({ where: { ...where, [key]: retryAt }, data: { [key]: null } })
      } catch {
        this.logger.error(`Не удалось обработать ${key} для объявления ${ad.id}`)
      }
    }
  }
}
