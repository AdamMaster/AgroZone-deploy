import { formatDaysCount } from '@/libs/common/utils/format-days-count.util'

import { AdStatus } from '@/generated/prisma/client'
import {
  AD_ARCHIVE_RETENTION_DAYS,
  AD_DRAFT_RETENTION_DAYS,
  ARCHIVE_CLEANUP_MINUTE,
  DRAFT_CLEANUP_MINUTE
} from '../constants/ads.constants'

const DAY = 86_400_000
const date = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'long' })
const calendarDay = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', dateStyle: 'short' })

export function publicationTerm(expiresAt: Date | null, now: Date) {
  if (!expiresAt) return { text: 'Без срока', urgent: false }
  const remaining = expiresAt.getTime() - now.getTime()
  if (remaining <= 0) return { text: 'Срок публикации истёк', urgent: true }
  if (calendarDay.format(expiresAt) === calendarDay.format(now)) {
    return { text: 'Срок истекает сегодня', urgent: true }
  }
  if (remaining < DAY) return { text: 'Осталось меньше суток', urgent: true }
  const days = Math.ceil(remaining / DAY)
  const count = formatDaysCount(days)
  const verb = count.endsWith(' день') ? 'остался' : 'осталось'
  return { text: `До ${date.format(expiresAt)} · ${verb} ${count}`, urgent: days <= 3 }
}

export function ownerAdTerm(
  ad: {
    status: AdStatus
    expiresAt: Date | null
    archivedAt: Date | null
    updatedAt: Date
  },
  now: Date
) {
  if (ad.status === AdStatus.PUBLISHED) return publicationTerm(ad.expiresAt, now)
  const draft = ad.status === AdStatus.DRAFT
  if (!draft && (ad.status !== AdStatus.ARCHIVED || !ad.archivedAt)) return null

  const due = new Date(draft ? ad.updatedAt : ad.archivedAt!)
  if (draft) due.setTime(due.getTime() + AD_DRAFT_RETENTION_DAYS * DAY)
  else due.setDate(due.getDate() + AD_ARCHIVE_RETENTION_DAYS)

  const cleanup = new Date(Math.max(now.getTime(), due.getTime()))
  cleanup.setHours(3, draft ? DRAFT_CLEANUP_MINUTE : ARCHIVE_CLEANUP_MINUTE, 0, 0)
  if (cleanup < due || cleanup <= now) cleanup.setDate(cleanup.getDate() + 1)
  const remaining = cleanup.getTime() - now.getTime()
  const urgent = remaining <= 3 * DAY
  if (!draft) return { text: `Объявление удалится ${date.format(cleanup)}`, urgent }

  if (remaining < DAY) {
    const when = calendarDay.format(cleanup) === calendarDay.format(now) ? 'сегодня' : 'завтра'
    return { text: `Черновик удалится ${when}`, urgent }
  }
  return { text: `Черновик удалится через ${formatDaysCount(Math.floor(remaining / DAY))}`, urgent }
}
