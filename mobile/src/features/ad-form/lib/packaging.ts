import type { CategoryFeature } from '@/features/categories/types/category.types'

const loose = new Set(['Насыпью', 'Наливом', 'В траншее', 'В рукаве'])

export function isLooseSupply(value: unknown, aliases?: Record<string, string>) {
  const values = Array.isArray(value) ? value : [value]
  return values.length > 0 && values.every(item => typeof item === 'string' && loose.has(aliases?.[item] ?? item))
}

export function packageLabel(field: CategoryFeature, value: unknown, aliases?: Record<string, string>) {
  if (!field.perPack) return field
  const pack = Array.isArray(value) ? (value.length === 1 ? value[0] : null) : value
  const item = typeof pack === 'string' ? (aliases?.[pack] ?? pack) : null
  if (item !== 'Мешок' && item !== 'Биг-бэг') return field
  const suffix = item === 'Мешок' ? 'мешка' : 'биг-бэга'
  const measure = field.units?.includes('л') ? (field.units.includes('г') ? 'Масса или объём' : 'Объём') : 'Масса нетто'
  return { ...field, label: `${measure} одного ${suffix}` }
}

export function preparePackaging(values: Record<string, unknown>, fields: readonly CategoryFeature[]) {
  const pack = fields.find(f => f.aliases)
  if (!pack) return
  const value = values[pack.name]
  const normalize = (item: unknown) => (typeof item === 'string' ? (pack.aliases?.[item] ?? item) : item)
  if (value != null) values[pack.name] = Array.isArray(value) ? [...new Set(value.map(normalize))] : normalize(value)
  if (!isLooseSupply(value, pack.aliases)) return
  for (const field of fields) {
    if (!field.perPack) continue
    for (const suffix of ['', '__unit', '__sellerValue', '__sellerUnit']) delete values[field.name + suffix]
  }
}

export function selectedOptions(feature: CategoryFeature, raw: unknown) {
  const list = Array.isArray(raw) ? raw : [raw]
  const selected = list
    .filter((item): item is string => typeof item === 'string' && !!item)
    .map(item => feature.aliases?.[item] ?? item)
  return { selected, options: [...new Set([...(feature.options ?? []), ...selected])] }
}
