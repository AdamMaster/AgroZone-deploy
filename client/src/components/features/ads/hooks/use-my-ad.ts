'use client'

import { useQuery } from '@tanstack/react-query'

import { adsService } from '../services'

export function useMyAd(id: string, refreshOnOpen = false) {
  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['ad', id],
    queryFn: () => adsService.findOneForOwner(id),
    enabled: !!id, refetchOnMount: refreshOnOpen ? 'always' : true
  })

  return { ad: data, isLoading: isLoading || (refreshOnOpen && isFetching) }
}
