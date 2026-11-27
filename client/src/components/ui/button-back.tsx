'use client'

import { ArrowLeft } from 'lucide-react'
import { usePathname } from 'next/navigation'

import { cn } from '@/lib/utils'

interface ButtonBack {
  className?: string
  onClick: () => void
  // Одно и то же действие "назад" во всех 8 местах использования — дефолт
  // покрывает их все, проп оставлен на случай, если где-то понадобится
  // более специфичная подпись (например "Закрыть предпросмотр").
  ariaLabel?: string
}

export const ButtonBack = ({ className, onClick, ariaLabel = 'Назад' }: ButtonBack) => {
  const pathname = usePathname()
  const isAdminPage = pathname.startsWith('/admin')

  return (
    <button
      type='button'
      aria-label={ariaLabel}
      className={cn(
        'flex size-13 items-center justify-center bg-white sm:rounded-full sm:shadow-[0_2px_15px_rgba(0,0,0,0.08)] dark:bg-neutral-800',
        isAdminPage && 'bg-mist-700! hover:bg-mist-600!',
        className
      )}
      onClick={onClick}
    >
      <ArrowLeft className='font-bold' size={20} />
    </button>
  )
}
