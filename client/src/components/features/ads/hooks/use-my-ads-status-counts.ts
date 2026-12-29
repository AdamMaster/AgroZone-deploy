'use client'

import { useQuery } from '@tanstack/react-query'

import { adsService } from '../services/ads.service'

export function useMyAdsStatusCounts() {
  const { data, isLoading } = useQuery({
    queryKey: ['my-ads', 'status-counts'],
    queryFn: () => adsService.getMyAdsStatusCounts()
  })

  return {
    counts: data ?? {},
    isLoading
  }
}
