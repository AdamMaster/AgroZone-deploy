import { StatusBadge } from '@/components/ui/status-badge'

import { AD_STATUS_LABELS } from '@/shared/constants/ad-statuses'

import { cn } from '@/lib/utils'

const tones = {
  DRAFT: 'neutral',
  PENDING: 'warning',
  PUBLISHED: 'success',
  REJECTED: 'error',
  ARCHIVED: 'neutral',
  EXPIRED: 'warning',
  SUSPENDED: 'error'
} as const

export function AdStatusBadge({ status, className }: { status?: string | null; className?: string }) {
  const tone = status && Object.hasOwn(tones, status) ? tones[status as keyof typeof tones] : 'neutral'
  const label = status ? (AD_STATUS_LABELS[status] ?? 'Неизвестный статус') : 'Объявление удалено'
  return (
    <StatusBadge tone={tone} className={cn(status === 'SUSPENDED' && 'bg-red-100 text-red-600', className)}>
      {label}
    </StatusBadge>
  )
}
