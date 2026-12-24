import { ImageIcon } from 'lucide-react'
import Link from 'next/link'

import { Heading } from '@/components/ui'

import { formatPriceWithUnit } from '@/shared/utils'

import { useRemoveFavorite } from '../hooks'
import { type AdCardData } from '../types/ad.types'
import { AdPhoto } from './ad-photo'
import { FavoriteButton } from './favorite-button'

interface AdFavoriteCardProps {
  favorite: AdCardData
}

export const AdFavoriteCard = ({ favorite }: AdFavoriteCardProps) => {
  const { removeFavorite, isRemovingFavorite } = useRemoveFavorite()

  return (
    <div className='flex max-w-132 gap-2.5 sm:gap-4'>
      <Link
        href={`/ads/${favorite.id}`}
        className='relative flex h-20 w-22 flex-shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 sm:h-30 sm:w-40'
      >
        {favorite.images.length ? (
          <AdPhoto
            src={favorite.images?.[0] || ''}
            alt={favorite.title}
            className='h-full w-full object-cover'
            fill
            sizes='160px'
          />
        ) : (
          <ImageIcon className='size-8 text-gray-400' />
        )}
      </Link>

      <div className='flex flex-grow flex-col'>
        <div className='relative flex gap-3 pr-8'>
          <Heading level={4} className='font-normal sm:text-lg sm:font-bold'>
            <Link href={`/ads/${favorite.id}`} className='hover:text-primary'>
              {favorite.title}
            </Link>
          </Heading>
          <FavoriteButton
            onClick={() => removeFavorite(favorite.id)}
            isFavorite={true}
            isLoading={isRemovingFavorite}
          />
        </div>
        <p className='text-[16px] font-bold sm:mb-3 sm:text-lg'>
          {formatPriceWithUnit(favorite.price, favorite.unit, favorite.vatIncluded, favorite.priceFrom)}
        </p>
        <p className='text-[13px] text-gray-500'>{favorite.address}</p>
      </div>
    </div>
  )
}
