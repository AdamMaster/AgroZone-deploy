import { useRef } from 'react'

// Генерируем при первой отправке в браузере и сохраняем для повторов этой формы.
export function useAdCreationId() {
  const id = useRef<string | undefined>(undefined)
  return () => (id.current ??= crypto.randomUUID())
}
