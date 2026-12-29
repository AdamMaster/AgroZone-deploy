'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useAdCreationId } from './use-ad-creation-id'
import { toast } from 'sonner'

import { toastMessageHandler } from '@/shared/utils'

import { adsService } from '../services/ads.service'
import { IAd } from '../types/ad.types'

// Импортируем интерфейс объявления

// initialDraftId — id уже существующего черновика, если он у нас уже есть
// (см. AdEdit: там объявление уже создано, просто ещё в статусе DRAFT, и
// "сохранить и выйти" должно обновлять ЕГО, а не плодить новый черновик
// каждым сохранением). AdCreate его не передаёт — там черновика ещё нет,
// draftId появится сам после первого успешного сохранения, как и раньше.
export function useSaveDraft(initialDraftId?: string) {
  const queryClient = useQueryClient()

  const [draftId, setDraftId] = useState<string | undefined>(initialDraftId)
  const getCreationId = useAdCreationId()

  const { mutateAsync: saveDraft, isPending: isLoadingSaveDraft } = useMutation({
    mutationKey: ['save draft ad'],
    mutationFn: (data: FormData) => adsService.saveDraft(data, draftId ? { id: draftId } : { creationId: getCreationId() }) as Promise<IAd>,
    onSuccess(response) {
      toast.success('Черновик успешно сохранен!')

      if (response?.id && !draftId) {
        setDraftId(response.id)
      }

      // Редактор читает defaultValues один раз. При повторном открытии ему нужны
      // свежие данные владельца, включая добавленные и удалённые фотографии.
      queryClient.resetQueries({ queryKey: ['ad', response.id], exact: true })
      queryClient.invalidateQueries({ queryKey: ['my-ads'] })
    },
    onError(error) {
      toastMessageHandler(error)
    }
  })

  return {
    saveDraft,
    isLoadingSaveDraft,
    draftId
  }
}
