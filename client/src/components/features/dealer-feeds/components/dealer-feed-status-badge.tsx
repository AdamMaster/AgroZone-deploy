import { StatusBadge } from '@/components/ui/status-badge'

import { DealerFeedStatus } from '../types/dealer-feed.types'

const STATUS_LABELS: Record<DealerFeedStatus, string> = {
  PENDING_REVIEW: 'На проверке',
  APPROVED: 'Одобрен',
  REJECTED: 'Отклонён'
}

const STATUS_TONES = {
  PENDING_REVIEW: 'warning',
  APPROVED: 'success',
  REJECTED: 'error'
} as const satisfies Record<DealerFeedStatus, string>

export const DealerFeedStatusBadge = ({ status }: { status: DealerFeedStatus }) => {
  return <StatusBadge tone={STATUS_TONES[status]}>{STATUS_LABELS[status]}</StatusBadge>
}
