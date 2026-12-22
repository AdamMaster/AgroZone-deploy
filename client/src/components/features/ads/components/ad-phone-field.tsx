import { useState } from 'react'

import { Dialog, DialogContent, DialogTitle, FieldButton, Input, InputGroup, Label } from '@/components/ui'

import { useProfile } from '@/shared/hooks'
import { formatAccountPhone } from '@/shared/utils/format-phone-numbers'

import { FormAddPhone } from './form-add-phone'

export function useAdPhones() {
  const { user, isLoading } = useProfile()
  const phones = user?.phones.filter(item => item.isVerified) ?? []
  const primary = phones.find(item => item.isPrimary) ?? phones[0]
  return { phones, isLoading, defaultPhone: formatAccountPhone(primary?.phone) }
}

interface Props {
  value?: string
  mixed?: boolean
  onChange: (value: string) => void
}

export function AdPhoneField({ value, mixed, onChange }: Props) {
  const { phones, isLoading } = useAdPhones()
  const [open, setOpen] = useState(false)
  return (
    <InputGroup>
      <Label>Номер телефона</Label>
      <div className='relative w-full'>
        <Input
          className='h-11 sm:h-12'
          type='tel'
          readOnly
          value={value ?? ''}
          placeholder={mixed ? 'Разные номера' : 'Без номера'}
        />
        <FieldButton disabled={isLoading} onClick={() => setOpen(true)}>
          {phones.length || value ? 'Другой номер' : 'Добавить номер'}
        </FieldButton>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className='max-h-[90dvh] overflow-y-auto sm:max-w-105'
          onSubmit={event => event.stopPropagation()}
        >
          <DialogTitle className='sr-only'>Номер телефона для объявления</DialogTitle>
          {open && (
            <FormAddPhone
              phones={phones}
              currentPhone={value}
              close={() => setOpen(false)}
              onSuccessComplete={phone => onChange(formatAccountPhone(phone))}
            />
          )}
        </DialogContent>
      </Dialog>
    </InputGroup>
  )
}
