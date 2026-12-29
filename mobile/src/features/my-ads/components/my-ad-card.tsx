import { Fragment, memo, useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import { AdRowCover } from '@/features/ads/components/ad-row'
import { AD_BADGE_LABELS } from '@/features/ads/constants/ad-badges'

import { useThemeColor } from '@/shared/hooks/use-theme-color'
import { CircleAlert, Crown, SquarePen } from '@/shared/icons/lucide'
import { formatDayMonth, formatRelativeDay, isFutureDate } from '@/shared/utils/date'
import { formatPriceWithUnit } from '@/shared/utils/format-price'

import type { MyAd } from '../types/my-ad.types'

interface MyAdCardProps {
  ad: MyAd
  // Премиум владельца сам поднимает объявления и выделяет цену.
  isOwnerPremium: boolean
  onOpen: (ad: MyAd) => void
  onEdit: (ad: MyAd) => void
}

// Пояснения — те же тексты, что во всплывающих подсказках сайта. На
// телефоне наведения нет, поэтому показываем их по нажатию.
const HINTS = {
  pending:
    'Мы проверяем объявление на соответствие правилам площадки. Обычно модерация занимает около 15 минут, но в отдельных случаях может занять до 24 часов.',
  suspended:
    'На вас поступили жалобы, объявление скрыто от покупателей до решения модератора. Изменить или удалить его пока нельзя.',
  premium:
    'Премиум-аккаунт сам поднимает все ваши объявления в топ каждый день и выделяет цену — эти услуги можно не покупать, только значок премиум не заменяет.'
} as const

type HintKey = keyof typeof HINTS | 'rejected'

// Строка «Моих объявлений» — как AdShortCard сайта на телефоне: фото 88×80,
// название, статус, цена, адрес, карандаш «Редактировать» и строка с
// платными услугами под ней.
export const MyAdCard = memo(function MyAdCard({ ad, isOwnerPremium, onOpen, onEdit }: MyAdCardProps) {
  const [hint, setHint] = useState<HintKey | null>(null)
  const iconColor = useThemeColor('--color-gray-950')
  const editLabel = ad.status === 'REJECTED' ? 'Исправить' : 'Редактировать'

  const toggleHint = (key: HintKey) => setHint(current => (current === key ? null : key))
  const hintText = hint === 'rejected' ? ad.rejectionReason : hint ? HINTS[hint] : null

  const services = [
    isFutureDate(ad.bumpServiceUntil) && `Поднятие активно до ${formatDayMonth(ad.bumpServiceUntil!)}`,
    ad.bumpedAt && `Поднято ${formatRelativeDay(ad.bumpedAt)}`,
    isFutureDate(ad.priceHighlightUntil) && `Цена выделена до ${formatDayMonth(ad.priceHighlightUntil!)}`,
    ad.badge &&
      isFutureDate(ad.badgeUntil) &&
      `Значок «${AD_BADGE_LABELS[ad.badge]}» до ${formatDayMonth(ad.badgeUntil!)}`
  ].filter((item): item is string => Boolean(item))

  return (
    <View>
      <View className='flex-row gap-2.5'>
        <Pressable
          accessibilityRole='link'
          accessibilityLabel={ad.title}
          onPress={() => onOpen(ad)}
          className='h-20 w-22 items-center justify-center overflow-hidden rounded-lg bg-slate-100'
        >
          <AdRowCover coverUrl={ad.images[0]} adId={ad.id} />
        </Pressable>

        <View className='flex-1'>
          {ad.status === 'PENDING' && (
            <Pressable onPress={() => toggleHint('pending')} className='mb-1 self-start' hitSlop={4}>
              <Text className='rounded-2xl bg-amber-200 px-2 py-0.5 text-xs text-neutral-900'>На модерации</Text>
            </Pressable>
          )}
          {ad.status === 'SUSPENDED' && (
            <Pressable onPress={() => toggleHint('suspended')} className='mb-1 self-start' hitSlop={4}>
              <Text className='rounded-2xl bg-red-100 px-2 py-0.5 text-xs text-red-600'>Приостановлено</Text>
            </Pressable>
          )}
          <View className='flex-row items-center gap-2'>
            <Pressable onPress={() => onOpen(ad)} className='shrink'>
              <Text className='text-base leading-tight text-gray-900'>{ad.title}</Text>
            </Pressable>
            {ad.status === 'REJECTED' && ad.rejectionReason && (
              <Pressable
                accessibilityRole='button'
                accessibilityLabel='Причина отклонения'
                onPress={() => toggleHint('rejected')}
                hitSlop={8}
              >
                <CircleAlert size={16} color='#f59e0b' />
              </Pressable>
            )}
          </View>
          {ad.status === 'EXPIRED' && (
            <Text className='self-start rounded-2xl bg-amber-200 px-2 py-0.5 text-xs text-neutral-900'>
              Срок действия истек
            </Text>
          )}
          <Text className='text-base font-bold text-gray-950'>
            {formatPriceWithUnit(ad.price, ad.unit, ad.vatIncluded, ad.priceFrom)}
          </Text>
          {ad.address !== '' && <Text className='text-[13px] text-gray-500'>{ad.address}</Text>}
          {ad.publicationTerm && (
            <Text className={ad.publicationTerm.urgent ? 'text-[13px] text-orange-700' : 'text-[13px] text-gray-500'}>
              {ad.publicationTerm.text}
            </Text>
          )}
        </View>

        {ad.status !== 'SUSPENDED' && (
          <Pressable accessibilityRole='button' accessibilityLabel={editLabel} onPress={() => onEdit(ad)} hitSlop={8}>
            <SquarePen size={20} color={iconColor} />
          </Pressable>
        )}
      </View>

      {hintText && (
        <Pressable onPress={() => setHint(null)} className='mt-2 rounded-md bg-gray-900 px-3 py-2 dark:bg-gray-200'>
          <Text className='text-xs leading-snug text-white dark:text-gray-950'>{hintText}</Text>
        </Pressable>
      )}

      {(isOwnerPremium || services.length > 0) && (
        <View className='mt-2 flex-row flex-wrap items-center gap-x-2'>
          {isOwnerPremium && (
            <Pressable onPress={() => toggleHint('premium')} className='flex-row items-center gap-1'>
              <Crown size={12} color='#fe9a00' />
              <Text className='text-[11px] font-medium text-amber-500'>
                Поднятие и выделение цены уже включены премиумом
              </Text>
            </Pressable>
          )}
          {services.map((service, index) => (
            <Fragment key={service}>
              {(isOwnerPremium || index > 0) && <Text className='text-[11px] text-gray-400'>-</Text>}
              <Text className='text-[11px] text-gray-500'>{service}</Text>
            </Fragment>
          ))}
        </View>
      )}
    </View>
  )
})
