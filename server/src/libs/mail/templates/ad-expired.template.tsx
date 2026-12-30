import { Body, Heading, Html, Link, Tailwind, Text } from '@react-email/components'
import * as React from 'react'

import { formatDaysCount } from '../../common/utils/format-days-count.util'

function remainingTime(deadline: Date) {
  const days = (deadline.getTime() - Date.now()) / 86_400_000
  return days < 1 ? 'Меньше чем через сутки' : `Через ${formatDaysCount(Math.ceil(days))}`
}

export function expirySubject(deadline: Date | null) {
  return deadline ? 'Срок публикации скоро закончится' : 'Срок публикации истёк'
}

export function AdExpiredTemplate({
  domain,
  adId,
  adTitle,
  deadline
}: {
  domain: string
  adId: string
  adTitle: string
  deadline: Date | null
}) {
  const link = `${domain.replace(/\/$/, '')}/ads/${encodeURIComponent(adId)}/my`
  return (
    <Tailwind>
      <Html lang='ru'>
        <Body className='text-black'>
          <Heading as='h2'>{expirySubject(deadline)}</Heading>
          <Text>
            {deadline
              ? `${remainingTime(deadline)} объявление исчезнет из поиска. После этого вы сможете опубликовать его снова на 30 дней.`
              : 'Объявление больше не показывается в поиске. Опубликуйте его снова, чтобы покупатели могли найти его ещё 30 дней.'}
          </Text>
          <Text className='font-semibold'>{adTitle}</Text>
          <Link className='inline-block rounded-lg bg-[#5ea500] px-4 py-2 text-white' href={link}>
            {deadline ? 'Посмотреть объявление' : 'Опубликовать снова'}
          </Link>
          {!deadline && <Text className='text-gray-500'>Подтвердите публикацию в карточке объявления.</Text>}
        </Body>
      </Html>
    </Tailwind>
  )
}
