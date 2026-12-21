'use client'

import { useState } from 'react'

import { Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui'

import { PRICE_UNITS } from '@/shared/constants/units'
import { USER_TYPE_LABELS, USER_TYPE_OPTIONS } from '@/shared/constants/user-types'

import { UserType } from '../../auth/types'
import { useCategoryFeatures } from '../../categories/hooks/use-category-features'
import { useCurrentCategory } from '../../categories/hooks/use-current-category'
import { ICategory } from '../../categories/types'
import { useCatalogFilters } from '../hooks/use-catalog-filters'
import { readFeatureFilterValue } from '../utils/feature-filter-keys'
import { getEffectivePriceUnits, getEffectivePriceUnitsForAll } from '../utils/price-units'
import { FilterFeatureField } from './filter-feature-field'
import { LocationFilterSection } from './location-filter-section'
import { SubcategoryList } from './subcategory-list'
import { VatFilterSection } from './vat-filter-section'

interface FilterProps {
  categories: ICategory[]
  // Прокидывается сверху, а не берётся тут же через useCatalogFilters() —
  // Filter переиспользуется и в десктопном сайдбаре (там фильтры
  // применяются сразу), и в мобильном полноэкранном окне (там — только по
  // кнопке "Показать", см. FilterModal), и решает это вызывающая сторона.
  filters: ReturnType<typeof useCatalogFilters>
}

export const Filter = ({ categories, filters }: FilterProps) => {
  const category = useCurrentCategory(categories)

  // Атрибуты категории теперь не приходят в дереве (см. комментарий у
  // ICategory в categories.types.ts) — грузим их отдельно, только когда
  // реально выбрана листовая категория (для нелистовой и для случая без
  // выбранной категории вовсе фильтры по атрибутам не показываются, так
  // что запрос в остальных случаях просто не срабатывает: enabled: false).
  // Хук вызывается безусловно, ДО раннего return ниже — иначе нарушается
  // правило "хуки не могут вызываться условно".
  const isLeafCategory = !!category && (!category.children || category.children.length === 0)
  const { features: categoryFeatures } = useCategoryFeatures(isLeafCategory ? category!.id : undefined)

  if (!category) {
    return (
      <div>
        {filters.hasActiveFilters && (
          <button
            type='button'
            onClick={filters.reset}
            className='text-secondary mb-6 hidden self-start text-sm hover:underline sm:block'
          >
            Сбросить всё
          </button>
        )}
        <aside className='grid grid-cols-1 gap-6'>
          <SubcategoryList categories={categories} onSelect={filters.selectCategory} />

          <PriceRangeFilter filters={filters} priceUnits={getEffectivePriceUnitsForAll(categories)} />
          <VatFilterSection value={filters.vat} onChange={vat => filters.update({ vat })} />

          <LocationFilterSection
            value={{
              regionIsoCode: filters.regionIsoCode,
              localityFiasId: filters.localityFiasId,
              lat: filters.lat,
              lng: filters.lng,
              radiusKm: filters.radiusKm,
              originLabel: filters.originLabel
            }}
            onChange={patch => filters.update(patch)}
          />
        </aside>
      </div>
    )
  }

  const filterableFeatures = isLeafCategory ? categoryFeatures.filter(f => f.filterable && f.type !== 'TEXT') : []

  return (
    <div>
      {filters.hasActiveFilters && (
        <button
          type='button'
          onClick={filters.reset}
          className='text-secondary mb-6 hidden self-start text-sm hover:underline sm:block'
        >
          Сбросить всё
        </button>
      )}
      <aside className='grid grid-cols-1 gap-6'>
        <PriceRangeFilter filters={filters} priceUnits={getEffectivePriceUnits(category)} />
        <VatFilterSection value={filters.vat} onChange={vat => filters.update({ vat })} />

        {!isLeafCategory && <SubcategoryList categories={category.children ?? []} onSelect={filters.selectCategory} />}

        <LocationFilterSection
          value={{
            regionIsoCode: filters.regionIsoCode,
            localityFiasId: filters.localityFiasId,
            lat: filters.lat,
            lng: filters.lng,
            radiusKm: filters.radiusKm,
            originLabel: filters.originLabel
          }}
          onChange={patch => filters.update(patch)}
        />

        <SellerTypeFilter value={filters.sellerType} onChange={sellerType => filters.update({ sellerType })} />

        {filterableFeatures.map(feature => (
          <FilterFeatureField
            key={feature.id}
            feature={feature}
            value={readFeatureFilterValue(filters.features, feature)}
            onChange={value => filters.setFeatureValue(feature.name, value, feature.legacyKeys)}
          />
        ))}
      </aside>
    </div>
  )
}

interface PriceRangeFilterProps {
  filters: ReturnType<typeof useCatalogFilters>
  priceUnits: string[]
}

const PriceRangeFilter = ({ filters, priceUnits }: PriceRangeFilterProps) => {
  const [unit, setUnit] = useState(filters.unit ?? priceUnits[0] ?? 'ITEM')
  const [min, setMin] = useState(filters.minPrice ?? '')
  const [max, setMax] = useState(filters.maxPrice ?? '')

  // Синхронизация с внешним изменением URL (сброс фильтров кнопкой/чипом,
  // "Назад"/"Вперёд" браузера, смена категории меняет набор доступных
  // priceUnits) — сравнение прямо в теле рендера, а не в useEffect: тот же
  // паттерн "adjusting state when a prop changes", что и в use-search.ts
  // (см. U4 в ROADMAP.md). Правило react-hooks/set-state-in-effect в
  // проекте включено и не пропускает setState внутри эффекта.
  //
  // priceUnits — новый массив на каждый рендер родителя (getEffectivePriceUnits
  // не мемоизирован), поэтому сравниваем не саму ссылку, а склеенное
  // содержимое — иначе сравнение проходило бы "не равно" на каждый чих
  // родителя и без всякой пользы каждый раз откатывало бы локальный выбор
  // unit к значению из URL, даже если реально ни filters.unit, ни набор
  // единиц не менялись.
  const priceUnitsKey = priceUnits.join(',')
  const unitDepsKey = `${filters.unit ?? ''}|${priceUnitsKey}`
  const [prevUnitDepsKey, setPrevUnitDepsKey] = useState(unitDepsKey)
  if (unitDepsKey !== prevUnitDepsKey) {
    setPrevUnitDepsKey(unitDepsKey)
    setUnit(filters.unit ?? priceUnits[0] ?? 'ITEM')
  }

  const [prevMinPrice, setPrevMinPrice] = useState(filters.minPrice)
  if (filters.minPrice !== prevMinPrice) {
    setPrevMinPrice(filters.minPrice)
    setMin(filters.minPrice ?? '')
  }

  const [prevMaxPrice, setPrevMaxPrice] = useState(filters.maxPrice)
  if (filters.maxPrice !== prevMaxPrice) {
    setPrevMaxPrice(filters.maxPrice)
    setMax(filters.maxPrice ?? '')
  }

  const commit = (nextUnit: string, nextMin: string, nextMax: string) => {
    if (!nextMin.trim() && !nextMax.trim()) {
      filters.update({ unit: undefined, minPrice: undefined, maxPrice: undefined })
      return
    }

    const parsedMin = nextMin.trim() === '' ? undefined : Number(nextMin)
    const parsedMax = nextMax.trim() === '' ? undefined : Number(nextMax)

    if (
      (parsedMin !== undefined && !Number.isFinite(parsedMin)) ||
      (parsedMax !== undefined && !Number.isFinite(parsedMax))
    ) {
      return
    }

    filters.update({
      unit: nextUnit,
      minPrice: parsedMin !== undefined ? String(parsedMin) : undefined,
      maxPrice: parsedMax !== undefined ? String(parsedMax) : undefined
    })
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') e.currentTarget.blur()
  }

  return (
    <div className='flex flex-col gap-2'>
      <Label>Цена</Label>
      <div className='flex gap-2'>
        <Input
          type='number'
          placeholder='От'
          value={min}
          onChange={e => setMin(e.target.value)}
          onBlur={() => commit(unit, min, max)}
          onKeyDown={onKeyDown}
          className='h-11'
        />
        <Input
          type='number'
          placeholder='До'
          value={max}
          onChange={e => setMax(e.target.value)}
          onBlur={() => commit(unit, min, max)}
          onKeyDown={onKeyDown}
          className='h-11'
        />
      </div>

      {priceUnits.length > 1 && (
        <Select
          value={unit}
          onValueChange={(val: string | null) => {
            const nextUnit = val ?? priceUnits[0] ?? 'ITEM'
            setUnit(nextUnit)
            commit(nextUnit, min, max)
          }}
        >
          <SelectTrigger className='h-11! px-4'>
            <SelectValue placeholder='Единица цены'>
              {(value: string | null) => (value ? (PRICE_UNITS[value] ?? value) : 'Единица цены')}
            </SelectValue>
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false} align='start'>
            {priceUnits.map(u => (
              <SelectItem key={u} value={u} className='rounded-none px-4'>
                {PRICE_UNITS[u] ?? u}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  )
}

interface SellerTypeFilterProps {
  value?: string
  onChange: (value: string | undefined) => void
}

const SellerTypeFilter = ({ value, onChange }: SellerTypeFilterProps) => {
  return (
    <div className='flex flex-col gap-2'>
      <Label>Тип продавца</Label>
      <Select value={value ?? ''} onValueChange={(val: string | null) => onChange(val || undefined)}>
        <SelectTrigger className='h-11! px-4'>
          <SelectValue placeholder='Все продавцы'>
            {(v: string | null) => (v ? (USER_TYPE_LABELS[v as UserType] ?? v) : 'Все продавцы')}
          </SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} align='start'>
          <SelectItem value='' className='rounded-none px-4'>
            Все продавцы
          </SelectItem>
          {USER_TYPE_OPTIONS.map(option => (
            <SelectItem key={option.value} value={option.value} className='rounded-none px-4'>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
