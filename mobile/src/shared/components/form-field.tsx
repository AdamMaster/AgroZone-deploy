import type { ReactNode } from 'react'
import { Text, View } from 'react-native'

interface FormFieldProps {
  // Без подписи — поле с подсказкой внутри (placeholder), как в окнах
  // смены пароля и почты на сайте.
  label?: ReactNode
  // Пояснение мелким серым текстом между подписью и полем.
  description?: ReactNode
  error?: string
  children: ReactNode
}

// Поле формы настроек — как Field сайта: подпись, пояснение, само поле и
// ошибка под ним.
export function FormField({ label, description, error, children }: FormFieldProps) {
  return (
    <View className='gap-2'>
      {typeof label === 'string' ? (
        <Text className={`text-sm leading-none font-medium text-gray-900 ${description ? '' : 'mb-1'}`}>{label}</Text>
      ) : label ? (
        <View className={description ? undefined : 'mb-1'}>{label}</View>
      ) : null}
      {description && <Text className='mb-1 text-xs leading-normal text-gray-500'>{description}</Text>}
      {children}
      {error && <Text className='text-destructive text-sm'>{error}</Text>}
    </View>
  )
}
