import { z } from 'zod'

import { isValidPhone } from '@/shared/utils/phone'

import { isValidPrice } from '../lib/price'
import type { AdFormPhoto } from '../types/ad-form.types'

// Правила и тексты ошибок — как CreateAdSchema сайта.
export const adFormSchema = z.object({
  title: z.string().trim().min(3, 'Название должно быть не менее 3 символов'),
  description: z.string().trim().min(10, 'Описание должно быть не менее 10 символов'),
  // Строкой, как в поле ввода; пусто — «цена не указана».
  priceFrom: z.boolean().optional(),
  vatIncluded: z.boolean().nullish(),
  price: z.string().refine(isValidPrice, 'Введите корректную цену'),
  unit: z.string(),
  photos: z.array(z.custom<AdFormPhoto>()),
  address: z.string().trim().min(5, 'Укажите адрес'),
  // Точку даёт только выбранная подсказка адреса: набранный вручную текст
  // без неё — не место на карте (на сайте такой адрес уходил с точкой 0,0).
  location: z
    .object({
      lat: z.number(),
      lng: z.number(),
      region: z.string().optional(),
      regionIsoCode: z.string().optional(),
      locality: z.string().optional(),
      localityFiasId: z.string().optional()
    })
    .nullable()
    .refine(value => value !== null, 'Выберите адрес из подсказок'),
  phone: z.string().refine(value => !value || isValidPhone(value), 'Некорректный формат телефона'),
  categoryId: z.string().min(1, 'Выберите категорию'),
  categoryFeatures: z.record(z.string(), z.unknown())
})

// Черновик сохраняется неполным: обязательны только название и категория,
// остальное можно дозаполнить позже (как на сайте). Полную проверку проходит
// публикация, а на сервере её дублирует отправка черновика на модерацию.
export const DRAFT_REQUIRED_FIELDS = ['title', 'categoryId'] as const

// Поля формы (точки может ещё не быть) и проверенные значения для отправки
// (точка уже есть).
export const publishAdSchema = adFormSchema.extend({
  photos: adFormSchema.shape.photos.min(1, 'Добавьте хотя бы одно фото')
})

export type AdFormFields = z.input<typeof adFormSchema>
export type AdFormValues = z.output<typeof adFormSchema>
