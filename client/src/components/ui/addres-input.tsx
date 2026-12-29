'use client'

import dynamic from 'next/dynamic'
import React from 'react'
import type { DaDataAddress, DaDataSuggestion } from 'react-dadata'

import { cn } from '@/lib/utils'

import { FieldError } from './field'
import { Label } from './label'

import 'react-dadata/dist/react-dadata.css'

// AddressInput используется только в формах (подача объявления и т.п.) —
// react-dadata незачем грузить на страницах, где формы с адресом нет.
const AddressSuggestions = dynamic(() => import('react-dadata').then(mod => mod.AddressSuggestions), {
  ssr: false
})

interface AddressValue {
  address: string
  lat: number
  lng: number
  // Из того же DaData-ответа, что и адрес/координаты — регион для
  // фильтра каталога по местоположению (см. AdsService.getAvailableRegions
  // и AdsService.findAll на бэкенде). regionIsoCode — ISO 3166-2:RU код,
  // стабильный ключ для фильтрации; region — человекочитаемое название для
  // отображения.
  region?: string
  regionIsoCode?: string
  // Более узкий уровень, чем регион — конкретный город ИЛИ (если это не
  // город, а посёлок/село) населённый пункт. locality — для отображения,
  // localityFiasId — стабильный ФИАС-идентификатор для точного фильтра.
  locality?: string
  localityFiasId?: string
}

interface AddressInputProps {
  ref?: React.Ref<{ focus: () => void }>
  value: string
  error?: string
  label?: string
  placeholder?: string
  className?: string
  onChange: (data: AddressValue) => void
}

export const AddressInput: React.FC<AddressInputProps> = ({
  ref,
  value,
  error,
  label = 'Местоположение',
  placeholder = 'Начните вводить адрес (например: г. Чехов, ул. Ленина...)',
  onChange
}) => {
  const token = process.env.NEXT_PUBLIC_DADATA_KEY || ''
  const container = React.useRef<HTMLDivElement>(null)

  // DaData управляет ссылкой на input самостоятельно. Форму фокусируем через обёртку.
  React.useImperativeHandle(
    ref,
    () => ({
      focus() {
        const field = container.current
        if (!field) return
        field.querySelector('input')?.focus({ preventScroll: true })
        field.scrollIntoView({ block: 'center' })
      }
    }),
    []
  )

  const handleAddressChange = (suggestion: DaDataSuggestion<DaDataAddress> | undefined) => {
    if (!suggestion) {
      onChange({
        address: '',
        lat: 0,
        lng: 0,
        region: undefined,
        regionIsoCode: undefined,
        locality: undefined,
        localityFiasId: undefined
      })
      return
    }

    const lat = suggestion.data.geo_lat ? parseFloat(suggestion.data.geo_lat) : 0
    const lng = suggestion.data.geo_lon ? parseFloat(suggestion.data.geo_lon) : 0

    // city и settlement — взаимоисключающие уровни адресной иерархии
    // DaData (город ИЛИ, если это не город, посёлок/село), приоритет
    // отдаём city.
    const locality = suggestion.data.city_with_type ?? suggestion.data.settlement_with_type ?? undefined
    const localityFiasId = suggestion.data.city_fias_id ?? suggestion.data.settlement_fias_id ?? undefined

    onChange({
      address: suggestion.value,
      lat,
      lng,
      region: suggestion.data.region_with_type ?? undefined,
      regionIsoCode: suggestion.data.region_iso_code ?? undefined,
      locality,
      localityFiasId
    })
  }

  const currentValue = value ? ({ value } as DaDataSuggestion<DaDataAddress>) : undefined

  return (
    <div
      ref={container}
      className={cn('group/field-content relative flex flex-1 flex-col leading-snug', error && 'pb-5')}
    >
      {label && <Label>{label}</Label>}
      <div>
        <AddressSuggestions
          token={token}
          selectOnBlur={false}
          value={currentValue}
          inputProps={{
            onChange: event => {
              if (value && !event.currentTarget.value.trim()) handleAddressChange(undefined)
            },
            'aria-invalid': !!error,
            className:
              'file:text-foreground disabled:bg-input/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:bg-gray-50 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40  sm:h-12 h-11 w-full min-w-0 rounded-lg border bg-gray-50 px-4 py-1 text-base transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-gray-500 hover:bg-gray-100 focus-visible:border-[#5da500] focus-visible:aria-invalid:border-destructive focus-visible:bg-white focus-visible:outline-none disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50',
            placeholder
          }}
          onChange={handleAddressChange}
        />
      </div>
      {error && <FieldError>{error}</FieldError>}
    </div>
  )
}
