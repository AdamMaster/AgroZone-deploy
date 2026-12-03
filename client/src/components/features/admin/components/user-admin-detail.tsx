'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { AdPhoto } from '@/components/features/ads/components/ad-photo'
import { UserAvatar } from '@/components/features/user/components'
import { Button, ButtonBack } from '@/components/ui'

import { AD_STATUS_LABELS } from '@/shared/constants/ad-statuses'
import { AUTH_METHOD_LABELS } from '@/shared/constants/auth-method-labels'
import { USER_TYPE_LABELS } from '@/shared/constants/user-types'
import { formatFullDate, formatPhoneNumber, formatPriceWithUnit } from '@/shared/utils'

import { cn } from '@/lib/utils'

import { useAdminUserAds } from '../../ads/hooks'
import { ADMIN_BUTTON_CLASS } from '../constants/admin-ui.constants'
import { useAdminUserDetail } from '../hooks'
import { DeleteAdAdminDialog } from './delete-ad-admin-dialog'
import { SetAdCategoryDialog } from './set-ad-category-dialog'
import { SetAdExpirationDialog } from './set-ad-expiration-dialog'
import { SetEmailDialog } from './set-email-dialog'
import { SetPasswordDialog } from './set-password-dialog'
import { SetPremiumDialog } from './set-premium-dialog'
import { UserBadges } from './user-badges'
import { UserSecurityEvents } from './user-security-events'

interface UserAdminDetailProps {
  id: string
}

export const UserAdminDetail = ({ id }: UserAdminDetailProps) => {
  const router = useRouter()
  const { user, isLoading, isError } = useAdminUserDetail(id)
  const { ads, total: totalAds, isFetchingNextPage, hasNextPage, fetchNextPage } = useAdminUserAds(id)

  if (isLoading) {
    return <p className='py-6 text-sm text-mist-50'>Загрузка...</p>
  }

  if (isError || !user) {
    return (
      <div className='py-6 text-mist-50'>
        <ButtonBack className='mb-4' onClick={() => router.push('/admin/users')} />
        <p className='text-sm'>Пользователь не найден.</p>
      </div>
    )
  }

  const primaryPhone = user.phones.find(phone => phone.isPrimary)?.phone ?? user.phones[0]?.phone

  return (
    <div className='max-w-3xl py-6 text-mist-50'>
      <ButtonBack className='mb-4 bg-mist-700 hover:bg-mist-600' onClick={() => router.push('/admin/users')} />

      <div className='mb-6 flex items-start gap-4'>
        <UserAvatar user={user} size='lg' />

        <div className='min-w-0 flex-1'>
          <div className='flex flex-wrap items-center gap-2'>
            <h1 className='text-xl font-semibold'>{user.displayName || 'Без имени'}</h1>
            <UserBadges role={user.role} premiumUntil={user.premiumUntil} deletedAt={user.deletedAt} />
          </div>
          <p className='mt-1 text-sm text-mist-300'>
            {USER_TYPE_LABELS[user.type]} · с нами с {formatFullDate(user.createdAt)}
          </p>
        </div>
      </div>

      <div className='mb-6 grid grid-cols-1 gap-2 sm:grid-cols-2'>
        <div className='rounded-md bg-mist-700/30 p-3'>
          <p className='text-xs text-mist-400'>Телефоны</p>
          {user.phones.length === 0 ? (
            <p className='text-sm'>—</p>
          ) : (
            <div className='flex flex-col gap-0.5'>
              {user.phones.map(phone => (
                <p key={phone.id} className='text-sm'>
                  {formatPhoneNumber(phone.phone)}
                  {phone.isPrimary && <span className='ml-1.5 text-xs text-mist-400'>основной</span>}
                  {!phone.isVerified && <span className='ml-1.5 text-xs text-amber-400'>не подтверждён</span>}
                </p>
              ))}
            </div>
          )}
        </div>
        <div className='rounded-md bg-mist-700/30 p-3'>
          <p className='text-xs text-mist-400'>Email</p>
          <div className='mt-0.5 flex items-center justify-between gap-2'>
            <p className='truncate text-sm'>{user.email ?? '—'}</p>
            <SetEmailDialog userId={id} email={user.email} />
          </div>
        </div>

        <div className='rounded-md bg-mist-700/30 p-3'>
          <p className='text-xs text-mist-400'>Вход</p>
          <div className='mt-0.5 flex items-center justify-between gap-2'>
            <p className='text-sm'>
              {primaryPhone ? 'По телефону (звонок)' : 'Только через OAuth'}
              {user.hasPassword ? ', пароль установлен' : ''}
            </p>
            <SetPasswordDialog userId={id} />
          </div>
          {user.accounts.length > 0 && (
            <p className='mt-1 text-sm text-mist-300'>
              Также:{' '}
              {user.accounts
                .map(account => AUTH_METHOD_LABELS[account.provider.toUpperCase()] ?? account.provider)
                .join(', ')}
            </p>
          )}
        </div>

        <div className='rounded-md bg-mist-700/30 p-3'>
          <p className='text-xs text-mist-400'>Premium до</p>
          <div className='mt-0.5 flex items-center justify-between gap-2'>
            <p className='text-sm'>{user.premiumUntil ? formatFullDate(user.premiumUntil) : 'Не активен'}</p>
            <SetPremiumDialog userId={id} premiumUntil={user.premiumUntil} />
          </div>
        </div>

        {user.businessVerifiedAt && (
          <div className='rounded-md bg-mist-700/30 p-3 sm:col-span-2'>
            <p className='text-xs text-mist-400'>Бизнес подтверждён (ИНН {user.businessInn})</p>
            <p className='text-sm'>{user.businessName}</p>
          </div>
        )}
      </div>

      <h2 className='mb-3 text-lg font-semibold'>История событий</h2>

      <div className='mb-6'>
        <UserSecurityEvents userId={id} />
      </div>

      <h2 className='mb-3 text-lg font-semibold'>Объявления {totalAds > 0 && `(${totalAds})`}</h2>

      {ads.length === 0 && <p className='text-sm text-mist-300'>Объявлений нет.</p>}

      <div className='flex flex-col gap-2'>
        {ads.map(ad => (
          <div
            key={ad.id}
            className='flex flex-col items-start gap-3 rounded-md bg-mist-700/30 p-3 hover:bg-mist-700/40 sm:flex-row sm:items-center'
          >
            <Link
              href={`/ads/${ad.id}`}
              target='_blank'
              className='flex w-full min-w-0 flex-1 flex-wrap items-start gap-3 sm:flex-nowrap sm:items-center'
            >
              <div className='relative size-14 shrink-0 overflow-hidden rounded-sm bg-mist-700'>
                {ad.images[0] && (
                  <AdPhoto src={ad.images[0]} alt={ad.title} fill className='object-cover' sizes='56px' />
                )}
              </div>

              <div className='min-w-0 flex-1'>
                <div className='flex flex-wrap items-center gap-0 sm:flex-nowrap sm:gap-2'>
                  <span className='truncate font-medium'>{ad.title}</span>
                  <span className='-order-1 rounded-full bg-mist-500/30 px-2 py-0.5 text-[11px] text-mist-200 sm:order-1'>
                    {AD_STATUS_LABELS[ad.status] ?? ad.status}
                  </span>
                </div>
                <p className='text-sm text-mist-300'>
                  {formatPriceWithUnit(ad.price, ad.unit)} · {formatFullDate(ad.createdAt)}
                </p>
                {ad.status === 'REJECTED' && ad.rejectionReason && (
                  <p className='mt-0.5 text-xs text-red-400'>{ad.rejectionReason}</p>
                )}
              </div>
            </Link>

            <div className='flex shrink-0 gap-1'>
              <SetAdCategoryDialog adId={ad.id} userId={id} categoryId={ad.categoryId} features={ad.features} />
              <SetAdExpirationDialog adId={ad.id} userId={id} expiresAt={ad.expiresAt} />
              <DeleteAdAdminDialog adId={ad.id} adTitle={ad.title} userId={id} />
            </div>
          </div>
        ))}
      </div>

      {hasNextPage && (
        <div className='mt-4 flex justify-center'>
          <Button
            type='button'
            size='sm'
            className={cn(ADMIN_BUTTON_CLASS)}
            disabled={isFetchingNextPage}
            onClick={() => fetchNextPage()}
          >
            {isFetchingNextPage ? 'Загружаем...' : 'Показать ещё'}
          </Button>
        </div>
      )}
    </div>
  )
}
