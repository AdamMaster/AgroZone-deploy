'use client'

import { Building2, Flag, LayoutDashboard, Settings, ShieldCheck, Star, UserCheck, UserPlus, UserX } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { cn } from '@/lib/utils'

// По той же стилистике, что и SettingsNav (см.
// components/features/user/components/settings-nav.tsx) — отдельный
// компонент, а не переиспользование SettingsNav, потому что аудитория и
// набор разделов у админки совсем другие.
// exact — у "Обзора" href '/admin' является префиксом всех остальных
// разделов, поэтому он подсвечивается только на точном совпадении.
const items = [
  { label: 'Обзор', icon: LayoutDashboard, id: 'dashboard', href: '/admin', exact: true },
  { label: 'Модерация объявлений', icon: ShieldCheck, id: 'moderation', href: '/admin/moderation' },
  { label: 'Жалобы', icon: Flag, id: 'reports', href: '/admin/reports' },
  { label: 'Отзывы', icon: Star, id: 'seller-reviews', href: '/admin/seller-reviews' },
  { label: 'Жалобы на продавцов', icon: UserX, id: 'seller-reports', href: '/admin/seller-reports' },
  { label: 'Фиды дилеров', icon: Building2, id: 'dealers', href: '/admin/dealers' },
  { label: 'Пользователи', icon: UserPlus, id: 'users', href: '/admin/users' },
  { label: 'Регистрации', icon: UserCheck, id: 'registration-attempts', href: '/admin/registration-attempts' },
  { label: 'Настройки', icon: Settings, id: 'settings', href: '/admin/settings' }
]

export const AdminNav = () => {
  const pathname = usePathname()

  return (
    <nav className='scrollbar-none overflow-auto pb-4 sm:pb-0'>
      <ul className='flex min-w-160 flex-row flex-wrap gap-1 px-4 sm:min-w-0 sm:flex-col sm:px-2'>
        {items.map(item => {
          const isActive = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`)

          return (
            <li key={item.id}>
              <Link
                href={item.href}
                className={cn(
                  'flex items-center gap-2 rounded-sm bg-mist-600/50 px-3 py-1.5 text-mist-50 hover:bg-mist-600/30 sm:bg-transparent',
                  isActive && 'bg-mist-500/80 sm:bg-mist-600/30'
                )}
              >
                {item.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
