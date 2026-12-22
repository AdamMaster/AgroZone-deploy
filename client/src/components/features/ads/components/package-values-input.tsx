import { Plus, X } from 'lucide-react'

import { Button, Input } from '@/components/ui'

import { NUMERIC_FEATURE_INPUT_CLASS } from '../utils/numeric-field-styles'
import { isPackageValueInput, packageValueRows, parsePackageValues } from '../utils/package-values'

interface PackageValuesInputProps {
  value: unknown
  onChange: (value: string[]) => void
  label: string
}

export function PackageValuesInput({ value, onChange, label }: PackageValuesInputProps) {
  const rows = packageValueRows(value)

  return (
    <div className='flex w-fit max-w-full min-w-0 flex-col gap-2'>
      {rows.map((row, index) => (
        <div key={index} className='flex items-center gap-2'>
          <Input
            type='text'
            inputMode='decimal'
            className={NUMERIC_FEATURE_INPUT_CLASS}
            aria-label={label + ', вариант ' + (index + 1)}
            value={row}
            onChange={event => {
              const next = event.target.value
              if (isPackageValueInput(next)) onChange(rows.map((item, i) => (i === index ? next : item)))
            }}
          />
          {rows.length > 1 && (
            <Button
              type='button'
              variant='outline'
              size='icon-lg'
              className='shrink-0'
              aria-label={'Удалить вариант ' + (index + 1)}
              onClick={() => onChange(rows.filter((_, i) => i !== index))}
            >
              <X />
            </Button>
          )}
        </div>
      ))}
      {!!parsePackageValues(rows)?.length && rows.every(row => row.trim()) && (
        <Button type='button' variant='outline' className='self-start' onClick={() => onChange([...rows, ''])}>
          <Plus /> Добавить вариант
        </Button>
      )}
    </div>
  )
}
