import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'

import {
  AddressInput,
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  Heading,
  Label,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'

import { priceUnitLabel } from '@/shared/constants/units'

import { AdFeatureFields, VatField } from '../ads/components/ad-fields'
import { AdPhoneField } from '../ads/components/ad-phone-field'
import type { TypeCreateAdSchema } from '../ads/schemes'
import { validateFeatureBounds } from '../ads/utils/feature-bounds'
import { normalizeFeatureUnits, restoreSellerUnits } from '../ads/utils/normalize-feature-units'
import { CategoryCombobox } from '../categories/components/category-combobox'
import { useCategoryFeatures } from '../categories/hooks/use-category-features'
import type { ICategory } from '../categories/types'
import type { Product, Row } from './imports'
import { categoryOptions } from './spreadsheet'

interface Props {
  rows: Row[]
  categories: ICategory[]
  apply: (patch: Product) => void
  close: () => void
}

export function ProductDetails({ rows, categories, apply, close }: Props) {
  const single = rows.length === 1
  const first = rows[0].payload
  const sameCategory = rows.every(r => r.payload.categoryId === first.categoryId)
  const [patch, setPatch] = useState<Product>({})
  const [confirmCategory, setConfirmCategory] = useState(false)
  const shared = <K extends keyof Product>(key: K) =>
    rows.every(row => row.payload[key] === first[key]) ? first[key] : undefined
  const current = {
    ...(single
      ? first
      : {
          address: shared('address'),
          phone: shared('phone'),
          priceFrom: shared('priceFrom'),
          unit: shared('unit'),
          vatIncluded: shared('vatIncluded')
        }),
    ...patch
  }
  const categoryId = patch.categoryId ?? (sameCategory ? first.categoryId : undefined)
  const options = useMemo(() => categoryOptions(categories), [categories])
  const selected = options.find(c => c.id === categoryId)
  const units = selected?.priceUnits ?? []
  const { features, isLoadingFeatures, isFeaturesError } = useCategoryFeatures(single ? categoryId : undefined)
  const form = useForm<TypeCreateAdSchema>({
    defaultValues: { categoryFeatures: single ? restoreSellerUnits(first.features ?? {}) : {} }
  })
  const set = (value: Product) => setPatch(prev => ({ ...prev, ...value }))
  const changingCategory =
    !!patch.categoryId &&
    rows.some(
      r =>
        r.payload.categoryId &&
        r.payload.categoryId !== patch.categoryId &&
        Object.keys(r.payload.features ?? {}).length
    )
  function submit() {
    if (changingCategory) {
      setConfirmCategory(true)
      return
    }
    applyChanges()
  }
  function applyChanges() {
    setConfirmCategory(false)
    if (!single) return apply(patch)
    const values = form.getValues('categoryFeatures')
    form.clearErrors('categoryFeatures')
    if (!validateFeatureBounds(values, features, form.setError)) return
    apply({
      ...patch,
      features: normalizeFeatureUnits(values, features, categoryId === first.categoryId ? first.features : undefined)
    })
  }
  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open) close()
      }}
    >
      <DialogContent className='max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] sm:max-w-xl md:max-w-2xl'>
        <Heading level={3} className='mb-2 pr-7'>
          {single ? 'Объявление №' + rows[0].position : 'Общие данные для строк: ' + rows.length}
        </Heading>
        <ScrollArea className='min-h-0 min-w-0 pr-3'>
          <div className='grid min-w-0 gap-6 [&_[data-slot=label]]:mb-2'>
            {!single && <p className='text-gray-600'>К выбранным строкам применятся только изменённые поля.</p>}
            <div className='min-w-0'>
              <CategoryCombobox
                options={options}
                value={selected}
                onChange={category => {
                  if (category.id === categoryId) return
                  setPatch(previous => {
                    const next = { ...previous, categoryId: category.id }
                    delete next.unit
                    if (rows.every(row => !row.payload.unit)) next.unit = category.priceUnits[0] ?? 'ITEM'
                    return next
                  })
                  form.reset({
                    categoryFeatures:
                      single && category.id === first.categoryId ? restoreSellerUnits(first.features ?? {}) : {}
                  })
                }}
              />
            </div>
            <AddressInput value={current.address ?? ''} onChange={set} placeholder='Выберите адрес из подсказок' />
            <AdPhoneField
              value={current.phone}
              mixed={!single && current.phone === undefined && rows.some(row => !!row.payload.phone)}
              onChange={phone => set({ phone })}
            />
            <div className='flex flex-wrap items-end gap-4'>
              {!!units.length && (
                <div>
                  <Label>Единица цены</Label>
                  <Select
                    value={current.unit ?? null}
                    onValueChange={(unit: string | null) => {
                      if (unit) set({ unit })
                    }}
                  >
                    <SelectTrigger className='h-11! px-4 py-1 sm:h-12!'>
                      <SelectValue placeholder='Выберите'>
                        {(v: string | null) => (v ? priceUnitLabel(v, units) : 'Выберите')}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {units.map(unit => (
                        <SelectItem key={unit} value={unit} className='rounded-none px-4'>
                          {priceUnitLabel(unit, units)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <label className='flex min-h-11 items-center gap-2'>
                <Checkbox checked={!!current.priceFrom} onCheckedChange={priceFrom => set({ priceFrom })} />
                Цена от
              </label>
            </div>
            <VatField value={current.vatIncluded} onChange={vatIncluded => set({ vatIncluded })} />
            {single && (
              <div className='grid gap-6 [&>[data-slot=field]]:mb-0'>
                {isLoadingFeatures ? (
                  'Загружаем характеристики…'
                ) : isFeaturesError ? (
                  'Не удалось загрузить характеристики. Откройте строку повторно.'
                ) : (
                  <AdFeatureFields features={features} form={form} />
                )}
              </div>
            )}
          </div>
        </ScrollArea>
        <div className='bg-background flex gap-2'>
          <Button variant='secondary' onClick={submit} disabled={single && (isLoadingFeatures || isFeaturesError)}>
            Применить
          </Button>
          <Button variant='outline' onClick={close}>
            Отмена
          </Button>
        </div>
        <ConfirmDialog
          open={confirmCategory}
          onOpenChange={setConfirmCategory}
          title='Изменить категорию?'
          description='Характеристики товаров из других категорий будут сброшены.'
          confirmLabel='Продолжить'
          onConfirm={applyChanges}
        />
      </DialogContent>
    </Dialog>
  )
}
