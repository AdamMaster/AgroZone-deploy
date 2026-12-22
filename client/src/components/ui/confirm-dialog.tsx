'use client'

import type { ReactNode } from 'react'

import { Button } from './button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from './dialog'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: ReactNode
  confirmLabel: string
  pendingLabel?: string
  isPending?: boolean
  destructive?: boolean
  onConfirm: () => void
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  pendingLabel = 'Подождите…',
  isPending = false,
  destructive = false,
  onConfirm
}: Props) {
  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        if (!isPending) onOpenChange(next)
      }}
    >
      <DialogContent className='max-w-[min(calc(100%_-_2rem),25rem)]' showCloseButton={!isPending}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter className='bg-transparent'>
          <DialogClose render={<Button type='button' variant='outline' disabled={isPending} />}>Отмена</DialogClose>
          <Button
            type='button'
            variant={destructive ? 'destructive' : 'secondary'}
            disabled={isPending}
            onClick={onConfirm}
          >
            {isPending ? pendingLabel : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
