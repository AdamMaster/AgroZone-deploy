import type { CategoryFeature } from '@/generated/prisma/client'
import { getUnitPolicy } from './measurement-units'
import { legacyKeysFor } from './feature-keys'
import { categoryProfiles, newFields, type CatalogProfile } from './catalog-profiles'

const gramsForMinimumOrder = new Set([
  'cat_food_additives',
  'cat_food_cultures',
  'cat_food_flavors',
  'cat_food_enzymes',
  'cat_food_proteins',
  'cat_09vzt23', // Икра рыбы
  'cat_14gaaqi', // Пряности, специи, приправы
  'cat_02ejdeq', // Чай, кофе, какао-напитки
  'cat_1kzzueq', // Какао-порошок, какао-бобы, кэроб
  'cat_07ii45g', // Экстракты растительные пищевые
  'cat_0lx6sh6', // Микрозелень
  'cat_0jp7o5w', // Перга, пыльца
  'cat_0ebj1vf', // Прополис
  'cat_10zckab', // Маточное молочко, трутневый гомогенат
  'cat_1yj1jmo' // Сушёные цветы
])

const aliases = new Map<string, string>([
  ['Мешки', 'Мешок'],
  ['Мешки (бумажные/ПП)', 'Мешок'],
  ['Мешки (бумажные/ПП/джут)', 'Мешок'],
  ['Мешки (ПП/тканевые)', 'Мешок'],
  ['Мешки (ПП/джут)', 'Мешок'],
  ['Мешки (ПП)', 'Мешок'],
  ['Биг-бэги', 'Биг-бэг'],
  ['Биг-бег', 'Биг-бэг'],
  ['Биг-беги', 'Биг-бэг'],
  ['Бигбэг', 'Биг-бэг'],
  ['Навалом', 'Насыпью'],
  ['Навалом/насыпью', 'Насыпью'],
  ['Навалом/в кузове', 'Насыпью'],
  ['Пакеты', 'Пакет'],
  ['Пакеты/фасовка', 'Пакет'],
  ['Пакет/фасовка', 'Пакет'],
  ['Контейнер/ведро', 'Ведро/контейнер'],
  ['Фляга/Барабан', 'Фляга/барабан'],
  ['В тушах/Полутушах/Четвертинах', 'В тушах/полутушах/четвертинах'],
  ['Ящики', 'Ящик'],
  ['Ящики (дерево/пластик)', 'Ящик'],
  ['Сетки', 'Сетка'],
  ['Коробка/гофрокороб', 'Коробка'],
  ['Коробки/гофрокороба', 'Коробка'],
  ['Рулоны', 'Рулон'],
  ['Тюки', 'Тюк'],
  ['Прессованные тюки', 'Тюк'],
  ['Автоцистерна (налив)', 'Наливом'],
  ['Цистерна (налив)', 'Наливом'],
  ['Бутылка/Флакон', 'Бутылка/флакон']
])

const combined = new Map<string, string[]>([
  ['Пакеты/плёнка', ['Пакет', 'Плёнка']],
  ['Плёнка/пакет', ['Плёнка', 'Пакет']],
  ['Ящик/коробка', ['Ящик', 'Коробка']],
  ['Мешок/пакет', ['Мешок', 'Пакет']],
  ['Мешки/пакеты', ['Мешок', 'Пакет']],
  ['Пакет/мешок', ['Пакет', 'Мешок']],
  ['Пакеты/коробки', ['Пакет', 'Коробка']],
  ['Пакет/коробка', ['Пакет', 'Коробка']],
  ['Коробка/ящик', ['Коробка', 'Ящик']],
  ['Прессованные тюки/рулоны', ['Тюк', 'Рулон']]
])

export const isPackaging = (key: string) => ['packaging_type', 'packaging_options', 'packaging_form'].includes(key)
export const canonicalPackage = (value: string) => aliases.get(value) ?? value

function packageOptions(options: string[], profile: CatalogProfile) {
  const values = options.flatMap(value => combined.get(value) ?? [canonicalPackage(value)])
  switch (profile.packaging) {
    case 'loose':
      values.push('Мешок', 'Биг-бэг', 'Насыпью', 'Пакет')
      break
    case 'fresh':
      values.push('Ящик', 'Коробка', 'Сетка', 'Пакет')
      break
    case 'eggs':
      return ['Лоток', 'Коробка', 'Кассета']
    case 'hay':
      return ['Тюк', 'Рулон', 'Насыпью', 'В рукаве', 'В траншее']
  }
  return [...new Set(values)]
}

export function filterOptions(key: string, requested: unknown[], options: string[]) {
  const selected = requested.filter((v): v is string => typeof v === 'string')
  if (!isPackaging(key)) return selected.filter(v => options.includes(v))
  const result = new Set<string>()
  for (const value of selected) {
    const canonical = canonicalPackage(value)
    if (combined.has(value)) result.add(value)
    if (!options.includes(canonical)) continue
    result.add(canonical)
    for (const [old, current] of aliases) if (canonical === current) result.add(old)
    // Объединённые старые варианты нельзя однозначно отнести к одному виду тары.
    for (const [old, parts] of combined) if (parts.every(part => selected.includes(part))) result.add(old)
  }
  return [...result]
}

function createField(categoryId: string, name: string): CategoryFeature | undefined {
  const field = newFields[name]
  if (!field) return
  const unit = field.units?.[0]
  return {
    id: categoryId + ':' + name,
    categoryId,
    name,
    label: field.label,
    description: null,
    type: field.options ? 'SELECT' : unit ? 'NUMBER' : 'TEXT',
    required: false,
    filterable: true,
    placeholder: null,
    unit: unit ?? null,
    units: field.units ?? [],
    options: field.options ?? null,
    sortOrder: 0,
    min: unit ? 0 : null,
    max: unit === '%' ? 100 : null,
    createdAt: new Date(0),
    updatedAt: new Date(0)
  }
}

const standardLabels = new Map([
  ['waste_type', 'Вид отходов'],
  ['thermal_state', 'Термическое состояние'],
  ['min_batch', 'Заказ от']
])

function packageMeasure(units: string[]) {
  if (units.includes('шт.')) return units.length === 1 ? 'Количество в упаковке' : 'Содержимое одной упаковки'
  if (!units.includes('л')) return 'Масса нетто одной упаковки'
  return units.includes('г') || units.includes('кг') ? 'Масса или объём одной упаковки' : 'Объём одной упаковки'
}

const perPackKeys = new Set([
  'package_size',
  'package_volume',
  'package_weight',
  'quantity_per_pack',
  'eggs_pack',
  'net_weight'
])

export function catalogFeatures(categoryId: string, original: CategoryFeature[]) {
  const profile = categoryProfiles.get(categoryId)
  if (!profile) return original.map(field => ({ ...field, ...getUnitPolicy(field.units), required: false }))
  const byKey = new Map(original.map(field => [field.name, field]))
  const main = new Set(profile.main.split(' '))
  const supply = profile.supply
  if (supply) {
    main.delete(supply.key)
    main.delete('minimum_order')
    main.add(supply.key)
    main.add('minimum_order')
  }
  const extra = new Set(profile.more.split(' ').filter(Boolean))
  const keys = new Set([...main, ...extra, ...byKey.keys()])
  const packagingKey = Array.from(keys).find(isPackaging)
  const dependent = packagingKey
    ? Array.from(keys).filter(key => (main.has(key) || extra.has(key)) && perPackKeys.has(key))
    : []
  const ordered = Array.from(keys).filter(key => !dependent.includes(key))
  if (packagingKey) ordered.splice(ordered.indexOf(packagingKey) + 1, 0, ...dependent)
  const keyDefinitions = ordered.map(name => ({ name }))
  return ordered.flatMap((key, sortOrder) => {
    const definition = byKey.get(key) ?? createField(categoryId, key)
    if (!definition) return []
    const saleField = supply && (key === supply.key || key === 'minimum_order')
    const units = saleField ? supply.units.split(' ') : definition.units
    if (
      key === 'minimum_order' &&
      gramsForMinimumOrder.has(categoryId) &&
      units.includes('кг') &&
      !units.includes('г')
    ) {
      units.push('г')
    }
    const field = saleField
      ? {
          ...definition,
          label: key === 'minimum_order' ? 'Продажа от' : 'В наличии',
          units,
          unit: units[0],
          min: null
        }
      : definition
    const unitPolicy = getUnitPolicy(units)
    const legacy = !main.has(key) && !extra.has(key)
    const packaging = isPackaging(key)
    const releaseForm = key === 'form' && (field.type === 'SELECT' || field.type === 'MULTI_SELECT')
    const perPack = !legacy && perPackKeys.has(key)
    const options = packaging
      ? packageOptions(Array.isArray(field.options) ? field.options.map(String) : [], profile)
      : field.options
    const label =
      packaging && key !== 'packaging_form'
        ? 'Упаковка и форма поставки'
        : perPack && key === 'package_weight' && profile.packaging === 'hay'
          ? 'Масса одного тюка или рулона'
          : perPack && key !== 'eggs_pack'
            ? packageMeasure(units)
            : (standardLabels.get(key) ?? field.label)
    // Для диапазонов с разными величинами оба клиента передают выбранную единицу.
    const filterable = field.type !== 'TEXT' && (main.has(key) || perPack)
    return [
      {
        ...field,
        ...unitPolicy,
        unit: unitPolicy.units[0] ?? field.unit,
        type: packaging || releaseForm ? ('MULTI_SELECT' as const) : field.type,
        label,
        options,
        sortOrder,
        required: false,
        filterable,
        legacy,
        perPack,
        additional: !main.has(key),
        aliases: packaging ? Object.fromEntries(aliases) : undefined,
        legacyKeys: legacyKeysFor(key, keyDefinitions)
      }
    ]
  })
}
