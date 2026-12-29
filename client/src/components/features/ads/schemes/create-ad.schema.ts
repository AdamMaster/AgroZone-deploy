import { z } from 'zod'

import { isValidPhone } from '@/shared/utils/format-phone-numbers'

export const CreateAdSchema = z.object({
  title: z.string().min(3, 'Название должно быть не менее 3 символов'),
  description: z.string().min(10, 'Описание должно быть не менее 10 символов'),
  priceFrom: z.boolean().optional(),
  vatIncluded: z.boolean().nullish(),
  price: z
    .string()
    .optional()
    .refine(
      value => !value?.trim() || (/^\d+(?:\.\d+)?$/.test(value.trim()) && Number(value) <= Number.MAX_SAFE_INTEGER),
      'Введите корректную цену'
    ),
  // Значение — enum Prisma PriceUnit ('ITEM', 'TON', 'KG', ...), см.
  // server/prisma/schema.prisma. 'ITEM' — универсальный запасной вариант,
  // подходит для любой категории.
  unit: z.string().default('ITEM'),
  images: z.array(z.any()).default([]),
  address: z.string().trim().min(5, 'Укажите адрес'),
  // 0, 0 — «координат нет»: у части адресов подсказка их не возвращает. Форму
  // это не блокирует: точку по тексту адреса определяет сервер (AdsService
  // .resolvePoint), а если не сможет — вернёт понятную ошибку.
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  // Заполняются автоматически из AddressInput (тот же DaData-ответ, что и
  // адрес/координаты) — не отдельное поле формы, пользователь их не вводит.
  region: z.string().optional(),
  regionIsoCode: z.string().optional(),
  locality: z.string().optional(),
  localityFiasId: z.string().optional(),
  phone: z.string().refine(value => !value || isValidPhone(value), 'Некорректный формат телефона'),

  categoryId: z.string().min(1, 'Выберите категорию'),
  categoryFeatures: z.record(z.string(), z.any()).optional().default({})
})

// Черновик сохраняется неполным: обязательны только название и категория, всё
// остальное можно дозаполнить позже. Полную проверку (CreateAdSchema)
// проходит публикация, а на сервере её дублирует отправка черновика на
// модерацию (AdsService.activate).
export const PublishAdSchema = CreateAdSchema.extend({
  images: CreateAdSchema.shape.images.unwrap().min(1, 'Добавьте хотя бы одно фото')
})

export const DraftAdFieldsSchema = CreateAdSchema.pick({ title: true, categoryId: true })

export const DRAFT_REQUIRED_FIELDS = ['title', 'categoryId'] as const

export type TypeCreateAdSchema = z.input<typeof CreateAdSchema>
