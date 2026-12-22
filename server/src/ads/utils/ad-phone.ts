import { BadRequestException } from '@nestjs/common'
import { normalizePhone } from '@/libs/common/utils/phone.util'
import type { PrismaService } from '@/prisma/prisma.service'
import { AD_PHONE_ERROR } from '../constants/ads.constants'

export type AccountPhone = { phone: string; isVerified: boolean }

export function verifiedPhones(db: PrismaService, userId: string) {
  return db.userPhone.findMany({
    where: { userId, isVerified: true },
    select: { phone: true, isPrimary: true }
  })
}

// Список привязан к одному запросу. Не кешируем подтверждение между проверкой и отправкой.
export function adPhoneResolver(db: PrismaService, userId: string, known?: AccountPhone[]) {
  let allowed: Promise<{ phone: string }[]> | undefined =
    known && Promise.resolve(known.filter(item => item.isVerified))
  return async (value: string, unchanged?: string) => {
    if (value === '') return ''
    const phone = normalizePhone(value)
    if (phone === unchanged) return phone
    const phones = await (allowed ??= verifiedPhones(db, userId))
    if (!phones.some(item => item.phone === phone)) throw new BadRequestException(AD_PHONE_ERROR)
    return phone
  }
}
