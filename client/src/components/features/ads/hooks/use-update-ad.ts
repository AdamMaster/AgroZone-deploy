'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'

import { toastMessageHandler } from '@/shared/utils'

import { adsService } from '../services'

interface UpdateAdVariables {
  data: FormData
  // Возможна повторная проверка. Итоговый статус сообщает сервер.
  sentToReview?: boolean
}

export function useUpdateAd(id: string) {
  const queryClient = useQueryClient()
  const router = useRouter()

  const { mutateAsync, isPending: isLoadingUpdate } = useMutation({
    mutationKey: ['update ad', id],
    mutationFn: ({ data }: UpdateAdVariables) => adsService.update(id, data),
    onSuccess(updatedAd, variables) {
      if (variables.sentToReview && updatedAd.status === 'PUBLISHED') {
        toast.success('Объявление осталось опубликованным. Изменений нет')
      } else if (variables.sentToReview) {
        toast.success('Объявление отправлено на повторную проверку', {
          description: 'Модератор рассмотрит его ещё раз, обычно это занимает около 15 минут'
        })
      } else {
        toast.success('Объявление успешно обновлено!')
      }

      queryClient.invalidateQueries({ queryKey: ['my-ads'] })
      queryClient.invalidateQueries({ queryKey: ['ad', id] })
      router.push('/profile/settings/ads')
    },
    onError(error) {
      toastMessageHandler(error)
    }
  })

  const updateAd = (data: FormData, sentToReview?: boolean) => mutateAsync({ data, sentToReview })

  return { updateAd, isLoadingUpdate }
}
