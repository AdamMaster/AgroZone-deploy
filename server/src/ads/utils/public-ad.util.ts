import { AdStatus, Prisma } from '@/generated/prisma/client'

export function publicAdWhere(now = new Date()) {
  return {
    status: AdStatus.PUBLISHED,
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }]
  } satisfies Prisma.AdWhereInput
}

export const publicAdSql = Prisma.sql`ads.status = ${AdStatus.PUBLISHED}::"AdStatus"
  AND (ads.expires_at IS NULL OR ads.expires_at > NOW())`
