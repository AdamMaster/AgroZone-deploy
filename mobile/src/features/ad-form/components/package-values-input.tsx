import { Pressable, View } from 'react-native'

import { Button } from '@/shared/components/button'
import { Input } from '@/shared/components/input'
import { useThemeColor } from '@/shared/hooks/use-theme-color'
import { Plus, X } from '@/shared/icons/lucide'

import { isPackageValueInput, packageValueRows, parsePackageValues } from '../lib/package-values'

interface PackageValuesInputProps {
  value: unknown
  onChange: (value: string[]) => void
  label: string
}

export function PackageValuesInput({ value, onChange, label }: PackageValuesInputProps) {
  const iconColor = useThemeColor('--color-foreground')
  const rows = packageValueRows(value)

  return (
    <View className='w-full min-w-0 gap-2'>
      {rows.map((row, index) => (
        <View key={index} className='flex-row items-center gap-2'>
          <Input
            isFluid
            keyboardType='decimal-pad'
            accessibilityLabel={label + ', вариант ' + (index + 1)}
            value={row}
            onChangeText={text => {
              if (isPackageValueInput(text)) onChange(rows.map((item, i) => (i === index ? text : item)))
            }}
          />
          {rows.length > 1 && (
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={'Удалить вариант ' + (index + 1)}
              onPress={() => onChange(rows.filter((_, i) => i !== index))}
              className='border-border size-10 items-center justify-center rounded-lg border bg-background'
            >
              <X size={18} color={iconColor} />
            </Pressable>
          )}
        </View>
      ))}
      {!!parsePackageValues(rows)?.length && rows.every(row => row.trim()) && (
        <View className='self-start'>
          <Button
            size='sm'
            variant='outline'
            title='Добавить вариант'
            icon={<Plus size={16} color={iconColor} />}
            onPress={() => onChange([...rows, ''])}
          />
        </View>
      )}
    </View>
  )
}
