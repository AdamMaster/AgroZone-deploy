'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { METRIKA_GOALS, reachGoal, toastMessageHandler } from '@/shared/utils'

import { adsService } from '../services/ads.service'
import { useAdCreationId } from './use-ad-creation-id'

export function useCreateAd() {
  const getCreationId = useAdCreationId()
  const queryClient = useQueryClient()
  const router = useRouter()

  const { mutateAsync: createAd, isPending: isLoadingCreate } = useMutation({
    mutationKey: ['create ad'],
    mutationFn: (data: FormData) => adsService.create(data, getCreationId()),
    onSuccess() {
      toast.success('Объявление успешно создано!')
      queryClient.invalidateQueries({ queryKey: ['my-ads'] })
      // Если нужно обновить список всех объявлений:
      // queryClient.invalidateQueries({ queryKey: ['ads'] })

      // Цель "ad_submit" (F15 в ROADMAP.md) — момент подачи объявления
      // (уходит на модерацию), а не момент публикации после неё — так же,
      // как остальные 4 цели считают само действие пользователя, а не его
      // последующее одобрение сервером/модератором.
      reachGoal(METRIKA_GOALS.AD_SUBMIT)

      router.push('/profile/settings/ads')
    },
    onError(error) {
      toastMessageHandler(error)
    }
  })

  return { createAd, isLoadingCreate }
}
