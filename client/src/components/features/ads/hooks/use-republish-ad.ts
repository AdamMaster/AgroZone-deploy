'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { toastMessageHandler } from '@/shared/utils'

import { adsService } from '../services'
import { IUpdateAdDto } from '../types/ad.types'

export function useRepublishAd() {
  const queryClient = useQueryClient()

  const { mutate: republishAd, isPending: isLoadingRepublishAd } = useMutation({
    mutationKey: ['republish ad'],
    mutationFn: ({ id, data }: { id: string; data?: IUpdateAdDto }) => adsService.republish(id, data), // Теперь вызываем republish

    onSuccess(ad, { id }) {
      toast.success(ad.status === 'PENDING' ? 'Объявление отправлено на модерацию' : 'Объявление опубликовано')
      queryClient.invalidateQueries({ queryKey: ['my-ads'] })
      queryClient.invalidateQueries({ queryKey: ['ad', id] })
    },
    onError(error) {
      toastMessageHandler(error)
    }
  })

  return { republishAd, isLoadingRepublishAd }
}
