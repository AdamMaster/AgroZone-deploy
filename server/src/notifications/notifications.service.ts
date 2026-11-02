import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common'
import { NotificationType } from '@/generated/prisma/client'

import { MailService } from '@/libs/mail/mail.service'
import { formatDaysCount } from '@/libs/common/utils/format-days-count.util'
import { PrismaService } from '@/prisma/prisma.service'
import { PushService } from '@/push/push.service'
import { truncatePushBody } from '@/push/utils/truncate-push-body.util'

import {
  NOTIFICATIONS_PUSH_LINK,
  NOTIFICATIONS_READ_RETENTION_DAYS,
  NOTIFICATIONS_UNREAD_RETENTION_DAYS,
  NOTIFICATION_PUSH_BODY_MAX_LENGTH,
  PUSH_NOTIFICATION_TYPES
} from './constants/notifications.constants'
import { FindNotificationsQueryDto } from './dto/find-notifications-query.dto'

interface NewNotification {
  userId: string
  type: NotificationType
  title: string
  message: string
  link: string
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
    private readonly pushService: PushService
  ) {}

  // Единственное место, где создаётся уведомление: запись в список («колокольчик»)
  // и, для событий из PUSH_NOTIFICATION_TYPES, push на телефон. Запись в
  // локальную базу намеренно без try/catch (см. notifyAdRejected), push —
  // фоном: он внешний, не бросает (см. PushService.sendToUser) и не должен
  // задерживать ответ модератору или автору действия.
  private async create(data: NewNotification) {
    const notification = await this.prisma.notification.create({ data })

    if (PUSH_NOTIFICATION_TYPES.has(data.type)) {
      void this.pushService.sendToUser(data.userId, {
        title: data.title,
        body: truncatePushBody(data.message, NOTIFICATION_PUSH_BODY_MAX_LENGTH),
        link: NOTIFICATIONS_PUSH_LINK,
        channel: 'events',
        data: { notificationId: notification.id }
      })
    }

    return notification
  }

  async findMyNotifications(userId: string, query: FindNotificationsQueryDto) {
    const page = query.page ?? 1
    const limit = Math.min(query.limit ?? 20, 50)
    const skip = (page - 1) * limit

    return this.prisma.notification.findMany({
      where: {
        userId,
        ...(query.isRead !== undefined && { isRead: query.isRead })
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit
    })
  }

  async countUnread(userId: string) {
    const count = await this.prisma.notification.count({
      where: { userId, isRead: false }
    })

    return { count }
  }

  async markAsRead(userId: string, id: string) {
    const notification = await this.prisma.notification.findUnique({ where: { id } })

    if (!notification) {
      throw new NotFoundException('Уведомление не найдено')
    }

    if (notification.userId !== userId) {
      throw new ForbiddenException('Это уведомление принадлежит другому пользователю')
    }

    if (notification.isRead) {
      return notification
    }

    return this.prisma.notification.update({
      where: { id },
      data: { isRead: true }
    })
  }

  async markAllAsRead(userId: string) {
    await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true }
    })

    return { success: true }
  }

  // Вызывается из AdsService.reject() в момент отклонения объявления
  // модератором — раньше об этом можно было узнать только зайдя в "Мои
  // объявления" и заметив иконку с причиной (см. обсуждение с
  // пользователем). Дублируем письмом (см. обсуждение — фаза 2): in-app
  // уведомление доходит только если продавец сам зайдёт на сайт, письмо —
  // независимо от этого.
  // Удаляет устаревшие уведомления (сроки — NOTIFICATIONS_*_RETENTION_DAYS):
  // прочитанные старше 90 дней и любые старше 180. Возвращает, сколько удалено.
  async purgeExpired(now = new Date()): Promise<number> {
    const daysAgo = (days: number) => new Date(now.getTime() - days * MS_PER_DAY)

    const { count } = await this.prisma.notification.deleteMany({
      where: {
        OR: [
          { isRead: true, createdAt: { lt: daysAgo(NOTIFICATIONS_READ_RETENTION_DAYS) } },
          { createdAt: { lt: daysAgo(NOTIFICATIONS_UNREAD_RETENTION_DAYS) } }
        ]
      }
    })

    return count
  }

  async notifyAdRejected(userId: string, adId: string, adTitle: string, reason: string | null) {
    const notification = await this.create({
      userId,
      type: NotificationType.AD_REJECTED,
      title: 'Объявление отклонено',
      message: reason
        ? `Объявление «${adTitle}» отклонено модератором. Причина: ${reason}`
        : `Объявление «${adTitle}» отклонено модератором.`,
      link: `/ads/${adId}/edit`
    })

    // В отличие от записи в БД выше (намеренно без try/catch — это
    // локальная база, падать не должна, и если упадёт, лучше явно увидеть
    // 500), письмо — внешний сервис, зависящий от сети/SMTP. Если оно не
    // отправится, продавец всё равно узнает через in-app уведомление
    // (только что созданное) — падать из-за письма и мешать самому
    // отклонению объявления не должны.
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { email: true }
      })

      // Email необязателен (можно зарегистрироваться только по телефону,
      // см. User.email в схеме) — тогда просто не отправляем письмо.
      if (user?.email) {
        await this.mailService.sendAdRejectedEmail(user.email, adId, adTitle, reason)
      }
    } catch (error) {
      this.logger.error(`Не удалось отправить письмо об отклонении объявления ${adId}`, error)
    }

    return notification
  }

  // Вызывается из AdsService.publish() — модератор проверил объявление и
  // опубликовал его. Раньше продавец узнавал об этом, только открыв «Мои
  // объявления»: после отправки на модерацию объявление «пропадало» без вестей.
  async notifyAdPublished(userId: string, adId: string, adTitle: string) {
    return this.create({
      userId,
      type: NotificationType.AD_PUBLISHED,
      title: 'Объявление опубликовано',
      message: `Объявление «${adTitle}» прошло проверку и опубликовано.`,
      link: `/ads/${adId}`
    })
  }

  // Вызывается ночной чисткой (AdsDraftCleanupWorker): черновики давно не
  // менялись и через daysLeft дней будут удалены. Одно уведомление на владельца
  // (а не по каждому черновику), плюс письмо, если почта есть: тот, кто
  // регистрировался по телефону, узнает из уведомления и push. Падение письма
  // уведомление не отменяет, как и в notifyAdRejected.
  async notifyDraftsExpiring(userId: string, drafts: Array<{ id: string; title: string }>, daysLeft: number) {
    const [first] = drafts
    const timeLeft = formatDaysCount(daysLeft)

    const notification = await this.create({
      userId,
      type: NotificationType.AD_DRAFT_EXPIRING,
      title: 'Черновики скоро удалятся',
      message:
        drafts.length === 1
          ? `Черновик «${first.title}» не менялся почти месяц и будет удалён через ${timeLeft}. Опубликуйте его, если объявление ещё нужно.`
          : `Черновиков, которые не менялись почти месяц: ${drafts.length}. Они будут удалены через ${timeLeft}. Опубликуйте нужные.`,
      link: drafts.length === 1 ? `/ads/${first.id}/edit` : '/profile/settings/ads'
    })

    try {
      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true } })

      if (user?.email) await this.mailService.sendDraftsExpiringEmail(user.email, drafts, timeLeft)
    } catch (error) {
      this.logger.error(`Не удалось отправить письмо о скором удалении черновиков (пользователь ${userId})`, error)
    }

    return notification
  }

  // Вызывается из ConversationsService при каждом новом сообщении в
  // диалоге по объявлению. Только письмо: в список уведомлений («Объявление
  // отклонено», «Отзыв скрыт» и т. п.) новые сообщения НЕ попадают — они
  // дублировали бы вкладку «Сообщения», где у диалога есть счётчик
  // непрочитанного (шапка и нижняя панель сайта, вкладка приложения), и
  // заваливали бы колокольчик по записи на каждое сообщение. Письмо
  // необязательно (email может отсутствовать — регистрация по телефону, см.
  // User.email в схеме): падать из-за него отправка сообщения не должна.
  //
  // messageText обрезается до превью — это письмо, а не сам чат.
  async notifyNewMessageByEmail(
    recipientId: string,
    conversationId: string,
    adTitle: string,
    senderName: string,
    messageText: string
  ) {
    const MESSAGE_PREVIEW_LENGTH = 200
    const trimmedText = messageText.trim()
    const preview =
      trimmedText.length > MESSAGE_PREVIEW_LENGTH ? `${trimmedText.slice(0, MESSAGE_PREVIEW_LENGTH)}…` : trimmedText

    try {
      const user = await this.prisma.user.findUnique({
        where: { id: recipientId },
        select: { email: true }
      })

      if (user?.email) {
        await this.mailService.sendNewMessageEmail(user.email, conversationId, adTitle, senderName, preview)
      }
    } catch (error) {
      this.logger.error(`Не удалось отправить письмо о новом сообщении (диалог ${conversationId})`, error)
    }
  }

  // Решения модератора по отзыву автора. Только in-app: это ответ на его
  // действие на сайте, а не событие, о котором нужно сообщать письмом. Не
  // идёт через try/catch — запись в локальную базу, см. notifyAdRejected.
  async notifySellerReviewHidden(authorId: string, sellerId: string) {
    return this.create({
      userId: authorId,
      type: NotificationType.SELLER_REVIEW_HIDDEN,
      title: 'Отзыв скрыт модератором',
      message: 'Ваш отзыв о продавце нарушает правила площадки и скрыт. В рейтинг он не входит.',
      link: `/sellers/${sellerId}`
    })
  }

  async notifySellerReviewPublished(authorId: string, sellerId: string) {
    return this.create({
      userId: authorId,
      type: NotificationType.SELLER_REVIEW_PUBLISHED,
      title: 'Отзыв опубликован',
      message: 'Модератор проверил ваш отзыв о продавце — он опубликован и учтён в рейтинге.',
      link: `/sellers/${sellerId}`
    })
  }

  // Меры модератора по жалобам на продавца. Только in-app, как и решения по
  // отзывам: продавец увидит их в уведомлениях, а объявления — в «Моих
  // объявлениях».
  async notifySellerWarning(sellerId: string) {
    return this.create({
      userId: sellerId,
      type: NotificationType.SELLER_WARNING,
      title: 'Предупреждение от модератора',
      message:
        'На вас поступили жалобы от покупателей, модератор их проверил. Повторные нарушения правил площадки приведут к более строгим мерам.',
      link: '/safety'
    })
  }

  async notifySellerAdsSuspended(sellerId: string) {
    return this.create({
      userId: sellerId,
      type: NotificationType.SELLER_ADS_SUSPENDED,
      title: 'Объявления приостановлены',
      message:
        'На вас поступило несколько жалоб, поэтому объявления скрыты до проверки модератором. Пока она идёт, изменить или удалить их нельзя.',
      link: '/profile/settings/ads'
    })
  }

  async notifySellerAdsRestored(sellerId: string) {
    return this.create({
      userId: sellerId,
      type: NotificationType.SELLER_ADS_RESTORED,
      title: 'Объявления снова опубликованы',
      message: 'Модератор завершил проверку жалоб, ваши объявления снова доступны покупателям.',
      link: '/profile/settings/ads'
    })
  }

  // Отзывы. Только in-app, как и остальные уведомления рейтингов. Продавцу —
  // когда о нём появился опубликованный отзыв (сразу или после проверки
  // модератором), автору — когда продавец впервые ответил на его отзыв.
  // Вызываются вне транзакций отзывов: сбой уведомления не должен ронять
  // сам отзыв, см. SellerReviewsService.
  async notifySellerReviewReceived(sellerId: string) {
    return this.create({
      userId: sellerId,
      type: NotificationType.SELLER_REVIEW_RECEIVED,
      title: 'Новый отзыв о вас',
      message: 'Покупатель оставил отзыв. Прочитать его и ответить можно на вашей странице продавца.',
      link: `/sellers/${sellerId}?tab=reviews`
    })
  }

  async notifySellerReviewReplied(authorId: string, sellerId: string) {
    return this.create({
      userId: authorId,
      type: NotificationType.SELLER_REVIEW_REPLIED,
      title: 'Продавец ответил на ваш отзыв',
      message: 'Ответ продавца виден под вашим отзывом на его странице.',
      link: `/sellers/${sellerId}?tab=reviews`
    })
  }

  // Покупателю: продавец отметил сделку состоявшейся. Приглашение оценить
  // продавца: кнопка «Оставить отзыв» живёт внутри диалога, и без уведомления
  // многие в него не вернулись бы. Только in-app, ссылка ведёт в сам диалог.
  async notifyDealConfirmed(buyerId: string, conversationId: string) {
    const link = `/profile/settings/messages?c=${conversationId}`

    // Продавец может снимать и ставить отметку заново — приглашение оценить
    // по одному и тому же диалогу приходит один раз, а не при каждом включении.
    const alreadyInvited = await this.prisma.notification.findFirst({
      where: { userId: buyerId, type: NotificationType.SELLER_DEAL_CONFIRMED, link },
      select: { id: true }
    })

    if (alreadyInvited) return null

    return this.create({
      userId: buyerId,
      type: NotificationType.SELLER_DEAL_CONFIRMED,
      title: 'Продавец отметил сделку состоявшейся',
      message: 'Вы можете оценить продавца: откройте диалог и нажмите «Оставить отзыв».',
      link
    })
  }
}
