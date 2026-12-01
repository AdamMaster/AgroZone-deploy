'use client'

import { useInfiniteQuery } from '@tanstack/react-query'

import { adsService } from '../services/ads.service'
import { IAd } from '../types/ad.types'

const LIMIT = 20

export function useMyAds() {
  const query = useInfiniteQuery({
    queryKey: ['my-ads'],
    queryFn: ({ pageParam }) => adsService.findMyAds(pageParam, LIMIT),
    initialPageParam: 1,
    getNextPageParam: (lastPage, allPages) => (lastPage.length === LIMIT ? allPages.length + 1 : undefined)
  })

  return {
    ads: query.data?.pages.flat() ?? [],
    isLoading: query.isLoading,
    isFetchingNextPage: query.isFetchingNextPage,
    hasNextPage: query.hasNextPage,
    fetchNextPage: query.fetchNextPage
  }
}
