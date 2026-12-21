import type { ReactNode } from 'react'
import { Pressable, Text, View } from 'react-native'

interface CheckboxProps {
  checked: boolean
  onChange: (checked: boolean) => void
  // Подпись может содержать ссылки — поэтому ReactNode, а не строка.
  label: ReactNode
  accessibilityLabel: string
  error?: string
  compact?: boolean
}

export function Checkbox({ checked, onChange, label, accessibilityLabel, error, compact = false }: CheckboxProps) {
  return (
    <View className='gap-1.5'>
      <Pressable
        accessibilityRole='checkbox'
        accessibilityState={{ checked }}
        accessibilityLabel={accessibilityLabel}
        onPress={() => onChange(!checked)}
        className={compact ? 'flex-row items-center gap-2' : 'flex-row items-start gap-3'}
        hitSlop={4}
      >
        <View
          className={`${compact ? 'size-4' : 'mt-0.5 size-5'} items-center justify-center rounded-md border ${
            checked ? 'border-primary bg-primary' : error ? 'border-destructive' : 'border-border'
          }`}
        >
          {checked && <Text className='text-xs font-bold text-white'>✓</Text>}
        </View>
        <View className={compact ? 'shrink-0' : 'flex-1'}>{label}</View>
      </Pressable>
      {error && <Text className='text-destructive text-sm'>{error}</Text>}
    </View>
  )
}
