'use client'

import { ConfirmDialog } from '@/components/ui/confirm-dialog'

interface AdRemoveConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  adTitle: string
  isLoading: boolean
  onConfirm: () => void
}

// Подтверждение удаления собственного объявления из личного кабинета
// (AdShortCard). Удаление необратимо: вместе с записью стираются и фото в
// хранилище, поэтому случайный клик в меню «Ещё» не должен удалять сразу.
// Диалог управляется снаружи (open/onOpenChange), потому что открывается из
// пункта выпадающего меню, а не из собственной кнопки-триггера.
export const AdRemoveConfirmDialog = ({
  open,
  onOpenChange,
  adTitle,
  isLoading,
  onConfirm
}: AdRemoveConfirmDialogProps) => {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title='Удалить объявление?'
      description={`«${adTitle}» будет удалено безвозвратно вместе с фотографиями. Действие нельзя отменить.`}
      confirmLabel='Удалить'
      pendingLabel='Удаляем…'
      isPending={isLoading}
      destructive
      onConfirm={onConfirm}
    />
  )
}
