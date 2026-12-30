import { formatDaysCount } from '../../libs/common/utils/format-days-count.util'

function remainingTime(deadline: Date) {
  const days = (deadline.getTime() - Date.now()) / 86_400_000
  return days < 1 ? 'Меньше чем через сутки' : `Через ${formatDaysCount(Math.ceil(days))}`
}

export function expirySubject(deadline: Date | null) {
  return deadline ? 'Срок публикации скоро закончится' : 'Срок публикации истёк'
}

export function expiryBody(deadline: Date | null) {
  return deadline
    ? `${remainingTime(deadline)} объявление исчезнет из поиска. После этого вы сможете опубликовать его снова на 30 дней.`
    : 'Объявление больше не показывается в поиске. Опубликуйте его снова, чтобы покупатели могли найти его ещё 30 дней.'
}
