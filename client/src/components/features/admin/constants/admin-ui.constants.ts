// Единый стиль кнопок во всей админке — светлая кнопка на тёмном фоне.
// Обычные варианты Button (components/ui/button.tsx) рассчитаны на светлую
// тему основного сайта, а здесь, на тёмных экранах /admin/*, нужен
// контраст в другую сторону. Раньше эта строка была скопирована по
// отдельности в moderation-queue.tsx, dealer-feeds-queue.tsx,
// reports-queue.tsx, create-user-form.tsx, users-search.tsx и
// user-admin-detail.tsx — один источник правды здесь.
export const ADMIN_BUTTON_CLASS = 'rounded-sm bg-mist-600/50 hover:bg-mist-600/70 px-3'

// Переключатель-"таблетка" (вкладки "Поиск/Новый аккаунт", фильтры журнала
// событий) — активная светлая, неактивные приглушённые. Одна функция вместо
// копий классов в каждом переключателе.
export const getAdminChipClassName = (isActive: boolean) =>
  `rounded-sm px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-secondary ' : 'bg-mist-600/50 hover:bg-mist-600/70'}`

export const fieldClassName =
  'rounded-md border-mist-700 bg-mist-900! placeholder:text-mist-500 hover:bg-mist-800/40 focus-visible:border-mist-600 focus-visible:bg-mist-800/40'

export const buttonBackClassName = 'bg-transparent! w-auto h-auto hover:bg-transparent!'
