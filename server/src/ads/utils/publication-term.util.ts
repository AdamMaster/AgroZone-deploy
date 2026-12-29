import { formatDaysCount } from '@/libs/common/utils/format-days-count.util'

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
