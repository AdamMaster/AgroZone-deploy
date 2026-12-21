import { Label } from '@/components/ui'
import { Checkbox } from '@/components/ui/checkbox'

import { VAT_OPTIONS, type VatFilter, isVatSelected, toggleVatFilter } from '../utils/vat-filter'

interface VatFilterProps {
  value?: VatFilter
  onChange: (value: VatFilter | undefined) => void
}

export function VatFilterSection({ value, onChange }: VatFilterProps) {
  return (
    <fieldset className='flex flex-col gap-3'>
      <legend className='mb-3 text-sm font-medium'>НДС</legend>
      {VAT_OPTIONS.map(option => (
        <Label key={option.value} className='mb-0 cursor-pointer font-normal sm:mb-0'>
          <Checkbox
            checked={isVatSelected(value, option.value)}
            onCheckedChange={() => onChange(toggleVatFilter(value, option.value))}
          />
          {option.label}
        </Label>
      ))}
    </fieldset>
  )
}
