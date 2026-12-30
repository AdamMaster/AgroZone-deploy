'use client'

import { useState } from 'react'
import { notFound, useRouter } from 'next/navigation'

import { Loading } from '@/components/ui'

import { formatAccountPhone } from '@/shared/utils/format-phone-numbers'

import { useMyAd, useUpdateAd, useUpdateAndPublishAd } from '../hooks'
import { useSaveDraft } from '../hooks/use-save-draft-ad'
import { TypeCreateAdSchema } from '../schemes'
import { ICategory } from '../types/ad.types'
import { appendImageFields } from '../utils/append-image-fields'
import { buildAdFormData } from '../utils/build-ad-form-data'
import { AdForm } from './ad-form'

interface AdEditProps {
  id: string
  categories: ICategory[]
}

export const AdEdit = ({ id, categories }: AdEditProps) => {
  const { ad: loadedAd, isLoading: isLoadingAd } = useMyAd(id)
  const [snapshot, setSnapshot] = useState(loadedAd)
  if (loadedAd && snapshot?.id !== loadedAd.id) setSnapshot(loadedAd)
  const ad = snapshot ?? loadedAd
  const { updateAd, isLoadingUpdate } = useUpdateAd(id)
  const { updateAndPublishAd, isLoadingUpdateAndPublish } = useUpdateAndPublishAd(id)
  const { saveDraft, isLoadingSaveDraft } = useSaveDraft(id)
  const router = useRouter()

  if (isLoadingAd) return <Loading />

  // Объявления нет (удалено, чужое) — страница «не найдено», а не вечная
  // загрузка: сюда, например, ведёт старое уведомление об отклонении.
  if (!ad) return notFound()

  const initialData: TypeCreateAdSchema = {
    title: ad.title,
    description: ad.description,
    unit: ad.unit ?? 'ITEM',
    priceFrom: ad.priceFrom ?? false,
    vatIncluded: ad.vatIncluded,
    price: ad.price?.toString(),
    categoryId: ad.categoryId,
    address: ad.address,
    lat: ad.lat,
    lng: ad.lng,
    region: ad.region ?? undefined,
    regionIsoCode: ad.regionIsoCode ?? undefined,
    locality: ad.locality ?? undefined,
    localityFiasId: ad.localityFiasId ?? undefined,
    // Владельческий эндпоинт (useMyAd -> GET /ads/my/:id) номер по-
    // прежнему отдаёт всегда — ?? '' только чтобы удовлетворить общий тип
    // IAd.phone, который стал опциональным из-за публичного findOne (см.
    // B2 в ROADMAP.md, ad.types.ts).
    phone: formatAccountPhone(ad.phone),
    images: ad.images,
    categoryFeatures: ad.features ?? {}
  }

  // Для опубликованного объявления сервер проверяет наличие изменений.
  const sendsToReviewOnSave = ad.status === 'PUBLISHED' || ad.status === 'REJECTED'
  const canPublishOnSave = ad.status === 'DRAFT' || ad.status === 'ARCHIVED' || ad.status === 'EXPIRED'

  const buildUpdateFormData = (values: TypeCreateAdSchema) => {
    const formData = buildAdFormData(values)
    if (ad.galleryVersion) formData.append('galleryVersion', ad.galleryVersion)

    appendImageFields(formData, values.images ?? [], 'images')
    return formData
  }

  const onSubmit = (values: TypeCreateAdSchema) => updateAd(buildUpdateFormData(values), sendsToReviewOnSave)

  const onSubmitAndPublish = (values: TypeCreateAdSchema) => updateAndPublishAd(buildUpdateFormData(values))

  // Тот же формат FormData, что и в AdCreate.onSaveDraft — это тот же
  // POST /ads/draft (см. AdsService.saveDraft), а не PATCH /ads/:id, что
  // использует onSubmit выше, поэтому и поле для новых файлов другое
  // ('files', а не 'images').
  //
  // values.images тут может быть undefined (Partial-форма черновика,
  // шаг с фото мог ещё не наступить) — в отличие от onSubmit выше, где
  // полная схема гарантирует массив. Поэтому existingImages трогаем
  // только если images реально пришли в этом сабмите — иначе сервер
  // верно подставит текущие фото черновика сам (см. AdsService.saveDraft,
  // `existingImages ?? ad.images`).
  const onSaveDraftSubmit = (values: Partial<TypeCreateAdSchema>) => {
    const formData = buildAdFormData(values)
    if (ad.galleryVersion) formData.append('galleryVersion', ad.galleryVersion)

    if (values.images !== undefined) {
      appendImageFields(formData, values.images, 'files')
    }

    return saveDraft(formData, {
      onSuccess: () => {
        router.push('/profile/settings/ads')
      }
    })
  }

  return (
    <AdForm
      categories={categories}
      initialData={initialData}
      isSubmitting={isLoadingUpdate || isLoadingUpdateAndPublish}
      isSaveDrafting={isLoadingSaveDraft}
      rejectionReason={ad.rejectionReason}
      sendsToReviewOnSave={sendsToReviewOnSave}
      isDraft={ad.status === 'DRAFT'}
      onSubmit={onSubmit}
      onSubmitAndPublish={canPublishOnSave ? onSubmitAndPublish : undefined}
      onSaveDraft={onSaveDraftSubmit}
    />
  )
}
