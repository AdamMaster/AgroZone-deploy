import { BadRequestException } from '@nestjs/common'
import { plainToInstance } from 'class-transformer'
import { validateSync } from 'class-validator'
import { Prisma } from '@/generated/prisma/client'
import { normalizePhone } from '@/libs/common/utils/phone.util'
import { AD_PHONE_ERROR } from '../constants/ads.constants'
import { CreateAdDto } from '../dto/create-ad.dto'
import { getMissingPublishFields } from '../utils/get-missing-publish-fields.util'

const fields = new Map<string, string>([
  ['title', 'Название'],
  ['description', 'Описание'],
  ['categoryId', 'Категория'],
  ['phone', 'Телефон'],
  ['address', 'Адрес'],
  ['lat', 'Широта'],
  ['lng', 'Долгота'],
  ['region', 'Регион'],
  ['regionIsoCode', 'Код региона'],
  ['locality', 'Населённый пункт'],
  ['localityFiasId', 'Код населённого пункта'],
  ['features', 'Характеристики'],
  ['price', 'Цена'],
  ['priceFrom', 'Цена от'],
  ['unit', 'Единица цены'],
  ['vatIncluded', 'НДС']
])

export function checkPayload(payload: Prisma.InputJsonObject) {
  const json = JSON.stringify(payload)
  if (json.includes('\\u0000')) throw new BadRequestException('Недопустимый символ в строке')
  if (Buffer.byteLength(json) > 32768) throw new BadRequestException('Данные одной строки превышают 32 КБ')
  for (const [key, value] of Object.entries(payload)) {
    if (!fields.has(key)) throw new BadRequestException('Неизвестное поле строки')
    if (value == null) continue
    if (key === 'features') {
      if (typeof value !== 'object' || Array.isArray(value))
        throw new BadRequestException('Некорректный формат характеристик')
    } else if (typeof value === 'object')
      throw new BadRequestException('Ожидается простое значение поля «' + fields.get(key) + '»')
  }
}

function importPhone(value: unknown) {
  if (value == null || value === '') return undefined
  if (typeof value !== 'string' || !/^\+?[\d()\s\-‐‑–—]+$/u.test(value)) throw new BadRequestException(AD_PHONE_ERROR)
  const digits = value.replace(/\D/g, '')
  if (digits.length < 10 || digits.length > 15) throw new BadRequestException(AD_PHONE_ERROR)
  // В Excel и при ручном вводе у российского мобильного может отсутствовать код страны.
  if (!value.startsWith('+') && /^9\d{9}$/.test(digits)) return '+7' + digits
  return '+' + normalizePhone(value)
}

export function readImportRow(payload: Prisma.JsonValue) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload))
    throw new BadRequestException('Неверный формат строки')
  checkPayload(payload)
  const input = Object.fromEntries(
    Object.entries(payload).map(([key, v]) => [key, typeof v === 'string' ? v.trim() : v])
  )
  const hasValue = (x: unknown) => x != null && x !== ''
  if (hasValue(input.lat) !== hasValue(input.lng)) throw new BadRequestException('Укажите обе координаты')
  for (const key of ['lat', 'lng']) {
    const value = input[key]
    if (value == null || value === '') input[key] = 0
    else if (typeof value === 'boolean' || Math.abs(Number(value)) > (key === 'lat' ? 90 : 180))
      throw new BadRequestException('Проверьте координаты')
  }
  const dto = plainToInstance(CreateAdDto, { ...input, phone: importPhone(input.phone) })
  const errors = validateSync(dto, { whitelist: true, forbidNonWhitelisted: true })
  if (errors.length)
    throw new BadRequestException(
      errors.map(e => (e.property === 'phone' ? AD_PHONE_ERROR : 'Проверьте поле «' + fields.get(e.property) + '»'))
    )
  const missing = getMissingPublishFields({ ...dto, phone: dto.phone ?? '' })
  if (missing.length) throw new BadRequestException('Заполните поля: ' + missing.join(', '))
  if (dto.price != null && !Number.isSafeInteger(dto.price))
    throw new BadRequestException('Укажите цену в целых рублях')
  return dto
}
