import { type ReactNode } from 'react'

import { cn } from '@/lib/utils'

const colors = {
  success: 'bg-lime-200 text-lime-950',
  warning: 'bg-amber-200 text-amber-950',
  error: 'bg-red-200 text-red-950',
  neutral: 'bg-gray-100 text-gray-700'
}

interface StatusBadgeProps {
  tone: keyof typeof colors
  children: ReactNode
  className?: string
}

export function StatusBadge({ tone, children, className }: StatusBadgeProps) {
  return (
    <span className={cn('inline-flex w-fit items-center rounded-2xl px-2 py-0.5 text-xs', colors[tone], className)}>
      {children}
    </span>
  )
}
