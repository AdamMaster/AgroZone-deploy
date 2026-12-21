import { Text, View } from 'react-native'

import { Checkbox } from '@/shared/components/checkbox'
import { FieldLabel } from '@/shared/components/field-label'

import { VAT_OPTIONS, type VatFilter, isVatSelected, toggleVatFilter } from '../lib/vat-filter'

interface VatFilterProps {
  value?: VatFilter
  onChange: (value: VatFilter | undefined) => void
}

export function VatFilterSection({ value, onChange }: VatFilterProps) {
  return (
    <View className='gap-3'>
      <FieldLabel>НДС</FieldLabel>
      {VAT_OPTIONS.map(option => (
        <Checkbox
          key={option.value}
          checked={isVatSelected(value, option.value)}
          onChange={() => onChange(toggleVatFilter(value, option.value))}
          accessibilityLabel={option.label}
          label={<Text className='text-sm text-gray-900'>{option.label}</Text>}
        />
      ))}
    </View>
  )
}
