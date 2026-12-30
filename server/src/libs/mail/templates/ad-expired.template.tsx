import { Body, Heading, Html, Link, Tailwind, Text } from '@react-email/components'
import * as React from 'react'

export function AdExpiredTemplate({
  domain,
  adId,
  adTitle,
  warning
}: {
  domain: string
  adId: string
  adTitle: string
  warning?: boolean
}) {
  const link = `${domain.replace(/\/$/, '')}/ads/${encodeURIComponent(adId)}/my`
  return (
    <Tailwind>
      <Html lang='ru'>
        <Body className='text-black'>
          <Heading as='h2'>{warning ? 'Срок размещения скоро закончится' : 'Объявление снято с публикации'}</Heading>
          <Text>
            {warning
              ? 'До окончания срока размещения осталось не более трёх дней. После этого объявление исчезнет из поиска.'
              : 'Срок размещения объявления закончился. Опубликуйте его снова, чтобы оно стало видно пользователям.'}
          </Text>
          <Text className='font-semibold'>{adTitle}</Text>
          <Link className='inline-block rounded-lg bg-[#5ea500] px-4 py-2 text-white' href={link}>
            {warning ? 'Посмотреть объявление' : 'Опубликовать снова'}
          </Link>
          {!warning && (
            <Text className='text-gray-500'>
              Подтвердите публикацию в карточке объявления, чтобы разместить его ещё на 30 дней.
            </Text>
          )}
        </Body>
      </Html>
    </Tailwind>
  )
}
