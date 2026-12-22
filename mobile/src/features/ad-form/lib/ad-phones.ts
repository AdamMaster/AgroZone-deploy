import type { UserProfile } from '@/features/auth/types/auth.types'

import { formatPhoneInput } from '@/shared/utils/phone'

export function adPhones(profile?: UserProfile | null) {
  const phones = profile?.phones.filter(item => item.isVerified) ?? []
  const primary = phones.find(item => item.isPrimary) ?? phones[0]
  return { phones, primary: primary?.phone }
}

export function formatAdPhone(phone: string) {
  return phone ? formatPhoneInput(phone.startsWith('+') ? phone : '+' + phone) : ''
}
