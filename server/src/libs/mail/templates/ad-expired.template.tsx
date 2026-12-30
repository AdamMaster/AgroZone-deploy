import { Body, Heading, Html, Link, Tailwind, Text } from '@react-email/components'
import * as React from 'react'

import { expirySubject, expiryBody } from '../../../ads/utils/expiry-message.util'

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
          <Text>{expiryBody(deadline)}</Text>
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
