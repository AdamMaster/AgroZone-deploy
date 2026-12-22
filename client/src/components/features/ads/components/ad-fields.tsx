import { type UseFormReturn, useWatch } from 'react-hook-form'

import type { TypeCreateAdSchema } from '../schemes'
import type { ICategoryFeature } from '../types/ad.types'
import { isLooseSupply, packageLabel } from '../utils/packaging'
import { DynamicField } from './dynamic-field'

export function AdFeatureFields({
  form,
  features
}: {
  form: UseFormReturn<TypeCreateAdSchema>
  features: ICategoryFeature[]
}) {
  const pack = features.find(f => f.aliases)
  const packaging = useWatch({
    control: form.control,
    name: `categoryFeatures.${pack?.name ?? 'packaging_type'}` as const
  })
  const loose = isLooseSupply(packaging, pack?.aliases)
  const visible = features.filter(f => {
    if (f.perPack && loose) return false
    if (!f.additional && !f.legacy) return true
    if (f.perPack && (!pack || (Array.isArray(packaging) ? packaging.length > 0 : !!packaging))) return true
    const saved = form.getValues('categoryFeatures')?.[f.name]
    return saved != null && saved !== '' && (!Array.isArray(saved) || saved.length > 0)
  })
  const mainFields = visible.map(f => packageLabel(f, packaging, pack?.aliases))
  return (
    <>
      {mainFields.map(f => (
        <DynamicField key={f.name} feature={f} control={form.control} />
      ))}
    </>
  )
}

export function VatField({
  value: current,
  onChange
}: {
  value?: boolean | null
  onChange: (value: boolean | null) => void
}) {
  return (
    <fieldset>
      <legend className='mb-2 text-sm font-medium'>НДС</legend>
      <div className='flex gap-1'>
        {[true, false].map(value => {
          const selected = current === value
          return (
            <button
              key={String(value)}
              type='button'
              aria-pressed={selected}
              onClick={() => onChange(selected ? null : value)}
              className='border-border bg-background hover:bg-muted aria-pressed:border-secondary aria-pressed:bg-secondary min-h-11 rounded-full border px-4 py-2 text-sm aria-pressed:text-white'
            >
              {value ? 'С НДС' : 'Без НДС'}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
