import slugifyLib from 'slugify'
import { PriceUnit } from '../../src/generated/prisma/enums'
import { isSupportedMixedUnits } from '../../src/categories/measurement-units'
import { FEATURE_KEYS } from '../../src/categories/feature-keys'

export type CategoryFeatureType = 'TEXT' | 'NUMBER' | 'SELECT' | 'BOOLEAN' | 'MULTI_SELECT'
export type CategoryStatus = 'active' | 'hidden' | 'archived'

export type CategoryFeatureInput = {
  id: string
  name: string
  label: string
  type: CategoryFeatureType
  options?: string[]
  required?: boolean
  placeholder?: string
  unit?: string
  units?: string[]
  /** Включительные границы в основной единице характеристики. */
  min?: number
  max?: number
  filterable?: boolean
  sortOrder?: number
}

type CategoryFeatureSeed = Omit<CategoryFeatureInput, 'id'> & { id?: string }

export type CategoryInput = {
  id: string
  parentId?: string
  slug: string
  name: string
  description?: string
  code?: string
  /** Метаданные каталога сохраняются миграциями и при seed. */
  aliases?: string[]
  iconId?: string
  sortOrder: number
  status: CategoryStatus
  isSelectable: boolean
  version: number
  redirectToCategoryId?: string
  children?: CategoryInput[]
  categoryFeatures?: CategoryFeatureInput[]
  priceUnits: PriceUnit[]
}

type CategorySeed = Omit<
  CategoryInput,
  | 'id'
  | 'parentId'
  | 'slug'
  | 'sortOrder'
  | 'status'
  | 'isSelectable'
  | 'version'
  | 'children'
  | 'categoryFeatures'
  | 'priceUnits'
> & {
  id?: string
  slug?: string
  sortOrder?: number
  status?: CategoryStatus
  isSelectable?: boolean
  version?: number
  categoryFeatures?: CategoryFeatureSeed[]
} & (
    | { children: [CategorySeed, ...CategorySeed[]]; priceUnits?: PriceUnit[] }
    | { children?: []; priceUnits: PriceUnit[] }
  )

/** Единый генератор slug категорий — используется и в материализации дерева, и в seed.ts, чтобы slug в коде совпадал с БД. */
export function slugifyCategoryName(value: string): string {
  return slugifyLib(value, {
    lower: true,
    strict: true,
    locale: 'ru'
  })
}

function stableHash(value: string): string {
  let hash = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36).padStart(7, '0')
}

function materializeFeature(feature: CategoryFeatureSeed): CategoryFeatureInput {
  return {
    ...feature,
    ...(feature.name === FEATURE_KEYS.packaging
      ? { label: 'Упаковка и форма поставки', type: 'MULTI_SELECT' as const }
      : {}),
    id: feature.id ?? `feature_${stableHash(`${feature.name}:${feature.type}:${feature.label}`)}`,
    required: false,
    filterable: feature.filterable ?? true
  }
}

function materializeCategories(
  categories: CategorySeed[],
  parentPath: string[] = [],
  parentId?: string,
  ancestorsActive = true
): CategoryInput[] {
  return categories.map((category, index) => {
    const path = [...parentPath, category.name]
    const id = category.id ?? `cat_${stableHash(path.join(' > '))}`
    const status = category.status ?? 'active'
    const activePath = ancestorsActive && status === 'active'
    const children = category.children?.length ? materializeCategories(category.children, path, id, activePath) : []

    // Only non-selectable parent categories may omit their own price units.
    if (!children.length && !category.priceUnits?.length) {
      throw new Error(`Для категории «${path.join(' > ')}» необходимо явно задать единицы цены.`)
    }

    return {
      ...category,
      id,
      parentId,
      slug: category.slug ?? slugifyCategoryName(category.name),
      sortOrder: category.sortOrder ?? index,
      status,
      isSelectable: category.isSelectable ?? (activePath && children.length === 0),
      version: category.version ?? 1,
      children,
      categoryFeatures: category.categoryFeatures?.map(materializeFeature),
      priceUnits: category.priceUnits ? [...category.priceUnits] : [PriceUnit.ITEM]
    }
  })
}

export type CategoryValidationIssue = {
  severity: 'error' | 'warning'
  code:
    | 'DUPLICATE_CATEGORY_NAME'
    | 'DUPLICATE_CATEGORY_SLUG'
    | 'DUPLICATE_CATEGORY_ID'
    | 'INVALID_BOUNDS'
    | 'EMPTY_SLUG'
    | 'MISSING_FEATURES'
    | 'SELECT_WITHOUT_OPTIONS'
    | 'DUPLICATE_FEATURE_OPTION'
    | 'DUPLICATE_FEATURE_KEY'
    | 'FEATURE_TYPE_CONFLICT'
    | 'NUMBER_WITHOUT_UNIT'
    | 'GLOBAL_DUPLICATE_LEAF_NAME'
    | 'MIXED_UNIT_DIMENSIONS'
    | 'INVALID_PRICE_UNITS'
    | 'INVALID_CATEGORY_METADATA'
    | 'INVALID_CATEGORY_REDIRECT'
  path: string
  message: string
}

export function validateCategories(categories: CategoryInput[]): CategoryValidationIssue[] {
  const issues: CategoryValidationIssue[] = []
  const categoryIds = new Set<string>()
  const redirects = new Map<string, string>()
  const featureTypes = new Map<string, CategoryFeatureType>()
  const leafPathsByName = new Map<string, string[]>()

  const walk = (nodes: CategoryInput[], parentPath: string[] = [], ancestorsActive = true): void => {
    const names = new Set<string>()
    const slugs = new Set<string>()

    for (const category of nodes) {
      const path = [...parentPath, category.name]
      const pathLabel = path.join(' > ')
      const normalizedName = category.name.trim().toLocaleLowerCase('ru-RU')

      if (names.has(normalizedName)) {
        issues.push({
          severity: 'error',
          code: 'DUPLICATE_CATEGORY_NAME',
          path: pathLabel,
          message: `Повтор категории «${category.name}» внутри одного родителя.`
        })
      }
      names.add(normalizedName)

      if (!category.slug) {
        issues.push({ severity: 'error', code: 'EMPTY_SLUG', path: pathLabel, message: 'Пустой slug категории.' })
      } else if (slugs.has(category.slug)) {
        issues.push({
          severity: 'error',
          code: 'DUPLICATE_CATEGORY_SLUG',
          path: pathLabel,
          message: `Повтор slug «${category.slug}» внутри одного родителя.`
        })
      }
      slugs.add(category.slug)

      if (categoryIds.has(category.id)) {
        issues.push({
          severity: 'error',
          code: 'DUPLICATE_CATEGORY_ID',
          path: pathLabel,
          message: `Повтор ID категории «${category.id}».`
        })
      }
      categoryIds.add(category.id)
      if (category.redirectToCategoryId) redirects.set(category.id, category.redirectToCategoryId)
      const aliases = (category.aliases ?? []).map(alias => alias.trim().toLocaleLowerCase('ru-RU'))
      if (
        !Number.isInteger(category.version) ||
        category.version < 1 ||
        !['active', 'hidden', 'archived'].includes(category.status) ||
        (category.isSelectable && (!ancestorsActive || category.status !== 'active' || !!category.children?.length)) ||
        aliases.some(alias => !alias) ||
        new Set(aliases).size !== aliases.length
      ) {
        issues.push({
          severity: 'error',
          code: 'INVALID_CATEGORY_METADATA',
          path: pathLabel,
          message: 'Некорректные метаданные категории.'
        })
      }

      const isLeaf = !category.children?.length
      if (isLeaf) {
        const existingPaths = leafPathsByName.get(normalizedName) ?? []
        existingPaths.push(pathLabel)
        leafPathsByName.set(normalizedName, existingPaths)

        if (!category.categoryFeatures?.length) {
          issues.push({
            severity: 'warning',
            code: 'MISSING_FEATURES',
            path: pathLabel,
            message: 'У листовой категории отсутствуют характеристики.'
          })
        }
      }

      if (
        !Array.isArray(category.priceUnits) ||
        !category.priceUnits.length ||
        category.priceUnits.some(unit => typeof unit !== 'string' || !Object.hasOwn(PriceUnit, unit)) ||
        new Set(category.priceUnits).size !== category.priceUnits.length
      ) {
        issues.push({
          severity: 'error',
          code: 'INVALID_PRICE_UNITS',
          path: pathLabel,
          message: 'Единицы цены должны быть непустым списком уникальных значений PriceUnit.'
        })
      }

      const featureKeys = new Set<string>()
      for (const feature of category.categoryFeatures ?? []) {
        if (featureKeys.has(feature.name)) {
          issues.push({
            severity: 'error',
            code: 'DUPLICATE_FEATURE_KEY',
            path: pathLabel,
            message: `Повтор ключа характеристики «${feature.name}».`
          })
        }
        featureKeys.add(feature.name)
        const { min, max } = feature
        if (
          (min !== undefined || max !== undefined) &&
          (feature.type !== 'NUMBER' ||
            (min !== undefined && !Number.isFinite(min)) ||
            (max !== undefined && !Number.isFinite(max)) ||
            (min !== undefined && max !== undefined && min > max))
        ) {
          issues.push({
            severity: 'error',
            code: 'INVALID_BOUNDS',
            path: pathLabel,
            message: `Некорректные границы поля «${feature.label}».`
          })
        }
        if ((feature.type === 'SELECT' || feature.type === 'MULTI_SELECT') && !feature.options?.length) {
          issues.push({
            severity: 'error',
            code: 'SELECT_WITHOUT_OPTIONS',
            path: pathLabel,
            message: `У характеристики «${feature.label}» отсутствуют варианты.`
          })
        }

        if (feature.options?.length) {
          const normalizedOptions = feature.options.map(option => option.trim().toLocaleLowerCase('ru-RU'))
          if (new Set(normalizedOptions).size !== normalizedOptions.length) {
            issues.push({
              severity: 'error',
              code: 'DUPLICATE_FEATURE_OPTION',
              path: pathLabel,
              message: `У характеристики «${feature.label}» повторяются варианты.`
            })
          }
        }

        const knownType = featureTypes.get(feature.name)
        if (knownType && knownType !== feature.type) {
          issues.push({
            severity: 'warning',
            code: 'FEATURE_TYPE_CONFLICT',
            path: pathLabel,
            message: `Ключ «${feature.name}» используется с типами ${knownType} и ${feature.type}.`
          })
        } else {
          featureTypes.set(feature.name, feature.type)
        }

        if (feature.type === 'NUMBER' && !feature.unit && !feature.units?.length) {
          issues.push({
            severity: 'warning',
            code: 'NUMBER_WITHOUT_UNIT',
            path: pathLabel,
            message: `Для числовой характеристики «${feature.label}» не задана единица измерения.`
          })
        }

        if (feature.units && feature.units.length > 1) {
          if (!isSupportedMixedUnits(feature.name, feature.units)) {
            issues.push({
              severity: 'warning',
              code: 'MIXED_UNIT_DIMENSIONS',
              path: pathLabel,
              message: `У характеристики «${feature.label}» (${feature.name}) смешаны неконвертируемые единицы: [${feature.units.join(', ')}].`
            })
          }
        }
      }

      if (category.children?.length) walk(category.children, path, ancestorsActive && category.status === 'active')
    }
  }

  walk(categories)
  for (const [source, target] of redirects) {
    const visited = new Set([source])
    let next: string | undefined = target
    while (next && categoryIds.has(next) && !visited.has(next)) {
      visited.add(next)
      next = redirects.get(next)
    }
    if (next)
      issues.push({
        severity: 'error',
        code: 'INVALID_CATEGORY_REDIRECT',
        path: source,
        message: 'Цель перенаправления отсутствует или образует цикл.'
      })
  }

  for (const [, paths] of leafPathsByName) {
    if (paths.length > 1) {
      issues.push({
        severity: 'warning',
        code: 'GLOBAL_DUPLICATE_LEAF_NAME',
        path: paths[0],
        message: `Повторяющееся название листовой категории в разных ветках: ${paths.join(' | ')}.`
      })
    }
  }

  return issues
}

export function assertCategoriesValid(categories: CategoryInput[]): void {
  const errors = validateCategories(categories).filter(issue => issue.severity === 'error')
  if (errors.length) {
    throw new Error(errors.map(issue => `${issue.path}: ${issue.message}`).join('\n'))
  }
}

const AGRO_CHEM_STANDARD = [
  {
    name: 'form',
    label: 'Форма выпуска',
    type: 'SELECT',
    options: ['Жидкая', 'Порошкообразная', 'Гранулированная', 'Гель', 'Таблетки'],
    required: false
  },
  { name: 'active_ingredient', label: 'Состав / действующее вещество', type: 'TEXT', required: false },
  { name: 'concentration', label: 'Концентрация', type: 'TEXT' },
  { name: 'application_purpose', label: 'Назначение', type: 'TEXT', filterable: false },
  { name: 'target_crop', label: 'Культура применения', type: 'TEXT', filterable: false },
  { name: 'manufacturer', label: 'Производитель', type: 'TEXT' },
  { name: 'registration_number', label: 'Регистрационный номер', type: 'TEXT', filterable: false },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка и форма поставки',
    type: 'MULTI_SELECT',
    options: [
      'Канистра',
      'Еврокуб (IBC)',
      'Бутылка/Флакон',
      'Мешки (бумажные/ПП)',
      'Биг-бэг',
      'Бочка',
      'Цистерна (налив)'
    ]
  },
  { name: 'package_size', label: 'Масса/объём упаковки', type: 'NUMBER', units: ['мл', 'л', 'м³', 'г', 'кг', 'т'] }
] satisfies CategoryFeatureSeed[]

const AGRO_CHEM_NPK_FEATURES = [
  ...AGRO_CHEM_STANDARD,
  { name: 'nitrogen_content', label: 'Азот (N)', type: 'NUMBER', units: ['%'], min: 0, max: 100 },
  { name: 'phosphorus_content', label: 'Фосфор (P₂O₅)', type: 'NUMBER', units: ['%'], min: 0, max: 100 },
  { name: 'potassium_content', label: 'Калий (K₂O)', type: 'NUMBER', units: ['%'], min: 0, max: 100 }
] satisfies CategoryFeatureSeed[]

const AGRO_CHEM_PROTECTION = [
  {
    ...AGRO_CHEM_STANDARD[0],
    options: ['Жидкая', 'Порошкообразная', 'Гранулированная', 'Гель', 'Таблетки', 'Газ']
  },
  ...AGRO_CHEM_STANDARD.slice(1),
  {
    name: 'hazard_class',
    label: 'Класс опасности',
    type: 'SELECT',
    options: ['1 класс', '2 класс', '3 класс', '4 класс']
  }
] satisfies CategoryFeatureSeed[]

const AGRO_SOIL_FEATURES = [
  {
    name: 'soil_type',
    label: 'Тип грунта/субстрата',
    type: 'SELECT',
    options: [
      'Универсальный грунт',
      'Чернозём',
      'Торфяной грунт',
      'Грунт для рассады/цветов',
      'Кокосовый субстрат',
      'Песок',
      'Перлит/Вермикулит',
      'Компост',
      'Другое'
    ]
  },
  { name: 'composition', label: 'Состав', type: 'TEXT', filterable: false },
  { name: 'acidity', label: 'Кислотность (pH)', type: 'NUMBER', unit: 'pH', min: 0, max: 14 },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка и форма поставки',
    type: 'MULTI_SELECT',
    options: ['Мешки', 'Биг-бэг', 'Пакеты/коробки', 'Навалом']
  },
  { name: 'package_volume', label: 'Объём упаковки', type: 'NUMBER', units: ['л', 'м³'] }
] satisfies CategoryFeatureSeed[]

const AGRO_CLEAN_FEATURES = [
  {
    name: 'form',
    label: 'Форма выпуска',
    type: 'SELECT',
    options: ['Жидкая (концентрат)', 'Жидкая (готовый раствор)', 'Порошок', 'Таблетки/Брикеты'],
    required: false
  },
  { name: 'active_ingredient', label: 'Действующее вещество', type: 'TEXT' },
  { name: 'concentration', label: 'Концентрация', type: 'TEXT' },
  { name: 'application_purpose', label: 'Назначение/объект обработки', type: 'TEXT', filterable: false },
  { name: 'manufacturer', label: 'Производитель', type: 'TEXT' },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка и форма поставки',
    type: 'MULTI_SELECT',
    options: [
      'Бутылка/флакон',
      'Канистра',
      'Бочка',
      'Еврокуб (IBC)',
      'Мешки',
      'Биг-бэг',
      'Пакет/саше',
      'Коробка/гофрокороб',
      'Ведро'
    ]
  },
  { name: 'package_size', label: 'Масса/объём упаковки', type: 'NUMBER', units: ['мл', 'л', 'г', 'кг'] }
] satisfies CategoryFeatureSeed[]

const FEED_HIGH_PROTEIN = [
  {
    name: 'animal_type',
    label: 'Предназначение',
    type: 'MULTI_SELECT',
    options: ['Коровы, быки', 'Овцы, козы', 'Лошади', 'Свиньи', 'Птица', 'Рыба', 'Универсальный']
  },
  { name: 'protein', label: 'Сырой протеин', type: 'NUMBER', unit: '%', min: 0, max: 100 },
  { name: 'moisture', label: 'Влажность', type: 'NUMBER', unit: '%', min: 0, max: 100 },
  { name: 'manufacturer', label: 'Производитель', type: 'TEXT' },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка/форма поставки',
    type: 'MULTI_SELECT',
    options: ['Мешки (бумажные/ПП)', 'Биг-бэг', 'Навалом/насыпью']
  },
  { name: 'batch_weight', label: 'Объём партии', type: 'NUMBER', units: ['кг', 'т'] }
] satisfies CategoryFeatureSeed[]

const FEED_BULK_FEATURES = [
  { name: 'harvest_year', label: 'Год заготовки/урожая', type: 'NUMBER', unit: 'год' },
  { name: 'moisture', label: 'Влажность', type: 'NUMBER', unit: '%', min: 0, max: 100 },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Форма поставки/хранения',
    type: 'MULTI_SELECT',
    options: ['Рулоны', 'Тюки', 'Навалом/насыпью', 'В рукаве', 'В траншее']
  },
  { name: 'batch_weight', label: 'Объём партии', type: 'NUMBER', units: ['кг', 'т'] }
] satisfies CategoryFeatureSeed[]

const FEED_ADDITIVES = [
  {
    name: 'animal_type',
    label: 'Предназначение',
    type: 'MULTI_SELECT',
    options: ['Коровы, быки', 'Овцы, козы', 'Лошади', 'Свиньи', 'Птица', 'Рыба', 'Универсальный']
  },
  { name: 'active_ingredient', label: 'Состав/действующее вещество', type: 'TEXT' },
  {
    name: 'form',
    label: 'Форма',
    type: 'SELECT',
    options: ['Порошок', 'Гранулы', 'Жидкость', 'Блок/Лизунец', 'Паста', 'Другое']
  },
  { name: 'manufacturer', label: 'Производитель', type: 'TEXT' },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка и форма поставки',
    type: 'MULTI_SELECT',
    options: ['Мешки (бумажные/ПП)', 'Биг-бэг', 'Пакет/саше', 'Банка/ведро', 'Флакон/канистра', 'Коробка/гофрокороб']
  },
  { name: 'package_weight', label: 'Масса/объём упаковки', type: 'NUMBER', units: ['г', 'кг', 'мл', 'л'] }
] satisfies CategoryFeatureSeed[]

const ENSILAGE_FEATURES = [
  {
    name: 'form',
    label: 'Форма выпуска',
    type: 'SELECT',
    options: ['Сухая (порошок/гранулы)', 'Жидкая (концентрат)'],
    required: false
  },
  { name: 'culture', label: 'Для какой культуры', type: 'TEXT' },
  { name: 'dosage', label: 'Норма внесения', type: 'TEXT' },
  { name: 'manufacturer', label: 'Производитель', type: 'TEXT' },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка и форма поставки',
    type: 'MULTI_SELECT',
    options: [
      'Мешки (бумажные/ПП)',
      'Биг-бэг',
      'Пакет/саше',
      'Коробка/гофрокороб',
      'Бутылка/флакон',
      'Канистра',
      'Бочка/ведро'
    ]
  },
  { name: 'package_size', label: 'Масса/объём упаковки', type: 'NUMBER', units: ['г', 'кг', 'мл', 'л'] }
] satisfies CategoryFeatureSeed[]

const ANIMAL_FEED_EXTENDED = [
  {
    name: 'pet_type',
    label: 'Для кого',
    type: 'MULTI_SELECT',
    options: ['Собаки', 'Кошки', 'Универсальный (собаки и кошки)', 'Другие питомцы']
  },
  {
    name: 'feed_form',
    label: 'Форма корма',
    type: 'SELECT',
    options: ['Сухой корм', 'Влажный (паучи, консервы)', 'Лакомства', 'Заменитель молока']
  },
  {
    name: 'age_group',
    label: 'Возрастная группа',
    type: 'SELECT',
    options: ['Для котят/щенков', 'Для взрослых', 'Для пожилых', 'Универсальный']
  },
  { name: 'brand', label: 'Бренд', type: 'TEXT' },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка/форма поставки',
    type: 'MULTI_SELECT',
    options: ['Мешки', 'Пакет/паучи', 'Банка/консервы', 'Коробка/гофрокороб']
  },
  { name: 'package_weight', label: 'Масса упаковки', type: 'NUMBER', units: ['г', 'кг'] }
] satisfies CategoryFeatureSeed[]

const FEED_LIQUID_FEATURES = [
  { name: 'composition', label: 'Состав', type: 'TEXT', filterable: false },
  { name: 'dry_matter', label: 'Сухое вещество', type: 'NUMBER', unit: '%', min: 0, max: 100 },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка и форма поставки',
    type: 'MULTI_SELECT',
    options: ['Автоцистерна (налив)', 'Еврокуб (IBC)', 'Бочка', 'Канистра']
  },
  { name: 'batch_volume', label: 'Объём партии', type: 'NUMBER', units: ['л', 'м³', 'т'] }
] satisfies CategoryFeatureSeed[]

export const EQUIP_BASE = [
  { name: 'brand', label: 'Производитель/бренд', type: 'TEXT' },
  { name: 'model', label: 'Модель', type: 'TEXT' },
  {
    name: FEATURE_KEYS.equipmentCondition,
    label: 'Состояние',
    type: 'SELECT',
    options: ['Новое', 'Б/у', 'Восстановленное'],
    required: false
  },
  { name: 'year', label: 'Год выпуска', type: 'NUMBER', unit: 'год', min: 1900, max: 2100 },
  { name: FEATURE_KEYS.productionCountry, label: 'Страна производства', type: 'TEXT' },
  { name: 'power', label: 'Мощность', type: 'NUMBER', units: ['кВт', 'л.с.'] },
  { name: 'performance', label: 'Производительность', type: 'TEXT' },
  { name: 'warranty', label: 'Гарантия', type: 'NUMBER', units: ['мес.', 'год'] }
] satisfies CategoryFeatureSeed[]

const EQUIP_PARTS = [
  { name: 'compatible_brand', label: 'Совместимая марка', type: 'TEXT', required: false },
  { name: 'compatible_model', label: 'Совместимая модель', type: 'TEXT', filterable: false },
  { name: 'part_number', label: 'Каталожный номер/артикул', type: 'TEXT', filterable: false },
  {
    name: 'part_origin',
    label: 'Тип запчасти',
    type: 'SELECT',
    options: ['Оригинал', 'Аналог', 'Восстановленная', 'Не указано']
  },
  {
    name: FEATURE_KEYS.equipmentCondition,
    label: 'Состояние',
    type: 'SELECT',
    options: ['Новое', 'Б/у', 'Восстановленное'],
    required: false
  },
  { name: 'manufacturer', label: 'Производитель', type: 'TEXT' }
] satisfies CategoryFeatureSeed[]

const FOOD_GROCERY = [
  { name: 'manufacturer', label: 'Производитель', type: 'TEXT' },
  { name: FEATURE_KEYS.originCountry, label: 'Страна происхождения', type: 'TEXT' },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка/форма поставки',
    type: 'MULTI_SELECT',
    options: ['Мешки (бумажные/ПП/джут)', 'Биг-бэг', 'Пакет/пачка', 'Коробка/гофрокороб', 'Навалом/насыпью']
  },
  { name: 'package_weight', label: 'Масса упаковки', type: 'NUMBER', units: ['г', 'кг', 'т'] },
  { name: 'shelf_life', label: 'Срок годности', type: 'NUMBER', units: ['дн.', 'мес.'], filterable: false },
  { name: 'gost', label: 'ГОСТ/ТУ/СТО', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const createDairyFeatures = (
  packagingOptions: string[],
  packagingLabel = 'Тип упаковки',
  packagingFilterable = true
): CategoryFeatureSeed[] => [
  { name: 'manufacturer', label: 'Производитель', type: 'TEXT' },
  { name: 'fat', label: 'Жирность', type: 'NUMBER', unit: '%', min: 0, max: 100 },
  {
    name: FEATURE_KEYS.packaging,
    label: packagingLabel,
    type: 'MULTI_SELECT',
    options: packagingOptions,
    filterable: packagingFilterable
  },
  { name: 'package_size', label: 'Масса/объём упаковки', type: 'NUMBER', units: ['мл', 'л', 'г', 'кг'] },
  { name: 'shelf_life', label: 'Срок годности', type: 'NUMBER', units: ['дн.', 'мес.'], filterable: false },
  { name: 'gost', label: 'ГОСТ/ТУ/СТО', type: 'TEXT', placeholder: 'Например, ГОСТ 31450-2013', filterable: false }
]

const FOOD_DAIRY = createDairyFeatures(
  ['Пакет/картонная упаковка', 'Бутылка', 'Стакан/контейнер'],
  'Тип упаковки',
  false
)

const FOOD_DAIRY_LIQUID_BULK = createDairyFeatures(
  ['Пакет/картонная упаковка', 'Бутылка', 'Стакан/контейнер', 'Фляга/бочка', 'Еврокуб (IBC)', 'Автоцистерна (налив)'],
  'Упаковка/форма поставки'
)

const FOOD_DAIRY_CANNED = createDairyFeatures(
  ['Жестяная банка', 'Пакет/дой-пак', 'Пластиковый контейнер'],
  'Тип упаковки',
  false
)

const FOOD_DAIRY_SOLID = createDairyFeatures(
  ['Вакуумная упаковка/плёнка', 'Лоток/контейнер', 'Пакет', 'Коробка/гофрокороб'],
  'Тип упаковки',
  false
)

const FOOD_DAIRY_FROZEN = createDairyFeatures(
  ['Стакан/контейнер', 'Вафельный стакан/рожок', 'Пакет', 'Коробка/гофрокороб'],
  'Тип упаковки',
  false
)

const FOOD_DAIRY_DRY = createDairyFeatures(
  ['Мешки (бумажные/ПП)', 'Биг-бэг', 'Пакет/фасовка', 'Коробка/гофрокороб', 'Навалом/насыпью'],
  'Упаковка/форма поставки'
)

export const FOOD_BASE = [
  { name: 'manufacturer', label: 'Производитель', type: 'TEXT' },
  { name: FEATURE_KEYS.originCountry, label: 'Страна происхождения', type: 'TEXT' },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка/форма поставки',
    type: 'MULTI_SELECT',
    options: ['Коробка/гофрокороб', 'Пакет/мешок', 'Вакуумная упаковка', 'Лоток/коррекс', 'Навалом/насыпью']
  },
  { name: 'package_weight', label: 'Масса упаковки/партии', type: 'NUMBER', units: ['г', 'кг', 'т'] },
  { name: 'shelf_life', label: 'Срок годности', type: 'NUMBER', units: ['дн.', 'мес.'], filterable: false },
  { name: 'gost', label: 'ГОСТ/ТУ/СТО', type: 'TEXT', placeholder: 'Например, ГОСТ 32125-2013', filterable: false }
] satisfies CategoryFeatureSeed[]

export const FOOD_MEAT = [
  { name: 'animal_species', label: 'Вид животного', type: 'TEXT' },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка/форма поставки',
    type: 'MULTI_SELECT',
    options: ['Вакуумная упаковка', 'Лоток/МГС', 'Коробка/гофрокороб', 'Плёнка/пакет']
  },
  { name: 'batch_weight', label: 'Масса партии', type: 'NUMBER', units: ['кг', 'т'] },
  { name: 'shelf_life', label: 'Срок годности', type: 'NUMBER', units: ['дн.', 'мес.'], filterable: false },
  { name: 'gost', label: 'ГОСТ/ТУ/СТО', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const FOOD_MEAT_RAW = [
  FOOD_MEAT[0],
  {
    name: 'thermal_state',
    label: 'Термическое состояние',
    type: 'SELECT',
    options: ['Парное', 'Охлаждённое', 'Замороженное'],
    required: false
  },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Форма поставки/упаковка',
    type: 'MULTI_SELECT',
    options: ['Навалом/монолитный блок', 'Вакуумная упаковка', 'Лоток/МГС', 'Коробка/гофрокороб', 'Плёнка/пакет']
  },
  ...FOOD_MEAT.slice(2)
] satisfies CategoryFeatureSeed[]

const FOOD_MEAT_CUTS = [
  ...FOOD_MEAT_RAW.filter(feature => feature.name !== FEATURE_KEYS.packaging),
  {
    name: FEATURE_KEYS.packaging,
    label: 'Форма поставки/упаковка',
    type: 'MULTI_SELECT',
    options: [
      'В тушах/Полутушах/Четвертинах',
      'Навалом/монолитный блок',
      'Вакуумная упаковка',
      'Лоток/МГС',
      'Коробка/гофрокороб',
      'Плёнка/пакет'
    ]
  },
  { name: 'cut_type', label: 'Отруб/часть туши', type: 'TEXT' }
] satisfies CategoryFeatureSeed[]

export const FOOD_FISH = [
  { name: 'fish_species', label: 'Вид рыбы/морепродукта', type: 'TEXT' },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Тип упаковки',
    type: 'MULTI_SELECT',
    options: ['Вакуумная упаковка', 'Пакет/мешок', 'Коробка/гофрокороб', 'Банка/ведро']
  },
  { name: 'batch_weight', label: 'Масса партии', type: 'NUMBER', units: ['кг', 'т'] },
  { name: 'shelf_life', label: 'Срок годности', type: 'NUMBER', units: ['дн.', 'мес.'], filterable: false },
  { name: 'gost', label: 'ГОСТ/ТУ/СТО', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const createFoodFishFeatures = (packagingOptions: string[], thermalStateOptions?: string[]): CategoryFeatureSeed[] => [
  FOOD_FISH[0],
  ...(thermalStateOptions
    ? [
        {
          name: 'thermal_state',
          label: 'Состояние',
          type: 'SELECT',
          options: thermalStateOptions,
          required: false
        } satisfies CategoryFeatureSeed
      ]
    : []),
  { ...FOOD_FISH[1], options: packagingOptions },
  ...FOOD_FISH.slice(2)
]

const FOOD_FISH_LIVE_CHILLED = createFoodFishFeatures(
  ['Лёд/контейнер', 'Пакет/мешок', 'Коробка/гофрокороб'],
  ['Живая', 'Охлаждённая']
)

const FOOD_FISH_FROZEN = createFoodFishFeatures(['Блок', 'Вакуумная упаковка', 'Пакет/мешок', 'Коробка/гофрокороб'])
const FOOD_FISH_MINCE = createFoodFishFeatures(['Блок', 'Вакуумная упаковка', 'Пакет/мешок', 'Лоток/МГС'])
const FOOD_FISH_CAVIAR = createFoodFishFeatures([
  'Стеклянная/жестяная банка',
  'Пластиковый контейнер/ведро',
  'Вакуумная упаковка',
  'Коробка/гофрокороб'
])
const FOOD_FISH_SEAWEED = createFoodFishFeatures([
  'Пакет/саше',
  'Вакуумная упаковка',
  'Банка/ведро',
  'Коробка/гофрокороб'
])
const FOOD_FISH_SEAFOOD = createFoodFishFeatures([
  'Лёд/контейнер',
  'Вакуумная упаковка',
  'Пакет/мешок',
  'Коробка/гофрокороб',
  'Банка/ведро'
])
const FOOD_FISH_READY = createFoodFishFeatures([
  'Вакуумная упаковка',
  'Лоток/МГС',
  'Пакет/саше',
  'Банка/ведро',
  'Коробка/гофрокороб'
])

export const FOOD_CANNED = [
  { name: 'manufacturer', label: 'Производитель', type: 'TEXT' },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Тип упаковки',
    type: 'MULTI_SELECT',
    filterable: false,
    options: [
      'Стеклянная банка',
      'Жестяная банка',
      'Реторт-пакет/дой-пак',
      'Ламистер',
      'Пластиковая тара/ведро',
      'Бутылка',
      'Коробка/гофрокороб'
    ]
  },
  { name: 'package_weight', label: 'Масса/объём упаковки', type: 'NUMBER', units: ['мл', 'л', 'г', 'кг'] },
  { name: 'shelf_life', label: 'Срок годности', type: 'NUMBER', units: ['дн.', 'мес.'], filterable: false },
  { name: 'gost', label: 'ГОСТ/ТУ/СТО', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const FOOD_BEVERAGE = [
  { name: 'manufacturer', label: 'Производитель', type: 'TEXT' },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Тип упаковки',
    type: 'MULTI_SELECT',
    filterable: false,
    options: [
      'ПЭТ-бутылка',
      'Стеклянная бутылка',
      'Кулерная бутыль',
      'Тетра-пак/картонная упаковка',
      'Алюминиевая банка',
      'Пакет/дой-пак',
      'Бэг-ин-бокс'
    ]
  },
  { name: 'package_size', label: 'Объём упаковки', type: 'NUMBER', units: ['мл', 'л'] },
  { name: 'shelf_life', label: 'Срок годности', type: 'NUMBER', units: ['дн.', 'мес.'], filterable: false },
  { name: 'gost', label: 'ГОСТ/ТУ/СТО', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const FOOD_READY = [
  { name: 'manufacturer', label: 'Производитель', type: 'TEXT' },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Форма поставки/упаковка',
    type: 'MULTI_SELECT',
    filterable: false,
    options: ['Пакет/коробка', 'Бутылка/банка', 'Шоу-бокс/дисплей', 'Плёнка/флоу-пак', 'Ведро/контейнер', 'Дой-пак']
  },
  { name: 'package_weight', label: 'Масса/объём упаковки', type: 'NUMBER', units: ['мл', 'л', 'г', 'кг'] },
  { name: 'shelf_life', label: 'Срок годности', type: 'NUMBER', units: ['дн.', 'мес.'], filterable: false },
  { name: 'gost', label: 'ГОСТ/ТУ/СТО', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

export const AGRO_RAW_FEATURES = [
  { name: 'variety', label: 'Сорт/гибрид', type: 'TEXT' },
  { name: FEATURE_KEYS.originCountry, label: 'Страна происхождения', type: 'TEXT' },
  { name: 'harvest_year', label: 'Год урожая', type: 'NUMBER', unit: 'год' },
  { name: 'moisture', label: 'Влажность', type: 'NUMBER', unit: '%', min: 0, max: 100 },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка/форма поставки',
    type: 'MULTI_SELECT',
    options: ['Навалом/насыпью', 'Биг-бэг', 'Мешки (бумажные/ПП/джут)', 'Пакеты/фасовка', 'Коробки/гофрокороба']
  },
  { name: 'batch_weight', label: 'Объём партии', type: 'NUMBER', units: ['кг', 'т'] },
  { name: 'gost', label: 'ГОСТ/ТУ', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const AGRO_CEREAL_RAW_FEATURES = [
  ...AGRO_RAW_FEATURES,
  { name: 'grain_nature', label: 'Натура зерна', type: 'NUMBER', units: ['г/л'], min: 0, max: 1000 }
] satisfies CategoryFeatureSeed[]

const AGRO_WHEAT_RAW_FEATURES = [
  ...AGRO_CEREAL_RAW_FEATURES,
  { name: 'protein_content', label: 'Содержание белка', type: 'NUMBER', units: ['%'], min: 0, max: 100 }
] satisfies CategoryFeatureSeed[]

const AGRO_FRESH_FEATURES = [
  { name: 'variety', label: 'Сорт/гибрид', type: 'TEXT' },
  { name: FEATURE_KEYS.originCountry, label: 'Страна происхождения', type: 'TEXT' },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка/форма поставки',
    type: 'MULTI_SELECT',
    options: ['Ящики (дерево/пластик)', 'Коробки/гофрокороба', 'Сетки', 'Мешки', 'Пакеты/плёнка', 'Навалом/насыпью']
  },
  { name: 'batch_weight', label: 'Доступный объём', type: 'NUMBER', units: ['кг', 'т'] },
  { name: 'minimum_order', label: 'Минимальная партия', type: 'NUMBER', units: ['кг', 'т'] },
  { name: 'certified', label: 'Есть сертификаты/декларации', type: 'BOOLEAN' },
  { name: 'organic', label: 'Органическая продукция', type: 'BOOLEAN' }
] satisfies CategoryFeatureSeed[]

const AGRO_FRESH_CALIBER_FEATURES = [
  ...AGRO_FRESH_FEATURES,
  { name: 'caliber', label: 'Калибр/размер', type: 'NUMBER', units: ['мм'] }
] satisfies CategoryFeatureSeed[]

const AGRO_HONEY_FEATURES = [
  {
    name: 'honey_type',
    label: 'Вид мёда',
    type: 'SELECT',
    options: [
      'Липовый',
      'Гречишный',
      'Акациевый',
      'Подсолнечниковый',
      'Цветочный (разнотравье)',
      'Каштановый',
      'Донниковый',
      'Кипрейный',
      'Таёжный',
      'Прочий'
    ]
  },
  { name: 'collection_year', label: 'Год сбора', type: 'NUMBER', unit: 'год' },
  {
    name: 'physical_state',
    label: 'Состояние',
    type: 'SELECT',
    options: ['Жидкий', 'Кристаллизованный (севший)', 'Крем-мёд']
  },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка и форма поставки',
    type: 'MULTI_SELECT',
    options: ['Пластиковое ведро', 'Стеклянная банка', 'Фляга/Барабан', 'Куботейнер']
  },
  { name: 'package_weight', label: 'Масса упаковки', type: 'NUMBER', units: ['г', 'кг'] }
] satisfies CategoryFeatureSeed[]

const AGRO_HONEYCOMB_FEATURES = AGRO_HONEY_FEATURES.map(feature =>
  feature.name === FEATURE_KEYS.packaging
    ? {
        ...feature,
        options: ['Пищевой лоток/контейнер', 'Плёнка/термоусадка', 'Коробка/гофрокороб']
      }
    : feature
) satisfies CategoryFeatureSeed[]

const BEE_PRODUCT_FEATURES = [
  { name: 'collection_year', label: 'Год сбора/производства', type: 'NUMBER', unit: 'год' },
  { name: 'product_state', label: 'Форма/состояние продукта', type: 'TEXT' },
  { name: 'packaging_description', label: 'Упаковка', type: 'TEXT', filterable: false },
  { name: 'package_weight', label: 'Масса упаковки', type: 'NUMBER', units: ['г', 'кг'] },
  { name: 'laboratory_report', label: 'Есть лабораторный протокол', type: 'BOOLEAN' }
] satisfies CategoryFeatureSeed[]

const BEE_WAX_FEATURES = [
  {
    name: 'wax_form',
    label: 'Форма воска',
    type: 'SELECT',
    options: ['Воск-сырец', 'Слиток', 'Гранулы', 'Вощина', 'Другое']
  },
  { name: 'grade', label: 'Сорт/качество', type: 'TEXT' },
  { name: 'packaging_description', label: 'Упаковка', type: 'TEXT', filterable: false },
  { name: 'batch_weight', label: 'Масса партии', type: 'NUMBER', units: ['кг', 'т'] }
] satisfies CategoryFeatureSeed[]

export const AGRO_GREEN_FEATURES = [
  {
    name: 'state',
    label: 'Состояние',
    type: 'SELECT',
    options: ['Свежесрезанная', 'В горшочках (с корневой системой)', 'Замороженная', 'Сушеная']
  },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка / Тара',
    type: 'MULTI_SELECT',
    options: [
      'Пакет/флоу-пак',
      'Коррекс/пинетка',
      'Ящики (дерево/пластик)',
      'Коробки/гофрокороба',
      'Сетки',
      'Ведро/контейнер'
    ]
  }
] satisfies CategoryFeatureSeed[]

export const AGRO_MUSHROOM_FEATURES = [
  {
    name: 'physical_state',
    label: 'Состояние',
    type: 'SELECT',
    options: ['Свежие', 'Замороженные (шоковая заморозка)', 'Сушёные']
  },
  {
    name: 'origin_type',
    label: 'Происхождение',
    type: 'SELECT',
    options: ['Культивируемые (фермерские)', 'Дикорастущие (дикоросы)']
  },
  { name: 'species', label: 'Вид/сорт грибов', type: 'TEXT' },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка/форма поставки',
    type: 'MULTI_SELECT',
    options: ['Ящики', 'Коробки/гофрокороба', 'Коррекс/пинетка', 'Мешки/пакеты', 'Вакуумная упаковка/фольга']
  },
  { name: 'batch_weight', label: 'Масса партии', type: 'NUMBER', units: ['кг', 'т'] }
] satisfies CategoryFeatureSeed[]

const ANIMAL_FEATURES = [
  { name: 'breed', label: 'Порода', type: 'TEXT' },
  { name: 'sex', label: 'Пол', type: 'SELECT', options: ['Самец', 'Самка', 'Смешанная группа'] },
  { name: 'age', label: 'Возраст', type: 'NUMBER', units: ['дн.', 'мес.', 'год'] },
  { name: 'weight', label: 'Средний вес одной головы', type: 'NUMBER', unit: 'кг' },
  { name: 'quantity', label: 'Количество голов', type: 'NUMBER', unit: 'шт.', min: 1 },
  { name: 'vaccination', label: 'Вакцинация проведена', type: 'BOOLEAN' },
  { name: 'veterinary_documents', label: 'Ветеринарные документы', type: 'BOOLEAN' },
  { name: 'pedigree_documents', label: 'Племенные документы', type: 'BOOLEAN' },
  { name: 'delivery', label: 'Возможна доставка', type: 'BOOLEAN' }
] satisfies CategoryFeatureSeed[]

const ANIMAL_CATTLE_FEATURES = [
  ...ANIMAL_FEATURES,
  {
    name: 'animal_purpose',
    label: 'Назначение',
    type: 'SELECT',
    options: ['Племенное', 'Молочное', 'Мясное', 'Откорм']
  }
] satisfies CategoryFeatureSeed[]

const ANIMAL_PIG_FEATURES = [
  ...ANIMAL_FEATURES,
  {
    name: 'animal_purpose',
    label: 'Назначение',
    type: 'SELECT',
    options: ['Племенное', 'Мясное', 'Откорм']
  }
] satisfies CategoryFeatureSeed[]

const ANIMAL_RUMINANT_FEATURES = [
  ...ANIMAL_FEATURES,
  {
    name: 'animal_purpose',
    label: 'Назначение',
    type: 'SELECT',
    options: ['Племенное', 'Молочное', 'Мясное']
  }
] satisfies CategoryFeatureSeed[]

const ANIMAL_RABBIT_FEATURES = [
  ...ANIMAL_FEATURES,
  {
    name: 'animal_purpose',
    label: 'Назначение',
    type: 'SELECT',
    options: ['Племенное', 'Мясное']
  }
] satisfies CategoryFeatureSeed[]

const ANIMAL_HORSE_FEATURES = [
  ...ANIMAL_FEATURES,
  {
    name: 'animal_purpose',
    label: 'Назначение',
    type: 'SELECT',
    options: ['Племенное', 'Рабочее', 'Спортивное']
  }
] satisfies CategoryFeatureSeed[]

export const POULTRY_FEATURES = [
  { name: 'breed', label: 'Порода/кросс', type: 'TEXT' },
  {
    name: 'item_type',
    label: 'Тип предложения',
    type: 'SELECT',
    options: ['Суточные цыплята', 'Молодняк/Подрощенные', 'Несушки', 'Бройлеры', 'Инкубационное яйцо'],
    required: false
  },
  { name: 'age', label: 'Возраст', type: 'NUMBER', units: ['дн.', 'нед.', 'мес.'] },
  { name: 'quantity', label: 'Количество', type: 'NUMBER', unit: 'шт.', min: 1 },
  { name: 'vaccination', label: 'Вакцинация проведена', type: 'BOOLEAN' },
  { name: 'veterinary_documents', label: 'Ветеринарные документы', type: 'BOOLEAN' },
  { name: 'delivery', label: 'Возможна доставка', type: 'BOOLEAN' }
] satisfies CategoryFeatureSeed[]

export const BEES_FEATURES = [
  {
    name: 'bee_breed',
    label: 'Порода пчёл',
    type: 'SELECT',
    options: ['Карпатская', 'Карника', 'Среднерусская', 'Бакфаст', 'Кавказская', 'Прочая']
  },
  {
    name: 'item_type',
    label: 'Тип предложения',
    type: 'SELECT',
    options: ['Пчелопакет', 'Пчелосемья (с ульем)', 'Пчеломатка', 'Рой'],
    required: false
  },
  { name: 'quantity', label: 'Количество', type: 'NUMBER', unit: 'шт.', min: 1 },
  { name: 'queen_year', label: 'Год вывода матки', type: 'NUMBER', unit: 'год' },
  { name: 'veterinary_documents', label: 'Ветеринарные документы', type: 'BOOLEAN' },
  { name: 'delivery', label: 'Возможна доставка', type: 'BOOLEAN' }
] satisfies CategoryFeatureSeed[]

export const FISH_FEATURES = [
  { name: 'fish_species', label: 'Вид рыбы', type: 'TEXT', placeholder: 'Карп, форель, осётр…', required: false },
  { name: 'weight', label: 'Средняя навеска/вес одной особи', type: 'NUMBER', units: ['г', 'кг'] },
  { name: 'stage', label: 'Стадия', type: 'SELECT', options: ['Икра', 'Личинка', 'Малёк', 'Годовик', 'Товарная рыба'] },
  { name: 'quantity', label: 'Количество', type: 'NUMBER', unit: 'шт.', min: 1 },
  { name: 'veterinary_documents', label: 'Ветеринарные документы', type: 'BOOLEAN' },
  { name: 'delivery', label: 'Возможна доставка', type: 'BOOLEAN' }
] satisfies CategoryFeatureSeed[]

const DEFAULT_FEATURES = [
  { name: 'batch_weight', label: 'Объём партии', type: 'NUMBER', units: ['кг', 'т'] }
] satisfies CategoryFeatureSeed[]

const TECH_ATTACHED = [
  { name: 'brand', label: 'Производитель/бренд', type: 'TEXT' },
  { name: 'model', label: 'Модель', type: 'TEXT' },
  { name: 'year', label: 'Год выпуска', type: 'NUMBER', unit: 'год', min: 1900, max: 2100 },
  {
    name: FEATURE_KEYS.equipmentCondition,
    label: 'Состояние',
    type: 'SELECT',
    options: ['Новое', 'Б/у', 'Восстановленное'],
    required: false
  }
] satisfies CategoryFeatureSeed[]

const TECH_FIELD_IMPLEMENT = [
  ...TECH_ATTACHED,
  { name: 'working_width', label: 'Рабочая ширина', type: 'NUMBER', units: ['мм', 'м'] },
  { name: 'required_power', label: 'Требуемая мощность', type: 'NUMBER', units: ['кВт', 'л.с.'] }
] satisfies CategoryFeatureSeed[]

const TECH_GENERAL_FEATURES = [
  { name: 'brand', label: 'Производитель/бренд', type: 'TEXT' },
  { name: 'model', label: 'Модель', type: 'TEXT' },
  { name: 'year', label: 'Год выпуска', type: 'NUMBER', unit: 'год', min: 1900, max: 2100 },
  {
    name: FEATURE_KEYS.equipmentCondition,
    label: 'Состояние',
    type: 'SELECT',
    options: ['Новое', 'Б/у', 'Восстановленное'],
    required: false
  },
  { name: 'warranty', label: 'Гарантия', type: 'NUMBER', units: ['мес.', 'год'] }
] satisfies CategoryFeatureSeed[]

const TECH_PARTS = [
  { name: 'compatible_brand', label: 'Совместимая марка техники', type: 'TEXT', required: false },
  { name: 'compatible_model', label: 'Совместимая модель', type: 'TEXT', filterable: false },
  { name: 'part_number', label: 'Каталожный номер/артикул', type: 'TEXT', filterable: false },
  {
    name: 'part_origin',
    label: 'Тип запчасти',
    type: 'SELECT',
    options: ['Оригинал', 'Аналог', 'Восстановленная', 'Не указано']
  },
  {
    name: FEATURE_KEYS.equipmentCondition,
    label: 'Состояние',
    type: 'SELECT',
    options: ['Новое', 'Б/у', 'Восстановленное'],
    required: false
  },
  { name: 'manufacturer', label: 'Производитель', type: 'TEXT' }
] satisfies CategoryFeatureSeed[]

const PACKAGING_MATERIAL_BASE_FEATURES = [
  {
    name: 'material_type',
    label: 'Материал',
    type: 'SELECT',
    options: ['Пластик', 'Полиэтилен/Плёнка', 'Бумага/Картон', 'Дерево', 'Стекло', 'Металл', 'Ткань/Джут']
  },
  {
    name: 'dimensions',
    label: 'Размеры (Д×Ш×В)',
    type: 'TEXT',
    placeholder: 'Например, 1200×800×1000 мм',
    filterable: false
  },
  { name: 'manufacturer', label: 'Производитель', type: 'TEXT' }
] satisfies CategoryFeatureSeed[]

const PACKAGING_MATERIAL_FEATURES = [
  ...PACKAGING_MATERIAL_BASE_FEATURES,
  {
    name: 'packaging_form',
    label: 'Вид изделия',
    type: 'SELECT',
    options: [
      'Мешок/пакет',
      'Биг-бэг',
      'Коробка/гофрокороб',
      'Ящик',
      'Плёнка/рулон',
      'Сетка',
      'Бутылка/канистра',
      'Банка/ведро',
      'Бочка/контейнер',
      'Другое'
    ],
    required: false
  }
] satisfies CategoryFeatureSeed[]

const PACKAGING_CONTAINER_FEATURES = [
  ...PACKAGING_MATERIAL_BASE_FEATURES,
  { name: 'capacity', label: 'Вместимость', type: 'NUMBER', units: ['мл', 'л', 'м³'] },
  { name: 'load_capacity', label: 'Допустимая масса', type: 'NUMBER', units: ['кг', 'т'] },
  { name: FEATURE_KEYS.equipmentCondition, label: 'Состояние', type: 'SELECT', options: ['Новое', 'Б/у'] }
] satisfies CategoryFeatureSeed[]

const OTHER_FUEL_FEATURES = [
  { name: 'fuel_type', label: 'Тип/Марка', type: 'TEXT' },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка и форма поставки',
    type: 'MULTI_SELECT',
    options: ['Канистра', 'Бочка', 'Еврокуб (IBC)', 'Автоцистерна (налив)']
  }
] satisfies CategoryFeatureSeed[]

const OTHER_SOLID_FUEL_FEATURES = [
  { name: 'fuel_type', label: 'Тип/Марка', type: 'TEXT' },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка и форма поставки',
    type: 'MULTI_SELECT',
    options: ['Мешки', 'Биг-бэг', 'Сетки', 'Коробка/ящик', 'Навалом/в кузове']
  }
] satisfies CategoryFeatureSeed[]

const OTHER_GOODS_FEATURES = [
  { name: 'material_description', label: 'Материал', type: 'TEXT', filterable: false },
  { name: 'dimensions', label: 'Размеры / Толщина', type: 'TEXT', filterable: false },
  { name: 'manufacturer', label: 'Производитель', type: 'TEXT' }
] satisfies CategoryFeatureSeed[]

const OTHER_WASTE_FEATURES = [
  { name: 'raw_type', label: 'Тип сырья', type: 'TEXT' },
  { name: 'batch_volume', label: 'Объём партии', type: 'NUMBER', units: ['кг', 'т', 'м³'] },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка и форма поставки',
    type: 'MULTI_SELECT',
    options: ['Навалом', 'Биг-бэг', 'Мешки']
  }
] satisfies CategoryFeatureSeed[]

const AGRO_TECHNICAL_FEATURES = [
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка/форма поставки',
    type: 'MULTI_SELECT',
    options: [
      'Биг-бэг',
      'Мешки',
      'Прессованные тюки/рулоны',
      'Коробки/гофрокороба',
      'Вакуумная упаковка/фольга',
      'Навалом/насыпью'
    ]
  }
] satisfies CategoryFeatureSeed[]

const AGRO_BOTANICAL_RAW_FEATURES = [
  {
    name: 'processing_state',
    label: 'Состояние сырья',
    type: 'MULTI_SELECT',
    options: ['Свежесобранное/Свежевыкопанное', 'Высушенное', 'Измельчённое/Резаное', 'Гранулированное/Прессованное']
  },
  ...AGRO_TECHNICAL_FEATURES
] satisfies CategoryFeatureSeed[]

const createAnimalRawFeatures = (treatmentOptions: string[], packagingOptions: string[]): CategoryFeatureSeed[] => [
  {
    name: 'treatment_type',
    label: 'Способ обработки / Состояние',
    type: 'SELECT',
    options: treatmentOptions
  },
  { name: FEATURE_KEYS.packaging, label: 'Упаковка и форма поставки', type: 'MULTI_SELECT', options: packagingOptions }
]

const AGRO_CASING_FEATURES = createAnimalRawFeatures(
  ['Необработанная (сырец)', 'Очищенная', 'В рассоле'],
  ['Бочка/ведро (в рассоле)', 'Вакуумный пакет', 'Пакет/контейнер']
)

const AGRO_HIDE_FEATURES = createAnimalRawFeatures(
  ['Необработанная (сырьё)', 'Мокросоленая', 'Сухосоленая', 'Выделанная'],
  ['Прессованные тюки', 'Пакеты/связки', 'Ящик/коробка']
)
const AGRO_FEATHER_FEATURES = createAnimalRawFeatures(
  ['Необработанное (сырьё)', 'Мытое/очищенное'],
  ['Мешки (ПП/тканевые)', 'Биг-бэг', 'Прессованные тюки']
)
const AGRO_WOOL_FEATURES = createAnimalRawFeatures(
  ['Необработанная (немытая)', 'Мытая/очищенная'],
  ['Мешки (ПП/джут)', 'Биг-бэг', 'Прессованные тюки']
)

const AGRO_SEED_CORE_FEATURES = [
  { name: 'crop', label: 'Культура', type: 'TEXT', required: false },
  { name: 'variety', label: 'Сорт/гибрид', type: 'TEXT' }
] satisfies CategoryFeatureSeed[]

const AGRO_SEED_DETAILS_FEATURES = [
  { name: 'harvest_year', label: 'Год урожая/производства', type: 'NUMBER', unit: 'год' },
  { name: 'germination', label: 'Всхожесть', type: 'NUMBER', unit: '%', min: 0, max: 100 },
  { name: 'purity', label: 'Чистота', type: 'NUMBER', unit: '%', min: 0, max: 100 },
  { name: 'thousand_seed_weight', label: 'Масса 1000 семян', type: 'NUMBER', unit: 'г' },
  { name: 'treated', label: 'Протравлено/обработано', type: 'BOOLEAN' },
  { name: 'certificate', label: 'Есть сертификат', type: 'BOOLEAN' },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка/форма поставки',
    type: 'MULTI_SELECT',
    options: ['Биг-бэг', 'Мешки (бумажные/ПП)', 'Навалом/насыпью', 'Пакеты/фасовка', 'Коробки/гофрокороба']
  },
  { name: 'batch_weight', label: 'Масса/количество партии', type: 'NUMBER', units: ['г', 'кг', 'т', 'шт.'] }
] satisfies CategoryFeatureSeed[]

const AGRO_SEED_FEATURES = [...AGRO_SEED_CORE_FEATURES, ...AGRO_SEED_DETAILS_FEATURES] satisfies CategoryFeatureSeed[]

const AGRO_FIELD_SEED_FEATURES = [
  ...AGRO_SEED_CORE_FEATURES,
  {
    name: 'reproduction',
    label: 'Репродукция/поколение',
    type: 'SELECT',
    options: [
      'Оригинальные семена (ОС)',
      'Элитные семена (ЭС)',
      '1-я репродукция (РС1)',
      '2-я репродукция (РС2)',
      'Массовая репродукция (РСт)'
    ]
  },
  ...AGRO_SEED_DETAILS_FEATURES
] satisfies CategoryFeatureSeed[]

const AGRO_SEEDLING_FEATURES = [
  { name: 'crop', label: 'Культура', type: 'TEXT', required: false },
  { name: 'variety', label: 'Сорт', type: 'TEXT' },
  { name: 'age', label: 'Возраст рассады', type: 'NUMBER', units: ['нед.', 'мес.'] },
  { name: 'height', label: 'Высота', type: 'NUMBER', units: ['см', 'м'] },
  {
    name: 'root_system',
    label: 'Корневая система',
    type: 'SELECT',
    options: ['Открытая', 'В кассете/контейнере']
  },
  { name: 'container_volume', label: 'Объём контейнера', type: 'NUMBER', unit: 'л' },
  {
    name: 'planting_season',
    label: 'Сезон посадки',
    type: 'MULTI_SELECT',
    options: ['Весна', 'Лето', 'Осень']
  },
  { name: 'nursery', label: 'Питомник/производитель', type: 'TEXT' },
  { name: 'certificate', label: 'Есть сертификат', type: 'BOOLEAN' },
  { name: 'quantity', label: 'Количество', type: 'NUMBER', unit: 'шт.', min: 1 }
] satisfies CategoryFeatureSeed[]

const AGRO_MYCELIUM_FEATURES = [
  {
    name: 'product_form',
    label: 'Форма продукта',
    type: 'SELECT',
    options: ['Мицелий', 'Грибной блок'],
    required: false
  },
  { name: 'species', label: 'Вид грибов', type: 'TEXT', required: false },
  { name: 'substrate', label: 'Субстрат', type: 'TEXT', filterable: false },
  { name: 'weight', label: 'Вес', type: 'NUMBER', units: ['г', 'кг'] },
  { name: 'quantity', label: 'Количество', type: 'NUMBER', unit: 'шт.', min: 1 }
] satisfies CategoryFeatureSeed[]

const AGRO_DECORATIVE_PLANTING_FEATURES = [
  {
    name: 'material_type',
    label: 'Тип посадочного материала',
    type: 'SELECT',
    options: ['Семена', 'Рассада', 'Саженцы'],
    required: false
  },
  { name: 'crop', label: 'Культура', type: 'TEXT', required: false },
  { name: 'variety', label: 'Сорт', type: 'TEXT' },
  { name: 'quantity', label: 'Количество', type: 'NUMBER', unit: 'шт.', min: 1 },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка/форма поставки',
    type: 'MULTI_SELECT',
    options: ['Пакет/саше', 'Кассета/лоток', 'Горшок/контейнер', 'Коробка/гофрокороб']
  },
  { name: 'certificate', label: 'Есть сертификат', type: 'BOOLEAN' }
] satisfies CategoryFeatureSeed[]
const AGRO_SAPLING_FEATURES = [
  { name: 'crop', label: 'Культура/порода', type: 'TEXT', required: false },
  { name: 'variety', label: 'Сорт', type: 'TEXT' },
  { name: 'rootstock', label: 'Подвой', type: 'TEXT', filterable: false },
  { name: 'age', label: 'Возраст саженца', type: 'NUMBER', unit: 'год' },
  { name: 'height', label: 'Высота', type: 'NUMBER', units: ['см', 'м'] },
  {
    name: 'root_system',
    label: 'Корневая система',
    type: 'SELECT',
    options: ['Открытая (ОКС)', 'Закрытая, в контейнере (ЗКС)', 'С комом земли'],
    required: false
  },
  { name: 'container_volume', label: 'Объём контейнера', type: 'NUMBER', unit: 'л' },
  {
    name: 'planting_season',
    label: 'Сезон посадки',
    type: 'MULTI_SELECT',
    options: ['Весна', 'Осень', 'Круглый год (в контейнере)']
  },
  { name: 'nursery', label: 'Питомник/производитель', type: 'TEXT' },
  { name: 'certificate', label: 'Есть сортовой/карантинный сертификат', type: 'BOOLEAN' },
  { name: 'quantity', label: 'Количество', type: 'NUMBER', unit: 'шт.', min: 1 }
] satisfies CategoryFeatureSeed[]

const OTHER_DEFAULT_FEATURES = [
  { name: 'usage', label: 'Назначение', type: 'TEXT' },
  { name: 'manufacturer', label: 'Производитель/Бренд', type: 'TEXT' }
] satisfies CategoryFeatureSeed[]

const VET_MED_STANDARD = [
  {
    name: 'animal_type',
    label: 'Вид животных',
    type: 'MULTI_SELECT',
    options: ['КРС', 'Свиньи', 'Овцы, козы', 'Лошади', 'Птица', 'Кролики', 'Пчёлы', 'Рыба', 'Универсальный']
  },
  {
    name: 'form',
    label: 'Форма выпуска',
    type: 'SELECT',
    options: [
      'Раствор для инъекций',
      'Таблетки',
      'Порошок',
      'Суспензия',
      'Гель/Мазь',
      'Капли',
      'Аэрозоль/Спрей',
      'Болюсы',
      'Премикс',
      'Другое'
    ],
    required: false
  },
  { name: 'active_ingredient', label: 'Действующее вещество', type: 'TEXT', required: false },
  { name: 'dosage', label: 'Дозировка/Способ применения', type: 'TEXT', filterable: false },
  { name: 'manufacturer', label: 'Производитель', type: 'TEXT' },
  { name: 'registration_number', label: 'Регистрационный номер', type: 'TEXT', filterable: false },
  { name: 'prescription_required', label: 'Отпускается по рецепту', type: 'BOOLEAN' },
  { name: 'expiry_date', label: 'Срок годности', type: 'TEXT', filterable: false },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка и форма поставки',
    type: 'MULTI_SELECT',
    options: [
      'Бутылка/флакон',
      'Ампула',
      'Блистер',
      'Туба/банка',
      'Пакет/саше',
      'Коробка/гофрокороб',
      'Мешки',
      'Канистра'
    ]
  },
  {
    name: 'package_size',
    label: 'Масса/объём/количество упаковки',
    type: 'NUMBER',
    units: ['мл', 'л', 'г', 'кг', 'шт.']
  }
] satisfies CategoryFeatureSeed[]

const REAL_ESTATE_LAND_FEATURES = [
  // Сознательно минимальный набор полей — по образцу Авито (Недвижимость →
  // Земельные участки) и agroserver.ru: обе площадки НЕ структурируют тип
  // почвы, обременения, инфраструктуру, назначение земли отдельными полями,
  // всё остаётся в свободном описании. Тип использования — короткий список
  // по образцу тега у Авито ("10 сот. (ИЖС)"), а не полный официальный
  // классификатор ВРИ (там 60+ пунктов — избыточно для формы объявления).
  { name: 'area', label: 'Площадь', type: 'NUMBER', units: ['га', 'сотка', 'м²'], required: false },
  {
    name: 'land_use_type',
    label: 'Тип использования',
    type: 'SELECT',
    options: ['ИЖС', 'ЛПХ', 'КФХ', 'Земли сельхозназначения', 'Садоводство/СНТ', 'Прочее']
  },
  { name: 'deal_type', label: 'Тип сделки', type: 'SELECT', options: ['Продажа', 'Аренда'], required: false },
  { name: 'cadastral_number', label: 'Кадастровый номер', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const VET_CONSUMABLES_FEATURES = [
  {
    name: 'item_type',
    label: 'Тип товара',
    type: 'SELECT',
    options: ['Шприцы', 'Иглы', 'Катетеры/Канюли', 'Перевязочные материалы', 'Одноразовые перчатки', 'Другое'],
    required: false
  },
  {
    name: 'animal_type',
    label: 'Вид животных',
    type: 'MULTI_SELECT',
    options: ['КРС', 'Свиньи', 'Овцы, козы', 'Лошади', 'Птица', 'Кролики', 'Пчёлы', 'Рыба', 'Универсальный']
  },
  { name: 'size', label: 'Типоразмер/объём', type: 'TEXT' },
  { name: 'manufacturer', label: 'Производитель', type: 'TEXT' },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка и форма поставки',
    type: 'MULTI_SELECT',
    options: ['Блистер/лоток', 'Набор/упаковка', 'Коробка/гофрокороб']
  },
  { name: 'quantity_per_pack', label: 'Количество в упаковке', type: 'NUMBER', unit: 'шт.' }
] satisfies CategoryFeatureSeed[]

// ── Услуги (F18) ──────────────────────────────────────────────────────
// Таксономия — по образцу agroserver.ru (решение владельца 08.09.2026):
// 27 категорий услуг реального работающего конкурента в этой же нише,
// без сокращений — категория в дереве ничего не стоит держать пустой,
// в отличие от полноценных фич вроде F9/F5/F7, где откладывается целый
// механизм (платежи, сравнение, отклики), а не просто пункт таксономии.
// service_area — везде TEXT и filterable: false: у услуги часто нет
// фиксированной точки (база + радиус выезда), а не готовый адрес, как у
// товара; отдельное структурированное гео-поле с поиском по радиусу
// (по аналогии с F3, но в обратную сторону — не покупатель ищет вокруг
// себя, а нужно найти услуги, покрывающие точку покупателя) решили не
// делать для v1 — свободного текста в характеристике достаточно.

const SERVICE_FIELD_WORK_FEATURES = [
  {
    name: 'work_type',
    label: 'Вид работ',
    type: 'SELECT',
    options: [
      'Вспашка/культивация',
      'Посев',
      'Опрыскивание/внесение СЗР',
      'Внесение удобрений',
      'Уборка урожая',
      'Другое'
    ]
  },
  {
    name: 'equipment',
    label: 'Техника',
    type: 'TEXT',
    placeholder: 'Марка/модель техники, которой оказывается услуга',
    filterable: false
  },
  {
    name: 'service_area',
    label: 'Зона обслуживания',
    type: 'TEXT',
    placeholder: 'Например, Ставропольский край, радиус 150 км',
    filterable: false
  }
] satisfies CategoryFeatureSeed[]

const SERVICE_AERIAL_WORK_FEATURES = [
  {
    name: 'work_type',
    label: 'Вид работ',
    type: 'SELECT',
    options: ['Опрыскивание/внесение СЗР', 'Внесение удобрений']
  },
  ...SERVICE_FIELD_WORK_FEATURES.filter(feature => feature.name !== 'work_type')
] satisfies CategoryFeatureSeed[]

const SERVICE_HARVEST_FEATURES = SERVICE_FIELD_WORK_FEATURES.filter(
  feature => feature.name !== 'work_type'
) satisfies CategoryFeatureSeed[]

const SERVICE_TRANSPORT_FEATURES = [
  { name: 'cargo_type', label: 'Тип груза', type: 'TEXT' },
  {
    name: 'vehicle_type',
    label: 'Тип транспорта',
    type: 'SELECT',
    options: ['Зерновоз', 'Скотовоз', 'Рефрижератор', 'Бортовой/тент', 'Самосвал', 'Другое']
  },
  { name: 'capacity', label: 'Грузоподъёмность', type: 'NUMBER', units: ['кг', 'т'] },
  {
    name: 'service_area',
    label: 'География перевозок',
    type: 'TEXT',
    placeholder: 'Например, ЮФО и СКФО',
    filterable: false
  }
] satisfies CategoryFeatureSeed[]

const SERVICE_RENTAL_FEATURES = [
  { name: 'equipment_type', label: 'Марка/модель техники', type: 'TEXT' },
  { name: 'with_operator', label: 'Условия аренды', type: 'SELECT', options: ['С оператором', 'Без оператора'] },
  { name: 'service_area', label: 'Зона подачи техники', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const SERVICE_REPAIR_FEATURES = [
  { name: 'equipment_type', label: 'Какую технику/оборудование обслуживают', type: 'TEXT' },
  {
    name: 'onsite',
    label: 'Формат работы',
    type: 'SELECT',
    options: ['Выезд к клиенту', 'Только в сервисе', 'Выезд и в сервисе']
  },
  { name: 'service_area', label: 'Зона выезда', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const SERVICE_STORAGE_FEATURES = [
  {
    name: 'storage_type',
    label: 'Тип хранения',
    type: 'SELECT',
    options: ['Элеватор/зерносклад', 'Овощехранилище', 'Холодильный склад', 'Открытая площадка', 'Универсальный склад']
  },
  { name: 'capacity', label: 'Вместимость', type: 'NUMBER', units: ['т', 'м³'] },
  { name: 'service_area', label: 'Расположение склада', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const SERVICE_PROCESSING_FEATURES = [
  { name: 'raw_material', label: 'Сырьё/продукция', type: 'TEXT' },
  { name: 'min_batch', label: 'Минимальный объём партии', type: 'NUMBER', units: ['кг', 'т'] },
  { name: 'service_area', label: 'Зона обслуживания', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const SERVICE_SLAUGHTER_FEATURES = [
  { name: 'raw_material', label: 'Сырьё/продукция', type: 'TEXT' },
  { name: 'min_batch', label: 'Минимальное количество животных', type: 'NUMBER', unit: 'гол.' },
  { name: 'service_area', label: 'Зона обслуживания', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const SERVICE_CONSULTING_FEATURES = [
  { name: 'specialization', label: 'Специализация', type: 'TEXT' },
  {
    name: 'onsite',
    label: 'Формат работы',
    type: 'SELECT',
    options: ['Выезд', 'Дистанционно', 'Выезд и дистанционно']
  },
  { name: 'service_area', label: 'Зона обслуживания', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const SERVICE_INVESTMENT_FEATURES = SERVICE_CONSULTING_FEATURES.filter(
  feature => feature.name !== 'onsite'
) satisfies CategoryFeatureSeed[]

const SERVICE_CONSTRUCTION_FEATURES = [
  { name: 'object_type', label: 'Тип объекта', type: 'TEXT', placeholder: 'Например, элеватор, теплица, ангар' },
  { name: 'service_area', label: 'Зона обслуживания', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const SERVICE_SANITATION_FEATURES = [
  { name: 'object_type', label: 'Что обрабатывают', type: 'TEXT', placeholder: 'Например, склад, ферма, техника' },
  { name: 'service_area', label: 'Зона выезда', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const SERVICE_TOURISM_FEATURES = [
  {
    name: 'format',
    label: 'Формат',
    type: 'TEXT',
    placeholder: 'Например, экскурсии, проживание, дегустации',
    filterable: false
  },
  { name: 'service_area', label: 'Расположение', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const SERVICE_SEEDLING_FEATURES = [
  { name: 'crop_type', label: 'Культура', type: 'TEXT' },
  { name: 'service_area', label: 'Зона обслуживания', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const SERVICE_SEED_PREP_FEATURES = [
  {
    name: 'prep_type',
    label: 'Вид подготовки',
    type: 'SELECT',
    options: ['Протравливание', 'Калибровка', 'Инкрустация/дражирование', 'Комплексная подготовка']
  },
  { name: 'service_area', label: 'Зона обслуживания', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const SERVICE_ANIMAL_KEEPING_FEATURES = [
  {
    name: 'animal_type',
    label: 'Вид животных',
    type: 'MULTI_SELECT',
    options: ['КРС', 'Свиньи', 'Овцы, козы', 'Лошади', 'Птица', 'Кролики', 'Пчёлы', 'Рыба', 'Универсальный']
  },
  { name: 'service_area', label: 'Расположение', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const SERVICE_WASTE_FEATURES = [
  { name: 'waste_type', label: 'Тип отходов', type: 'TEXT' },
  { name: 'service_area', label: 'Зона обслуживания', type: 'TEXT', filterable: false }
] satisfies CategoryFeatureSeed[]

const FOOD_INGREDIENTS = [
  { name: 'manufacturer', label: 'Производитель', type: 'TEXT' },
  {
    name: 'form',
    label: 'Форма выпуска',
    type: 'SELECT',
    options: ['Порошок', 'Гранулы', 'Жидкость', 'Паста', 'Гель']
  },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка',
    type: 'MULTI_SELECT',
    options: ['Пакет', 'Мешок', 'Коробка', 'Банка', 'Бутылка', 'Канистра', 'Ведро', 'Бочка']
  },
  { name: 'package_size', label: 'Масса или объём упаковки', type: 'NUMBER', units: ['кг', 'г', 'л', 'мл'] }
] satisfies CategoryFeatureSeed[]

const FOOD_LIQUID = [
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка',
    type: 'MULTI_SELECT',
    options: ['Бутылка', 'Канистра', 'Бочка', 'Еврокуб (IBC)', 'Наливом']
  },
  { name: 'package_volume', label: 'Объём упаковки', type: 'NUMBER', units: ['л', 'мл'] }
] satisfies CategoryFeatureSeed[]

const PLANTING_STOCK = [
  { name: 'variety', label: 'Сорт', type: 'TEXT' },
  { name: 'caliber', label: 'Калибр/размер', type: 'NUMBER', units: ['мм'] },
  {
    name: FEATURE_KEYS.packaging,
    label: 'Упаковка',
    type: 'MULTI_SELECT',
    options: ['Сетка', 'Мешок', 'Ящик', 'Коробка', 'Биг-бэг', 'Насыпью']
  },
  { name: 'package_weight', label: 'Масса упаковки', type: 'NUMBER', units: ['кг', 'г', 'т'] }
] satisfies CategoryFeatureSeed[]

const CATEGORY_TREE = [
  {
    name: 'Агрохимия',
    id: 'cat_0jo0tv4',
    iconId: 'FlaskConical',
    children: [
      {
        name: 'Торф и субстраты для выращивания',
        id: 'cat_growing_media',
        priceUnits: ['M3', 'KG', 'ITEM'],
        categoryFeatures: [
          {
            name: 'soil_type',
            label: 'Вид субстрата',
            type: 'SELECT',
            options: [
              'Торф верховой',
              'Торф низинный',
              'Кокосовый субстрат',
              'Перлит',
              'Вермикулит',
              'Минеральная вата',
              'Другое'
            ]
          },
          ...AGRO_SOIL_FEATURES.filter(feature => feature.name !== 'soil_type')
        ],
        aliases: ['Торф', 'Кокосовый субстрат', 'Перлит', 'Вермикулит', 'Минеральная вата для гидропоники']
      },
      {
        name: 'Биопрепараты',
        id: 'cat_0hcxiwr',
        children: [],
        priceUnits: ['KG', 'LITER', 'ITEM'],
        categoryFeatures: AGRO_CHEM_STANDARD
      },
      {
        name: 'Грунты',
        id: 'cat_11h0ntu',
        children: [],
        priceUnits: ['KG', 'M3', 'ITEM'],
        categoryFeatures: AGRO_SOIL_FEATURES
      },
      {
        name: 'Микроудобрения',
        id: 'cat_1dmwsqf',
        children: [],
        priceUnits: ['KG', 'LITER', 'ITEM'],
        categoryFeatures: AGRO_CHEM_STANDARD
      },
      {
        name: 'Минеральные удобрения',
        id: 'cat_06jcd9j',
        children: [],
        priceUnits: ['KG', 'LITER', 'ITEM'],
        categoryFeatures: AGRO_CHEM_NPK_FEATURES
      },
      {
        name: 'Моющие и дезинфицирующие средства',
        id: 'cat_134mucl',
        children: [],
        priceUnits: ['LITER', 'KG', 'ITEM'],
        categoryFeatures: AGRO_CLEAN_FEATURES
      },
      {
        name: 'Органические удобрения',
        id: 'cat_1hrek7v',
        children: [],
        priceUnits: ['KG', 'LITER', 'ITEM'],
        categoryFeatures: AGRO_CHEM_STANDARD
      },
      {
        name: 'Органоминеральные удобрения',
        id: 'cat_0070v9p',
        children: [],
        priceUnits: ['KG', 'LITER', 'ITEM'],
        categoryFeatures: AGRO_CHEM_NPK_FEATURES
      },
      {
        name: 'Регуляторы роста',
        id: 'cat_0inw257',
        children: [],
        priceUnits: ['KG', 'LITER', 'ITEM'],
        categoryFeatures: AGRO_CHEM_PROTECTION
      },
      {
        name: 'Дезинсекция и дератизация',
        id: 'cat_0mx0jqn',
        children: [],
        priceUnits: ['KG', 'LITER', 'ITEM'],
        categoryFeatures: AGRO_CHEM_PROTECTION
      },
      {
        name: 'Средства защиты растений',
        id: 'cat_0jjjycq',
        children: [],
        priceUnits: ['KG', 'LITER', 'ITEM'],
        categoryFeatures: AGRO_CHEM_PROTECTION
      }
    ]
  },
  {
    name: 'С/х животные и птица',
    id: 'cat_157gz92',
    aliases: ['Сельскохозяйственные животные, птица и аквакультура', 'Сельхозживотные'],
    iconId: 'Bird',
    children: [
      {
        name: 'Крупный рогатый скот (КРС)',
        id: 'cat_0v9u8md',
        children: [],
        priceUnits: ['HEAD', 'ITEM'],
        categoryFeatures: ANIMAL_CATTLE_FEATURES
      },
      {
        name: 'Свиньи',
        id: 'cat_1ir8arw',
        children: [],
        priceUnits: ['HEAD', 'ITEM'],
        categoryFeatures: ANIMAL_PIG_FEATURES
      },
      {
        name: 'Овцы и бараны',
        id: 'cat_085p4hk',
        children: [],
        priceUnits: ['HEAD', 'ITEM'],
        categoryFeatures: ANIMAL_RUMINANT_FEATURES
      },
      {
        name: 'Козы',
        id: 'cat_1iv91fq',
        children: [],
        priceUnits: ['HEAD', 'ITEM'],
        categoryFeatures: ANIMAL_RUMINANT_FEATURES
      },
      {
        name: 'Лошади',
        id: 'cat_08jlumt',
        children: [],
        priceUnits: ['HEAD', 'ITEM'],
        categoryFeatures: ANIMAL_HORSE_FEATURES
      },
      {
        name: 'Сельхозптица',
        id: 'cat_1cf6mzs',
        children: [],
        priceUnits: ['HEAD', 'ITEM'],
        categoryFeatures: POULTRY_FEATURES
      },
      {
        name: 'Кролики',
        id: 'cat_1rlh4fd',
        children: [],
        priceUnits: ['HEAD', 'ITEM'],
        categoryFeatures: ANIMAL_RABBIT_FEATURES
      },
      {
        name: 'Пчёлы, пчелосемьи и пчеломатки',
        id: 'cat_1jwshhn',
        aliases: ['Пчеловодство', 'Пчелопакеты', 'Пчеломатки'],
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: BEES_FEATURES
      },
      {
        name: 'Рыбопосадочный материал и малёк',
        id: 'cat_11uo9em',
        children: [],
        priceUnits: ['ITEM', 'KG'],
        categoryFeatures: FISH_FEATURES
      },
      {
        name: 'Другие сельскохозяйственные животные',
        id: 'cat_026yvmi',
        aliases: ['Другие с/х животные'],
        children: [],
        priceUnits: ['HEAD', 'ITEM'],
        categoryFeatures: ANIMAL_FEATURES
      }
    ]
  },
  {
    name: 'Ветеринария',
    id: 'cat_1rb9vs9',
    aliases: ['Ветпрепараты', 'Ветеринарные препараты', 'Зоотовары'],
    iconId: 'Syringe',
    children: [
      {
        name: 'Вакцины',
        id: 'cat_1ns3f59',
        children: [],
        priceUnits: ['ITEM', 'DOSE', 'KG', 'LITER'],
        categoryFeatures: VET_MED_STANDARD
      },
      {
        name: 'Антибиотики и противомикробные препараты',
        id: 'cat_1ohcyxo',
        children: [],
        priceUnits: ['ITEM', 'DOSE', 'KG', 'LITER'],
        categoryFeatures: VET_MED_STANDARD
      },
      {
        name: 'Антипаразитарные средства',
        id: 'cat_0ep3uii',
        children: [],
        priceUnits: ['ITEM', 'DOSE', 'KG', 'LITER'],
        categoryFeatures: VET_MED_STANDARD
      },
      {
        name: 'Витамины, минералы и лечебные добавки',
        id: 'cat_072wci4',
        children: [],
        priceUnits: ['ITEM', 'DOSE', 'KG', 'LITER'],
        categoryFeatures: VET_MED_STANDARD
      },
      {
        name: 'Гормональные и репродуктивные препараты',
        id: 'cat_1yuqgbv',
        children: [],
        priceUnits: ['ITEM', 'DOSE', 'KG', 'LITER'],
        categoryFeatures: VET_MED_STANDARD
      },
      {
        name: 'Обезболивающие и противовоспалительные',
        id: 'cat_0tozcu1',
        children: [],
        priceUnits: ['ITEM', 'DOSE', 'KG', 'LITER'],
        categoryFeatures: VET_MED_STANDARD
      },
      {
        name: 'Дезинфицирующие средства для животноводческих помещений',
        id: 'cat_1br1ual',
        children: [],
        priceUnits: ['LITER', 'KG', 'ITEM'],
        categoryFeatures: AGRO_CLEAN_FEATURES
      },
      {
        name: 'Инфузионные растворы и препараты для инъекций',
        id: 'cat_1ed4ocz',
        children: [],
        priceUnits: ['ITEM', 'DOSE', 'KG', 'LITER'],
        categoryFeatures: VET_MED_STANDARD
      },
      {
        name: 'Расходные материалы',
        id: 'cat_0gbvkad',
        aliases: ['Ветеринарные расходные материалы'],
        children: [],
        priceUnits: ['ITEM', 'BAG'],
        categoryFeatures: VET_CONSUMABLES_FEATURES
      },
      {
        name: 'Прочие ветпрепараты',
        id: 'cat_0ya7zj7',
        children: [],
        priceUnits: ['ITEM', 'DOSE', 'KG', 'LITER'],
        categoryFeatures: VET_MED_STANDARD
      }
    ]
  },
  {
    name: 'Корма и компоненты',
    id: 'cat_16k707o',
    aliases: ['Корма и кормовые компоненты', 'Корма для животных'],
    iconId: 'Wheat',
    children: [
      {
        name: 'Готовые корма и комбикорма',
        id: 'cat_0mlwoim',
        children: [
          {
            name: 'Комбикорма, зерносмеси',
            id: 'cat_09ifvxj',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG'],
            categoryFeatures: FEED_HIGH_PROTEIN
          },
          {
            name: 'Корма для рыб',
            id: 'cat_11bu5s2',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG'],
            categoryFeatures: FEED_HIGH_PROTEIN
          },
          {
            name: 'Корма для кошек и собак',
            id: 'cat_117k4fl',
            aliases: ['Корма для кошек, собак'],
            children: [],
            priceUnits: ['ITEM', 'KG'],
            categoryFeatures: ANIMAL_FEED_EXTENDED
          },
          {
            name: 'Корма экструдированные',
            id: 'cat_01prdg7',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG'],
            categoryFeatures: FEED_HIGH_PROTEIN
          },
          {
            name: 'Жидкие корма',
            id: 'cat_1q6sgf3',
            children: [],
            priceUnits: ['LITER', 'TON'],
            categoryFeatures: FEED_LIQUID_FEATURES
          },
          {
            name: 'Заменители цельного молока',
            id: 'cat_0zyqqke',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG'],
            categoryFeatures: FEED_HIGH_PROTEIN
          }
        ]
      },
      {
        name: 'Кормовое сырьё',
        id: 'cat_17jgwuw',
        children: [
          {
            name: 'Барда, пивная дробина',
            id: 'cat_14t1224',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG'],
            categoryFeatures: FEED_HIGH_PROTEIN
          },
          {
            name: 'Жмых, шрот, жом, патока',
            id: 'cat_0duhpr9',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG'],
            categoryFeatures: FEED_HIGH_PROTEIN
          },
          {
            name: 'Зерно фуражное',
            id: 'cat_1x4xjf6',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG'],
            categoryFeatures: FEED_HIGH_PROTEIN
          },
          {
            name: 'Отруби',
            id: 'cat_0f6lqia',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG'],
            categoryFeatures: FEED_HIGH_PROTEIN
          },
          {
            name: 'Сено, солома, силос',
            id: 'cat_143qdak',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: FEED_BULK_FEATURES
          },
          {
            name: 'Кормовые корнеплоды',
            id: 'cat_1pcg4ux',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: FEED_BULK_FEATURES
          },
          {
            name: 'Некондиционные продукты на корм',
            id: 'cat_1qg7msh',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG'],
            categoryFeatures: FEED_HIGH_PROTEIN
          }
        ]
      },
      {
        name: 'Белковые и минеральные компоненты',
        id: 'cat_13rm8mq',
        children: [
          {
            name: 'Мука мясокостная',
            id: 'cat_1z009fa',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG'],
            categoryFeatures: FEED_HIGH_PROTEIN
          },
          {
            name: 'Мука кровяная',
            id: 'cat_1lrofi2',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG'],
            categoryFeatures: FEED_HIGH_PROTEIN
          },
          {
            name: 'Мука мясная',
            id: 'cat_1xl6lxz',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG'],
            categoryFeatures: FEED_HIGH_PROTEIN
          },
          {
            name: 'Мука перьевая',
            id: 'cat_1yq33bb',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG'],
            categoryFeatures: FEED_HIGH_PROTEIN
          },
          {
            name: 'Мука рыбная',
            id: 'cat_10pqfdj',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG'],
            categoryFeatures: FEED_HIGH_PROTEIN
          },
          {
            name: 'Мука травяная',
            id: 'cat_1p0fsng',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG'],
            categoryFeatures: FEED_HIGH_PROTEIN
          },
          {
            name: 'Кормовые дрожжи',
            id: 'cat_09ppzhy',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG'],
            categoryFeatures: FEED_HIGH_PROTEIN
          },
          {
            name: 'Соль кормовая',
            id: 'cat_1lr8gh5',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: FEED_ADDITIVES
          }
        ]
      },
      {
        name: 'Добавки, премиксы и пробиотики',
        id: 'cat_1efebmd',
        children: [
          {
            name: 'Кормовые добавки',
            id: 'cat_1wltahs',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: FEED_ADDITIVES
          },
          {
            name: 'Ингредиенты для кормов',
            id: 'cat_1xb66p1',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: FEED_ADDITIVES
          },
          {
            name: 'Пробиотики',
            id: 'cat_0arml3x',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: FEED_ADDITIVES
          }
        ]
      },
      {
        name: 'Силосование и консервация кормов',
        id: 'cat_12jo06z',
        children: [
          {
            name: 'Средства для силосования',
            id: 'cat_1btmuyl',
            aliases: ['Для силосования'],
            children: [],
            priceUnits: ['LITER', 'KG', 'ITEM'],
            categoryFeatures: ENSILAGE_FEATURES
          }
        ]
      },
      {
        name: 'Прочие корма',
        id: 'cat_02cax95',
        children: [],
        priceUnits: ['KG', 'TON', 'BAG'],
        categoryFeatures: FEED_HIGH_PROTEIN
      }
    ]
  },
  {
    name: 'Оборудование',
    id: 'cat_0x5sbm5',
    iconId: 'Wrench',
    children: [
      {
        name: 'Зерноперерабатывающее оборудование',
        id: 'cat_0x86zdo',
        children: [
          {
            name: 'Зерноочистительное оборудование',
            id: 'cat_1267uqj',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Зернопогрузчики, зернометатели',
            id: 'cat_10krk0k',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Зерносушильное оборудование (зерносушилки)',
            id: 'cat_0elmm51',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Зернотранспортное оборудование',
            id: 'cat_0ui9gha',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Мукомольно-крупяное оборудование',
            id: 'cat_1mbj7xv',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Оборудование для анализа качества зерна',
            id: 'cat_0dng2e9',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Оборудование для хранения зерна',
            id: 'cat_0gzuj5c',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Прочее оборудование',
            id: 'cat_1jz7zio',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          }
        ]
      },
      {
        name: 'Компрессорное и насосное оборудование',
        id: 'cat_01kjjy8',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: EQUIP_BASE
      },
      {
        name: 'Мясоперерабатывающее оборудование',
        id: 'cat_0tav5xh',
        children: [
          { name: 'Блокорезки', id: 'cat_0y1qast', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
          { name: 'Волчки', id: 'cat_01slc9x', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
          {
            name: 'Запчасти и расходные материалы',
            id: 'cat_0eih9mn',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_PARTS
          },
          { name: 'Инъекторы', id: 'cat_1g91g7y', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
          {
            name: 'Клипсаторы, перекрутчики',
            id: 'cat_1ydvho6',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Коптильни, термокамеры, рамы',
            id: 'cat_1uc0x7u',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Котлетные автоматы',
            id: 'cat_0w4cuil',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          { name: 'Куттеры', id: 'cat_0xqgnvw', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
          {
            name: 'Линии для разделки птицы',
            id: 'cat_1bgvfo0',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Льдогенераторы',
            id: 'cat_17yyow7',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          { name: 'Массажеры', id: 'cat_1d4v36l', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
          {
            name: 'Машины для нарезки',
            id: 'cat_1b0lihu',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Модульные мясные цеха и мини-заводы',
            id: 'cat_1l1k0gz',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          { name: 'Мясорубки', id: 'cat_1d4355v', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
          {
            name: 'Для обработки субпродуктов',
            id: 'cat_194lfiq',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Оборудование для убоя',
            id: 'cat_06w3w5i',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Пельменные аппараты',
            id: 'cat_0h1ffrc',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Пилы для разделки мяса',
            id: 'cat_05z4pkp',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Подвесные пути, подъемники',
            id: 'cat_07m0ruc',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Пресса механической обвалки',
            id: 'cat_1sexpcc',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Прочее мясное оборудование',
            id: 'cat_1a7nuhh',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Станки для заточки ножей',
            id: 'cat_0kbjl9i',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          { name: 'Тендерайзеры', id: 'cat_1sd6hae', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
          { name: 'Фаршемешалки', id: 'cat_1dud0mi', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
          {
            name: 'Шкуросъемные машины',
            id: 'cat_07v3byp',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          { name: 'Шпигорезки', id: 'cat_0s43lgl', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE }
        ]
      },
      {
        name: 'Для животноводства',
        id: 'cat_0uz0tc7',
        children: [
          {
            name: 'Весы для взвешивания животных',
            id: 'cat_1191s81',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Ветеринарное оборудование',
            id: 'cat_1ftnokg',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Доильное оборудование',
            id: 'cat_1alnvl2',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Домики и загоны для телят',
            id: 'cat_11ts7p2',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Клеточное оборудование',
            id: 'cat_03bes0m',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Климатическое оборудование',
            id: 'cat_0vtvho0',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Машинки для стрижки животных',
            id: 'cat_1k5p77u',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Навозоуборочное оборудование',
            id: 'cat_02tyi9c',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для кормления и поения',
            id: 'cat_11jlvst',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Стойловое оборудование',
            id: 'cat_0c2hm81',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Электропастухи',
            id: 'cat_0e9ofo8',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          }
        ]
      },
      {
        name: 'Для молочной промышленности',
        id: 'cat_0ycv4g4',
        children: [
          {
            name: 'Емкости для приемки и хранения',
            id: 'cat_07upmmt',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          { name: 'Заквасочники', id: 'cat_189rqva', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
          {
            name: 'Запчасти и комплектующие',
            id: 'cat_0bl67li',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_PARTS
          },
          {
            name: 'Модульные молочные заводы',
            id: 'cat_0y05s1q',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Насосы пищевые молочные',
            id: 'cat_18vyzj0',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для производства сгущенного молока',
            id: 'cat_1dt8ytu',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для производства сливочного масла и спредов',
            id: 'cat_1anp28z',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для производства сухого молока',
            id: 'cat_1uw6sz0',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для производства сыра',
            id: 'cat_11ynejx',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для производства творога',
            id: 'cat_0ey4jas',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Пастеризаторы и охладители',
            id: 'cat_0a8y9i9',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Прочее молокоперерабатывающее оборудование',
            id: 'cat_10f1jhx',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          }
        ]
      },
      {
        name: 'Для переработки овощей, фруктов, ягод',
        id: 'cat_1erlpm1',
        children: [
          {
            name: 'Линии для предпродажной подготовки',
            id: 'cat_18ge3po',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для варки, выпаривания, бланширования',
            id: 'cat_1hqghlm',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Оборудование для консервирования',
            id: 'cat_1utns82',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для мойки и подготовки',
            id: 'cat_17g4c08',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для производства паст, соков, пюре',
            id: 'cat_1ogpl89',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для производства сахара',
            id: 'cat_0fxxpa8',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для разделки, нарезки, шинковки',
            id: 'cat_034m69i',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          { name: 'Для сушки', id: 'cat_1py0jwb', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
          {
            name: 'Протирочные машины',
            id: 'cat_16ltrb4',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Прочее оборудование',
            id: 'cat_0rhhrtt',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Сортировщики и калибровщики',
            id: 'cat_0zu5fza',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Столы переборочные',
            id: 'cat_182p1as',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          }
        ]
      },
      {
        name: 'Для производства кормов',
        id: 'cat_1ycnt1w',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: EQUIP_BASE
      },
      {
        name: 'Для производства продуктов питания',
        id: 'cat_0ktt4hr',
        children: [
          {
            name: 'Варочно-жарочное оборудование',
            id: 'cat_0fs9lsp',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для консервирования продуктов',
            id: 'cat_11hr5jk',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для масложирового производства',
            id: 'cat_1rhv2yj',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для переработки рыбы и морепродуктов',
            id: 'cat_0eb709l',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для переработки яиц',
            id: 'cat_0odmz9w',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для производства безалкогольных напитков',
            id: 'cat_1mp7g8x',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для производства готовых завтраков, чипсов, снеков',
            id: 'cat_0kqwsxu',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для производства соусов, майонеза, кетчупов',
            id: 'cat_0wlyeyf',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для производства чая',
            id: 'cat_0du9n3i',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'По переработке зерновых продуктов',
            id: 'cat_16j86si',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'По переработке орехов, семечек',
            id: 'cat_0njy3v4',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          }
        ]
      },
      {
        name: 'Для растениеводства',
        id: 'cat_0c53ce6',
        children: [
          {
            name: 'Климатические шкафы',
            id: 'cat_0nyy37c',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Лабораторное оборудование',
            id: 'cat_03ktlcu',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Машины семяочистительные',
            id: 'cat_02jwrte',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для гидропоники',
            id: 'cat_0xdrt3j',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для грибоводства',
            id: 'cat_1184h15',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для контроля окружающей среды',
            id: 'cat_1xmfsme',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для полива и орошения',
            id: 'cat_1nbzrfh',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для приготовления растворов удобрений',
            id: 'cat_1b636p0',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для садоводства',
            id: 'cat_0bqr2ii',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для цветоводства',
            id: 'cat_0iub1be',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Посадочное оборудование',
            id: 'cat_0iuv3rx',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Протравливатели семян',
            id: 'cat_0l4y9fa',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          { name: 'Теплицы', id: 'cat_1g26x1i', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE }
        ]
      },
      {
        name: 'Хлебопекарное и кондитерское оборудование',
        id: 'cat_12s9vc7',
        children: [
          {
            name: 'Глазировочные, дражировочные машины',
            id: 'cat_1fh5hzy',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Дозаторы начинок, шприцы, депозиторы',
            id: 'cat_0krmpy0',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Запчасти для оборудования',
            id: 'cat_0mfcatl',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_PARTS
          },
          {
            name: 'Миксеры, кремовзбивальные машины',
            id: 'cat_1x93cct',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Мукопросеиватели',
            id: 'cat_0agu2j9',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Для производства макаронных изделий',
            id: 'cat_0cwgfo0',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Отсадочные машины',
            id: 'cat_08k2y1g',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Печи хлебопекарные',
            id: 'cat_179b77p',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Прочее оборудование',
            id: 'cat_12w7jpn',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Тестоделительные машины',
            id: 'cat_0oxatmy',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Тестозакаточные, формующие машины',
            id: 'cat_1u71jrb',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Тестомесильные машины',
            id: 'cat_1x3aisl',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Тестоокруглительные машины',
            id: 'cat_0lcz0eh',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Тестораскатывающие машины',
            id: 'cat_1q6vhr7',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          }
        ]
      },
      {
        name: 'Весоизмерительное',
        id: 'cat_1sg54nb',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: EQUIP_BASE
      },
      { name: 'Емкостное', id: 'cat_0dgu93v', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
      {
        name: 'Моечное и санитарно-гигиеническое',
        id: 'cat_1878n6b',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: EQUIP_BASE
      },
      {
        name: 'Для переработки с/х отходов',
        id: 'cat_0shylhr',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: EQUIP_BASE
      },
      { name: 'Для птицеводства', id: 'cat_1kh028g', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
      {
        name: 'Для пчеловодства',
        id: 'cat_19kor32',
        children: [
          {
            name: 'Ульи и комплектующие',
            id: 'cat_1qktnpu',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: OTHER_GOODS_FEATURES
          },
          {
            name: 'Медогонки и оборудование для переработки мёда',
            id: 'cat_1h00i18',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          },
          {
            name: 'Прочее оборудование',
            id: 'cat_13jzr1i',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: EQUIP_BASE
          }
        ]
      },
      { name: 'Для рыбоводства', id: 'cat_0bjuehy', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
      {
        name: 'Для складов и хранилищ',
        id: 'cat_0vq6l83',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: EQUIP_BASE
      },
      { name: 'Сушильное', id: 'cat_1qiw8t4', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
      { name: 'Холодильное', id: 'cat_1ra8dd6', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
      {
        name: 'Маркировочное и этикетировочное оборудование',
        id: 'cat_1sr462l',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: EQUIP_BASE
      },
      {
        name: 'Оборудование для производства упаковки',
        id: 'cat_1aoame0',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: EQUIP_BASE
      },
      {
        name: 'Упаковочное и фасовочное оборудование',
        id: 'cat_1wez252',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: EQUIP_BASE
      }
    ]
  },
  {
    name: 'Продукты переработки',
    id: 'cat_0o7ofkm',
    iconId: 'Factory',
    children: [
      {
        name: 'Пищевые ингредиенты и добавки',
        id: 'cat_food_ingredients',
        children: [
          {
            name: 'Пищевые добавки',
            id: 'cat_food_additives',
            priceUnits: ['KG', 'LITER', 'TON', 'ITEM'],
            categoryFeatures: [
              ...FOOD_INGREDIENTS,
              {
                name: 'additive_purpose',
                label: 'Назначение',
                type: 'MULTI_SELECT',
                options: [
                  'Загуститель',
                  'Стабилизатор',
                  'Эмульгатор',
                  'Консервант',
                  'Подсластитель',
                  'Регулятор кислотности',
                  'Антиокислитель',
                  'Разрыхлитель',
                  'Усилитель вкуса',
                  'Другое'
                ]
              }
            ],
            aliases: [
              'Пектин',
              'Агар-агар',
              'Пищевые стабилизаторы',
              'Пищевые эмульгаторы',
              'Пищевые консерванты',
              'Подсластители'
            ]
          },
          {
            name: 'Ароматизаторы и пищевые красители',
            id: 'cat_food_flavors',
            priceUnits: ['KG', 'LITER', 'TON', 'ITEM'],
            categoryFeatures: FOOD_INGREDIENTS,
            aliases: ['Пищевые ароматизаторы', 'Пищевые красители', 'Краситель пищевой']
          },
          {
            name: 'Закваски, культуры и пищевые дрожжи',
            id: 'cat_food_cultures',
            priceUnits: ['KG', 'LITER', 'TON', 'ITEM'],
            categoryFeatures: FOOD_INGREDIENTS,
            aliases: ['Закваски', 'Молочные закваски', 'Пищевые дрожжи', 'Хлебопекарные дрожжи']
          },
          {
            name: 'Ферменты и технологические вспомогательные средства',
            id: 'cat_food_enzymes',
            priceUnits: ['KG', 'LITER', 'TON', 'ITEM'],
            categoryFeatures: FOOD_INGREDIENTS,
            aliases: ['Пищевые ферменты', 'Сычужный фермент', 'Осветлители для напитков']
          },
          {
            name: 'Пищевые белки, желатин и клетчатка',
            id: 'cat_food_proteins',
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: FOOD_INGREDIENTS,
            aliases: ['Желатин', 'Пищевой желатин', 'Пшеничная клейковина', 'Пищевые волокна', 'Пищевая клетчатка']
          }
        ]
      },
      {
        name: 'Растительные масла',
        id: 'cat_plant_oils',
        priceUnits: ['LITER', 'KG', 'TON', 'ITEM'],
        categoryFeatures: FOOD_LIQUID,
        aliases: ['Подсолнечное масло', 'Оливковое масло', 'Рапсовое масло', 'Льняное масло']
      },
      {
        name: 'Пищевая соль',
        id: 'cat_food_salt',
        priceUnits: ['KG', 'TON', 'ITEM'],
        categoryFeatures: FOOD_GROCERY,
        aliases: ['Поваренная соль', 'Йодированная соль', 'Соль пищевая']
      },
      {
        name: 'Уксус',
        id: 'cat_vinegar',
        priceUnits: ['LITER', 'ITEM'],
        categoryFeatures: FOOD_LIQUID,
        aliases: ['Столовый уксус', 'Яблочный уксус']
      },
      {
        name: 'Замороженные овощи и фрукты',
        id: 'cat_0x8n8vv',
        children: [],
        priceUnits: ['KG', 'TON', 'ITEM'],
        categoryFeatures: FOOD_BASE
      },
      {
        name: 'Консервированные продукты',
        id: 'cat_18kkn2q',
        children: [
          {
            name: 'Грибы солёные, солено-отварные, маринованные',
            id: 'cat_0wt0wvk',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: FOOD_CANNED
          },
          {
            name: 'Консервы молочные',
            id: 'cat_1dkw97f',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: FOOD_CANNED
          },
          {
            name: 'Консервы мясные',
            id: 'cat_0zlshpz',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: FOOD_CANNED
          },
          {
            name: 'Консервы мясорастительные',
            id: 'cat_1co2low',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: FOOD_CANNED
          },
          {
            name: 'Консервы овощные, соления, квашения',
            id: 'cat_0brh0fo',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: FOOD_CANNED
          },
          {
            name: 'Консервы рыбные',
            id: 'cat_0of1v0n',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: FOOD_CANNED
          },
          {
            name: 'Консервы фруктово-ягодные',
            id: 'cat_11q3g5j',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: FOOD_CANNED
          }
        ]
      },
      {
        name: 'Крупы и бобовые',
        id: 'cat_0r4735v',
        children: [
          {
            name: 'Булгур, кускус',
            id: 'cat_18tizcm',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Горох сушеный (целый, колотый)',
            id: 'cat_087tdjx',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Крупа гречневая',
            id: 'cat_0s0ief1',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Крупа киноа',
            id: 'cat_0v7zcm6',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Крупа кукурузная',
            id: 'cat_1szm2cr',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Крупа манная',
            id: 'cat_0iggkc0',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Крупа овсяная',
            id: 'cat_0lono8j',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Крупа перловая',
            id: 'cat_1kv4x1v',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Крупа полбяная',
            id: 'cat_1xoh8pf',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Крупа пшеничная',
            id: 'cat_1tgp0pb',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Крупа пшенная',
            id: 'cat_1hc3150',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Крупа рисовая',
            id: 'cat_0fmctmz',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Крупа ячневая',
            id: 'cat_07w3fse',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Хлопья овсяные и зерновые',
            id: 'cat_055rfhx',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Прочие бобовые (чечевица, фасоль, нут, маш)',
            id: 'cat_0051qg3',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          }
        ]
      },
      {
        name: 'Масложировая продукция',
        id: 'cat_1ht4nyi',
        children: [],
        priceUnits: ['ITEM', 'KG'],
        categoryFeatures: FOOD_READY
      },
      {
        name: 'Молочные продукты',
        id: 'cat_1f8acr3',
        children: [
          {
            name: 'Йогурт',
            id: 'cat_06foxzk',
            children: [],
            priceUnits: ['LITER', 'KG', 'ITEM'],
            categoryFeatures: FOOD_DAIRY
          },
          {
            name: 'Кефир',
            id: 'cat_0drchyi',
            children: [],
            priceUnits: ['LITER', 'KG', 'ITEM'],
            categoryFeatures: FOOD_DAIRY
          },
          {
            name: 'Кумыс',
            id: 'cat_1y1qsok',
            children: [],
            priceUnits: ['LITER', 'KG', 'ITEM'],
            categoryFeatures: FOOD_DAIRY
          },
          {
            name: 'Кисломолочные продукты',
            id: 'cat_0b5yn8d',
            children: [],
            priceUnits: ['LITER', 'KG', 'ITEM'],
            categoryFeatures: FOOD_DAIRY
          },
          {
            name: 'Масло сливочное, пасты масляные',
            id: 'cat_01my04p',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: FOOD_DAIRY_SOLID
          },
          {
            name: 'Молоко',
            id: 'cat_1oeu6m8',
            children: [],
            priceUnits: ['LITER', 'KG', 'TON'],
            categoryFeatures: FOOD_DAIRY_LIQUID_BULK
          },
          {
            name: 'Молочные десерты',
            id: 'cat_1ne5hw4',
            children: [],
            priceUnits: ['LITER', 'KG', 'ITEM'],
            categoryFeatures: FOOD_DAIRY
          },
          {
            name: 'Молочные коктейли',
            id: 'cat_0lrz5kh',
            children: [],
            priceUnits: ['LITER', 'KG', 'ITEM'],
            categoryFeatures: FOOD_DAIRY
          },
          {
            name: 'Молочные продукты для детей',
            id: 'cat_1tkrst4',
            children: [],
            priceUnits: ['LITER', 'KG', 'ITEM'],
            categoryFeatures: FOOD_DAIRY
          },
          {
            name: 'Молочный белок',
            id: 'cat_1jg2vhr',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: FOOD_DAIRY_DRY
          },
          {
            name: 'Молочный жир',
            id: 'cat_1np298a',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: FOOD_DAIRY_DRY
          },
          {
            name: 'Мороженое',
            id: 'cat_0xckxgk',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: FOOD_DAIRY_FROZEN
          },
          {
            name: 'Растительные заменители пищевого молока и сливок',
            id: 'cat_1cipgrd',
            children: [],
            priceUnits: ['LITER', 'KG', 'ITEM'],
            categoryFeatures: FOOD_DAIRY
          },
          {
            name: 'Ряженка',
            id: 'cat_19wp3hc',
            children: [],
            priceUnits: ['LITER', 'KG', 'ITEM'],
            categoryFeatures: FOOD_DAIRY
          },
          {
            name: 'Сгущенное молоко',
            id: 'cat_19e3ji8',
            children: [],
            priceUnits: ['ITEM', 'KG'],
            categoryFeatures: FOOD_DAIRY_CANNED
          },
          {
            name: 'Сливки',
            id: 'cat_0uqhci7',
            children: [],
            priceUnits: ['LITER', 'KG', 'TON'],
            categoryFeatures: FOOD_DAIRY_LIQUID_BULK
          },
          {
            name: 'Сметана',
            id: 'cat_1e4irry',
            children: [],
            priceUnits: ['LITER', 'KG', 'ITEM'],
            categoryFeatures: FOOD_DAIRY
          },
          {
            name: 'Сухое молоко, сухие натуральные сливки',
            id: 'cat_1hm2hlm',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: FOOD_DAIRY_DRY
          },
          {
            name: 'Сыворотка',
            id: 'cat_0101aov',
            children: [],
            priceUnits: ['LITER', 'KG', 'TON'],
            categoryFeatures: FOOD_DAIRY_LIQUID_BULK
          },
          {
            name: 'Сыры',
            id: 'cat_0ka7lyq',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: FOOD_DAIRY_SOLID
          },
          {
            name: 'Творог и творожные изделия',
            id: 'cat_1a45kl1',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: FOOD_DAIRY_SOLID
          }
        ]
      },
      {
        name: 'Мясо и мясные продукты',
        id: 'cat_1lieiao',
        children: [
          {
            name: 'Баранина',
            id: 'cat_0bdia8v',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_MEAT_CUTS
          },
          {
            name: 'Говядина',
            id: 'cat_0q9u2f9',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_MEAT_CUTS
          },
          {
            name: 'Готовые мясные продукты, полуфабрикаты',
            id: 'cat_094vcd8',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_MEAT
          },
          {
            name: 'Козлятина',
            id: 'cat_0x49d8a',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_MEAT_CUTS
          },
          {
            name: 'Конина',
            id: 'cat_02e2546',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_MEAT_CUTS
          },
          {
            name: 'Колбасные изделия и мясные деликатесы',
            id: 'cat_0jsk680',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_MEAT
          },
          {
            name: 'Кролик',
            id: 'cat_0mqnt59',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_MEAT_CUTS
          },
          {
            name: 'Птица',
            id: 'cat_11py8cf',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_MEAT_CUTS
          },
          {
            name: 'Свинина',
            id: 'cat_1d60fe7',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_MEAT_CUTS
          },
          {
            name: 'Субпродукты',
            id: 'cat_0o4wq56',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_MEAT_RAW
          },
          {
            name: 'Сырое сало (шпик), жир-сырец',
            id: 'cat_171xb33',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_MEAT_RAW
          },
          { name: 'Фарш', id: 'cat_0ehvtia', children: [], priceUnits: ['KG', 'TON'], categoryFeatures: FOOD_MEAT_RAW }
        ]
      },
      {
        name: 'Пряности, специи, приправы',
        id: 'cat_14gaaqi',
        children: [],
        priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
        categoryFeatures: FOOD_GROCERY
      },
      {
        name: 'Сушёные овощи, фрукты, сухофрукты',
        id: 'cat_0ilnm76',
        children: [],
        priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
        categoryFeatures: FOOD_GROCERY
      },
      {
        name: 'Чай, кофе, какао-напитки',
        id: 'cat_02ejdeq',
        children: [],
        priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
        categoryFeatures: FOOD_GROCERY
      },
      {
        name: 'Экстракты растительные пищевые',
        id: 'cat_07ii45g',
        children: [],
        priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
        categoryFeatures: FOOD_GROCERY
      },
      {
        name: 'Безалкогольные напитки, соки, воды',
        id: 'cat_14kwtft',
        children: [],
        priceUnits: ['LITER', 'ITEM'],
        categoryFeatures: FOOD_BEVERAGE
      },
      {
        name: 'Изоляты, текстураты, соевые белки',
        id: 'cat_1usdrs9',
        children: [],
        priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
        categoryFeatures: FOOD_GROCERY
      },
      {
        name: 'Какао-порошок, какао-бобы, кэроб',
        id: 'cat_1kzzueq',
        children: [],
        priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
        categoryFeatures: FOOD_GROCERY
      },
      {
        name: 'Кондитерские изделия',
        id: 'cat_0bqao0g',
        children: [],
        priceUnits: ['ITEM', 'KG'],
        categoryFeatures: FOOD_READY
      },
      {
        name: 'Крахмало-паточная продукция, сиропы',
        id: 'cat_1k63nfz',
        children: [],
        priceUnits: ['KG', 'TON', 'ITEM'],
        categoryFeatures: FOOD_BASE
      },
      {
        name: 'Макаронные изделия',
        id: 'cat_06yp324',
        children: [],
        priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
        categoryFeatures: FOOD_GROCERY
      },
      {
        name: 'Мука',
        id: 'cat_1ptgrij',
        children: [
          {
            name: 'Мука амарантовая',
            id: 'cat_1adlv1e',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Мука гороховая',
            id: 'cat_1yt9573',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Мука грецкого ореха',
            id: 'cat_0g9wash',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Мука гречневая',
            id: 'cat_1tdbef4',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Мука из зародышей пшеницы',
            id: 'cat_14eczyn',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Мука кукурузная',
            id: 'cat_0szarc0',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Мука кунжутная',
            id: 'cat_0eennb1',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Мука льняная',
            id: 'cat_0teogk7',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Мука нутовая',
            id: 'cat_1b4cf2f',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Мука овсяная',
            id: 'cat_1o32j72',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Мука ореховая',
            id: 'cat_1qmtwtp',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Мука полбяная',
            id: 'cat_1gio414',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Мука пшеничная',
            id: 'cat_0d5ibu6',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Мука расторопши',
            id: 'cat_1cxc1va',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Мука ржаная',
            id: 'cat_1bbdsio',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          },
          {
            name: 'Мука рисовая',
            id: 'cat_0xfj7be',
            children: [],
            priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
            categoryFeatures: FOOD_GROCERY
          }
        ]
      },
      { name: 'Пасты, пюре', id: 'cat_1tb9kij', children: [], priceUnits: ['ITEM'], categoryFeatures: FOOD_CANNED },
      {
        name: 'Продукты быстрого приготовления',
        id: 'cat_1by04ct',
        children: [],
        priceUnits: ['ITEM', 'KG'],
        categoryFeatures: FOOD_READY
      },
      {
        name: 'Прочая пищевая продукция',
        id: 'cat_131epti',
        children: [],
        priceUnits: ['ITEM', 'KG'],
        categoryFeatures: FOOD_READY
      },
      {
        name: 'Рыба и морепродукты',
        id: 'cat_0cw9tgq',
        children: [
          {
            name: 'Готовые рыбные продукты и полуфабрикаты',
            id: 'cat_060tjc4',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_FISH_READY
          },
          {
            name: 'Икра рыбы',
            id: 'cat_09vzt23',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_FISH_CAVIAR
          },
          {
            name: 'Моллюски и ракообразные',
            id: 'cat_1127w0o',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_FISH_SEAFOOD
          },
          {
            name: 'Морская капуста, водоросли',
            id: 'cat_1xxlijr',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_FISH_SEAWEED
          },
          {
            name: 'Прочие морепродукты',
            id: 'cat_13oki8z',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_FISH_SEAFOOD
          },
          {
            name: 'Рыба вяленая, сушеная',
            id: 'cat_0z3rjq6',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_FISH
          },
          {
            name: 'Рыба живая, охлаждённая',
            id: 'cat_05cprr7',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_FISH_LIVE_CHILLED
          },
          {
            name: 'Рыба копчёная',
            id: 'cat_00iv7u5',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_FISH
          },
          {
            name: 'Рыба свежемороженая',
            id: 'cat_0eoptbs',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_FISH_FROZEN
          },
          {
            name: 'Рыба соленая',
            id: 'cat_05ta2xf',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_FISH
          },
          {
            name: 'Рыбные субпродукты',
            id: 'cat_0gqvavb',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_FISH
          },
          {
            name: 'Фарш рыбный',
            id: 'cat_0j5woj7',
            children: [],
            priceUnits: ['KG', 'TON'],
            categoryFeatures: FOOD_FISH_MINCE
          }
        ]
      },
      {
        name: 'Сахар',
        id: 'cat_09ly9uo',
        children: [],
        priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
        categoryFeatures: FOOD_GROCERY
      },
      {
        name: 'Снековая продукция',
        id: 'cat_1xvbkpn',
        children: [],
        priceUnits: ['ITEM', 'KG'],
        categoryFeatures: FOOD_READY
      },
      {
        name: 'Солод',
        id: 'cat_0fg18i2',
        children: [],
        priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
        categoryFeatures: FOOD_GROCERY
      },
      {
        name: 'Соусы, кетчуп, майонез',
        id: 'cat_048gjwq',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: FOOD_CANNED
      },
      {
        name: 'Хлебобулочные изделия',
        id: 'cat_0lqh3en',
        children: [],
        priceUnits: ['ITEM', 'KG'],
        categoryFeatures: FOOD_READY
      },
      {
        name: 'Яичный порошок, меланж',
        id: 'cat_1c60ue9',
        children: [],
        priceUnits: ['KG', 'TON', 'BAG', 'ITEM'],
        categoryFeatures: FOOD_GROCERY
      }
    ]
  },
  {
    name: 'Свежая сельхозпродукция',
    id: 'cat_052ud0i',
    aliases: ['Продукты питания', 'Свежие продукты'],
    iconId: 'Apple',
    children: [
      {
        name: 'Грибы пищевые',
        id: 'cat_0o79fu8',
        children: [],
        priceUnits: ['KG', 'ITEM'],
        categoryFeatures: AGRO_MUSHROOM_FEATURES
      },
      {
        name: 'Зелень, салатные культуры, травы',
        id: 'cat_0fffom1',
        children: [
          {
            name: 'Базилик',
            id: 'cat_1w3gz06',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: AGRO_GREEN_FEATURES
          },
          {
            name: 'Кинза',
            id: 'cat_1rkp3fl',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: AGRO_GREEN_FEATURES
          },
          {
            name: 'Лук зелёный (перо)',
            id: 'cat_1j97q8l',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: AGRO_GREEN_FEATURES
          },
          {
            name: 'Микрозелень',
            id: 'cat_0lx6sh6',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: AGRO_GREEN_FEATURES
          },
          {
            name: 'Петрушка',
            id: 'cat_1hiolyq',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: AGRO_GREEN_FEATURES
          },
          {
            name: 'Рукола',
            id: 'cat_1z0c8kn',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: AGRO_GREEN_FEATURES
          },
          {
            name: 'Салат листовой',
            id: 'cat_0lifuwk',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: AGRO_GREEN_FEATURES
          },
          {
            name: 'Укроп',
            id: 'cat_07ue3an',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: AGRO_GREEN_FEATURES
          },
          {
            name: 'Шпинат',
            id: 'cat_0bf43a5',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: AGRO_GREEN_FEATURES
          }
        ]
      },
      {
        name: 'Овощи',
        id: 'cat_0mbqycj',
        children: [
          {
            name: 'Баклажаны',
            id: 'cat_01smflp',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Батат',
            id: 'cat_0er2qyi',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Кабачки',
            id: 'cat_1qxozdn',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Капуста белокочанная',
            id: 'cat_1429kfn',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Капуста пекинская',
            id: 'cat_01ytrgz',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Капуста цветная и брокколи',
            id: 'cat_10pzif3',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Картофель',
            id: 'cat_1gs2dw7',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Лук репчатый',
            id: 'cat_1mqk3yg',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Морковь',
            id: 'cat_1lcfzd9',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Огурцы',
            id: 'cat_1enxy04',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Пастернак',
            id: 'cat_1qm3omj',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Перец болгарский',
            id: 'cat_0pq66uz',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Перец острый',
            id: 'cat_1i4au99',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Помидоры',
            id: 'cat_0e3pwnl',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Ревень',
            id: 'cat_0p30ulk',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Редис',
            id: 'cat_1gz9nbz',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Редька',
            id: 'cat_0hjcwky',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Сахарная кукуруза',
            id: 'cat_0mxrdqt',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Свекла столовая',
            id: 'cat_1allj51',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Сельдерей',
            id: 'cat_0ynb6jx',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Топинамбур',
            id: 'cat_1bb388h',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Тыква',
            id: 'cat_1d7wlco',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Фасоль стручковая',
            id: 'cat_0cq8tv3',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Чеснок',
            id: 'cat_0mmm80p',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          }
        ]
      },
      {
        name: 'Орехи и семечки',
        id: 'cat_0zkcdxk',
        children: [
          {
            name: 'Арахис',
            id: 'cat_1x0uk0y',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Бразильский орех',
            id: 'cat_08nn1g3',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Грецкий орех',
            id: 'cat_03z9m0h',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Каштаны',
            id: 'cat_1fttldi',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Кедровый орех',
            id: 'cat_05hgenl',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Кешью',
            id: 'cat_1pluf2j',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Кокосовый орех',
            id: 'cat_10y3mbv',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Макадамия',
            id: 'cat_08pv2h9',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Миндаль',
            id: 'cat_0lzm79i',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Орех кола',
            id: 'cat_1yhtjhd',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Пекан',
            id: 'cat_0g1jdhz',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Семена тыквы',
            id: 'cat_0zjfh26',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Фисташки',
            id: 'cat_1xe0vwj',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Фундук',
            id: 'cat_0skf4n3',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Прочие орехи',
            id: 'cat_12m32pd',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          }
        ]
      },
      {
        name: 'Фрукты, ягоды',
        id: 'cat_1mzwnm3',
        children: [
          {
            name: 'Абрикосы',
            id: 'cat_01wc55w',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Авокадо',
            id: 'cat_1f4un0x',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Айва',
            id: 'cat_1ktn8ye',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Алыча',
            id: 'cat_1wy16hw',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Ананасы',
            id: 'cat_0ovomul',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Апельсины',
            id: 'cat_1jjy8kv',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Арбузы',
            id: 'cat_1ni48fx',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Бананы',
            id: 'cat_0wlt41f',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Барбарис',
            id: 'cat_1q5sz7y',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Боярышник',
            id: 'cat_1eko779',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Брусника',
            id: 'cat_1if0qad',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Виноград',
            id: 'cat_1c33ry5',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Вишня',
            id: 'cat_11n1hyr',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Годжи',
            id: 'cat_1wstkzs',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Голубика',
            id: 'cat_1d340an',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Гранат',
            id: 'cat_1g5jlwx',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Грейпфрут',
            id: 'cat_0o22lqq',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Груши',
            id: 'cat_0a7lc3x',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Гуава',
            id: 'cat_1pdr19p',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Дыни',
            id: 'cat_0gj915n',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Ежевика',
            id: 'cat_1tubs67',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Жимолость',
            id: 'cat_02b7j0v',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Земляника',
            id: 'cat_12x1fms',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Инжир',
            id: 'cat_1xtfm9m',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Ирга',
            id: 'cat_1djpfn8',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Калина',
            id: 'cat_1e10bar',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Киви',
            id: 'cat_0id5rdb',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Клубника',
            id: 'cat_18z6b5v',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Клюква',
            id: 'cat_0xo56oe',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Крыжовник',
            id: 'cat_1q6gint',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Лайм',
            id: 'cat_0mf8ojt',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Лимоны',
            id: 'cat_0uyalki',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Малина',
            id: 'cat_1q1rjvp',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Манго',
            id: 'cat_0owq1vz',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Мандарины',
            id: 'cat_13ohhf2',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Маракуйя',
            id: 'cat_0ujoi0s',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Можжевеловая ягода',
            id: 'cat_1tmpvkf',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Морошка',
            id: 'cat_06wz08b',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Нектарины',
            id: 'cat_0s8p3fv',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Персики',
            id: 'cat_12puq3i',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Облепиха',
            id: 'cat_0gtgnpg',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Папайя',
            id: 'cat_14sbsfb',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Помело',
            id: 'cat_1iqef8k',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Рябина',
            id: 'cat_0fbfqwy',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Сливы',
            id: 'cat_162jwym',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Смородина',
            id: 'cat_0ylz32v',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Фейхоа',
            id: 'cat_0mvfn1k',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Финики',
            id: 'cat_12eamms',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Хурма',
            id: 'cat_0dv6489',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Черёмуха',
            id: 'cat_0w7j6zo',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Черешня',
            id: 'cat_0na35xk',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          },
          {
            name: 'Черника',
            id: 'cat_1gzl52q',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Шиповник',
            id: 'cat_0r78pv1',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Экзотические фрукты',
            id: 'cat_19q2o4r',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_FEATURES
          },
          {
            name: 'Яблоки',
            id: 'cat_0tie794',
            children: [],
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: AGRO_FRESH_CALIBER_FEATURES
          }
        ]
      },
      {
        name: 'Яйцо',
        id: 'cat_1qdd6co',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: [
          {
            name: 'egg_category',
            label: 'Категория яйца',
            type: 'SELECT',
            options: ['С0', 'С1', 'С2', 'СВ', 'СП'],
            required: false
          }
        ]
      },
      {
        name: 'Мёд и продукция пчеловодства',
        id: 'cat_0cucvez',
        children: [
          {
            name: 'Мёд натуральный (монофлорный, полифлорный)',
            id: 'cat_1gle48u',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: AGRO_HONEY_FEATURES
          },
          {
            name: 'Мёд в сотах',
            id: 'cat_09mvioa',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: AGRO_HONEYCOMB_FEATURES
          },
          {
            name: 'Перга, пыльца (обножка)',
            id: 'cat_0jp7o5w',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: BEE_PRODUCT_FEATURES
          },
          {
            name: 'Прополис',
            id: 'cat_0ebj1vf',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: BEE_PRODUCT_FEATURES
          },
          {
            name: 'Маточное молочко, трутневый гомогенат',
            id: 'cat_10zckab',
            children: [],
            priceUnits: ['KG', 'ITEM'],
            categoryFeatures: BEE_PRODUCT_FEATURES
          },
          {
            name: 'Воск пчелиный',
            id: 'cat_18a1tul',
            children: [],
            priceUnits: ['KG'],
            categoryFeatures: BEE_WAX_FEATURES
          }
        ]
      }
    ]
  },
  {
    name: 'Полевые культуры',
    id: 'cat_08197mo',
    aliases: ['Агрокультуры', 'Сельхозпродукция и растительное сырьё', 'Сельхозсырьё и агрокультуры'],
    iconId: 'Sprout',
    children: [
      {
        name: 'Зерно, зернобобовые',
        id: 'cat_0zw6ple',
        children: [
          {
            name: 'Рис-сырец',
            id: 'cat_paddy_rice',
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_CEREAL_RAW_FEATURES,
            aliases: ['Необрушенный рис', 'Рис сырец']
          },
          {
            name: 'Бобы',
            id: 'cat_0siotdf',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Горох',
            id: 'cat_19zmvje',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Гречиха',
            id: 'cat_1q43jts',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_CEREAL_RAW_FEATURES
          },
          {
            name: 'Кукуруза',
            id: 'cat_0wtf5fu',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_CEREAL_RAW_FEATURES
          },
          {
            name: 'Люпин',
            id: 'cat_03zxral',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Маш',
            id: 'cat_0kgy49w',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Нут',
            id: 'cat_1csqohe',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Овёс',
            id: 'cat_0y3g1cm',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_CEREAL_RAW_FEATURES
          },
          {
            name: 'Полба',
            id: 'cat_0ge6nyv',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_CEREAL_RAW_FEATURES
          },
          {
            name: 'Просо',
            id: 'cat_1jhb608',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_CEREAL_RAW_FEATURES
          },
          {
            name: 'Пшеница',
            id: 'cat_1fxba3p',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_WHEAT_RAW_FEATURES
          },
          {
            name: 'Рожь',
            id: 'cat_1j1qlb4',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_CEREAL_RAW_FEATURES
          },
          {
            name: 'Сорго',
            id: 'cat_099yfzw',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_CEREAL_RAW_FEATURES
          },
          {
            name: 'Соя',
            id: 'cat_1svp874',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Тритикале',
            id: 'cat_1vxpbp2',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_CEREAL_RAW_FEATURES
          },
          {
            name: 'Фасоль',
            id: 'cat_1cdkep0',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Чечевица',
            id: 'cat_16bh5h0',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Ячмень',
            id: 'cat_1qubdew',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_CEREAL_RAW_FEATURES
          }
        ]
      },
      {
        name: 'Технические культуры',
        id: 'cat_10as97r',
        children: [
          {
            name: 'Анис',
            id: 'cat_1cuzeav',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_BOTANICAL_RAW_FEATURES
          },
          {
            name: 'Горчица',
            id: 'cat_0r0f6xj',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_TECHNICAL_FEATURES
          },
          {
            name: 'Имбирь',
            id: 'cat_1dfd402',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_BOTANICAL_RAW_FEATURES
          },
          {
            name: 'Конопля техническая',
            id: 'cat_147zcow',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_TECHNICAL_FEATURES
          },
          {
            name: 'Кориандр',
            id: 'cat_0gofn04',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_BOTANICAL_RAW_FEATURES
          },
          {
            name: 'Лавровый лист',
            id: 'cat_1ii9cyu',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_BOTANICAL_RAW_FEATURES
          },
          {
            name: 'Лекарственное растительное сырьё',
            id: 'cat_17s3uwa',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_BOTANICAL_RAW_FEATURES
          },
          {
            name: 'Лён технический/Лён-долгунец',
            id: 'cat_1b6n7zd',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_TECHNICAL_FEATURES
          },
          {
            name: 'Мак',
            id: 'cat_1paaixj',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_TECHNICAL_FEATURES
          },
          {
            name: 'Мята',
            id: 'cat_0v3ovqc',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_BOTANICAL_RAW_FEATURES
          },
          {
            name: 'Прядильные культуры',
            id: 'cat_0n0ueux',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_TECHNICAL_FEATURES
          },
          {
            name: 'Сахарный тростник',
            id: 'cat_0a19atc',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_TECHNICAL_FEATURES
          },
          {
            name: 'Сахарная свекла',
            id: 'cat_1yhcqv8',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_TECHNICAL_FEATURES
          },
          {
            name: 'Стевия',
            id: 'cat_0m2khoi',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_BOTANICAL_RAW_FEATURES
          },
          {
            name: 'Хлопчатник',
            id: 'cat_059n8yg',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_TECHNICAL_FEATURES
          },
          {
            name: 'Хмель',
            id: 'cat_0jvhtay',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_BOTANICAL_RAW_FEATURES
          },
          {
            name: 'Хрен',
            id: 'cat_0v59u0s',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_BOTANICAL_RAW_FEATURES
          }
        ]
      },
      {
        name: 'Масличные культуры',
        id: 'cat_1tyw4gs',
        children: [
          {
            name: 'Горчица',
            id: 'cat_0ojrf90',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Конопля техническая',
            id: 'cat_1cgy2zr',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Кориандр',
            id: 'cat_02ti52l',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Косточки облепихи',
            id: 'cat_0ag9mof',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Кунжут',
            id: 'cat_0liade7',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Лён',
            id: 'cat_0enceu9',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Подсолнечник',
            id: 'cat_0u9kbn3',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Рапс',
            id: 'cat_0kefy2i',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Расторопша',
            id: 'cat_12wbj0c',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Редька масличная',
            id: 'cat_05lw8vy',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Рыжик',
            id: 'cat_032ra3t',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Сафлор',
            id: 'cat_0q0imxw',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Семечки тыквенные',
            id: 'cat_16ndgam',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Соя (соевые бобы)',
            id: 'cat_04wtv4g',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Тмин',
            id: 'cat_1rmmd8j',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Чиа',
            id: 'cat_02ogivb',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          }
        ]
      },
      {
        name: 'Прочее сырьё растительного происхождения',
        id: 'cat_09gdlc0',
        children: [
          {
            name: 'Лекарственные травы, дикоросы',
            id: 'cat_1wa40zv',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_BOTANICAL_RAW_FEATURES
          },
          {
            name: 'Семена цветов, газонных трав, декоративных культур',
            id: 'cat_19hsc6m',
            children: [],
            priceUnits: ['TON', 'KG', 'BAG'],
            categoryFeatures: AGRO_RAW_FEATURES
          },
          {
            name: 'Сушёные цветы для кондитерских изделий и чая',
            id: 'cat_1yj1jmo',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: DEFAULT_FEATURES
          }
        ]
      }
    ]
  },
  {
    name: 'Посадочный материал',
    id: 'cat_1vfli2x',
    iconId: 'Leaf',
    children: [
      {
        name: 'Клубни, луковицы и зубки для посадки',
        id: 'cat_planting_stock',
        children: [
          {
            name: 'Семенной картофель',
            id: 'cat_seed_potato',
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: PLANTING_STOCK,
            aliases: ['Картофель на посадку', 'Посадочный картофель', 'Картофель семенной']
          },
          {
            name: 'Лук-севок',
            id: 'cat_onion_sets',
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: PLANTING_STOCK,
            aliases: ['Севок', 'Севок лука', 'Лук на посадку']
          },
          {
            name: 'Посадочный чеснок',
            id: 'cat_seed_garlic',
            priceUnits: ['KG', 'TON', 'ITEM'],
            categoryFeatures: PLANTING_STOCK,
            aliases: ['Чеснок на посадку', 'Чеснок для посадки', 'Бульбочки чеснока', 'Зубки чеснока для посадки']
          }
        ]
      },
      {
        name: 'Семена, посевной материал',
        id: 'cat_1m6upyf',
        children: [
          {
            name: 'Мицелий, грибные блоки',
            id: 'cat_0tbcnmz',
            children: [],
            priceUnits: ['ITEM', 'KG'],
            categoryFeatures: AGRO_MYCELIUM_FEATURES
          },
          {
            name: 'Семена зерновых и зернобобовых культур',
            id: 'cat_1rps3f4',
            children: [],
            priceUnits: ['KG', 'TON', 'DOSE', 'BAG'],
            categoryFeatures: AGRO_FIELD_SEED_FEATURES
          },
          {
            name: 'Семена кормовых, силосных и пастбищных трав',
            id: 'cat_1b5c9iq',
            children: [],
            priceUnits: ['KG', 'TON', 'DOSE', 'BAG'],
            categoryFeatures: AGRO_FIELD_SEED_FEATURES
          },
          {
            name: 'Семена лекарственных растений',
            id: 'cat_1q41av5',
            children: [],
            priceUnits: ['KG', 'TON', 'DOSE', 'BAG'],
            categoryFeatures: AGRO_SEED_FEATURES
          },
          {
            name: 'Семена масличных культур',
            id: 'cat_0he395e',
            children: [],
            priceUnits: ['KG', 'TON', 'DOSE', 'BAG'],
            categoryFeatures: AGRO_FIELD_SEED_FEATURES
          },
          {
            name: 'Рассада овощных культур',
            id: 'cat_1n1tqpe',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: AGRO_SEEDLING_FEATURES
          },
          {
            name: 'Семена бахчевых культур',
            id: 'cat_16ttg4a',
            children: [],
            priceUnits: ['KG', 'TON', 'DOSE', 'BAG'],
            categoryFeatures: AGRO_SEED_FEATURES
          },
          {
            name: 'Семена деревьев и кустарников',
            id: 'cat_0w2yt75',
            children: [],
            priceUnits: ['KG', 'TON', 'DOSE', 'BAG'],
            categoryFeatures: AGRO_SEED_FEATURES
          },
          {
            name: 'Семена медоносных растений',
            id: 'cat_0boimcd',
            children: [],
            priceUnits: ['KG', 'TON', 'DOSE', 'BAG'],
            categoryFeatures: AGRO_SEED_FEATURES
          },
          {
            name: 'Семена овощных культур',
            id: 'cat_1gzr2wi',
            children: [],
            priceUnits: ['KG', 'TON', 'DOSE', 'BAG'],
            categoryFeatures: AGRO_SEED_FEATURES
          },
          {
            name: 'Семена технических культур',
            id: 'cat_1fh9oor',
            children: [],
            priceUnits: ['KG', 'TON', 'DOSE', 'BAG'],
            categoryFeatures: AGRO_FIELD_SEED_FEATURES
          },
          {
            name: 'Семена плодово-ягодных культур',
            id: 'cat_0a49sh6',
            children: [],
            priceUnits: ['KG', 'TON', 'DOSE', 'BAG'],
            categoryFeatures: AGRO_SEED_FEATURES
          },
          {
            name: 'Семена, рассада, саженцы цветов и декоративных культур',
            id: 'cat_0l8i3z5',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: AGRO_DECORATIVE_PLANTING_FEATURES
          }
        ]
      },
      {
        name: 'Саженцы',
        id: 'cat_03nuhy6',
        children: [
          {
            name: 'Саженцы лиственных деревьев',
            id: 'cat_0gv6igf',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: AGRO_SAPLING_FEATURES
          },
          {
            name: 'Саженцы хвойных пород',
            id: 'cat_0vpd4k4',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: AGRO_SAPLING_FEATURES
          },
          {
            name: 'Саженцы лиственных кустарников',
            id: 'cat_1r69b6q',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: AGRO_SAPLING_FEATURES
          },
          {
            name: 'Рассада, саженцы плодово-ягодных культур',
            id: 'cat_14y5w5k',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: AGRO_SAPLING_FEATURES
          }
        ]
      }
    ]
  },
  {
    name: 'С/х техника',
    id: 'cat_1owojcn',
    aliases: ['Сельскохозяйственная техника'],
    iconId: 'Truck',
    children: [
      {
        name: 'Запчасти для сельхозтехники',
        id: 'cat_0vi787l',
        children: [
          {
            name: 'Двигатели и узлы в сборе (КПП, мосты)',
            id: 'cat_172a5ce',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_PARTS
          },
          {
            name: 'Для животноводческого и фермерского оборудования',
            id: 'cat_1dcmo42',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_PARTS
          },
          {
            name: 'Для кормозаготовительной техники',
            id: 'cat_1e7ees6',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_PARTS
          },
          {
            name: 'Для опрыскивателей',
            id: 'cat_1jmmpvo',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_PARTS
          },
          {
            name: 'Для погрузчиков',
            id: 'cat_1ve4x6a',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_PARTS
          },
          {
            name: 'Для посевной техники',
            id: 'cat_1qqlnl7',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_PARTS
          },
          {
            name: 'Для почвообрабатывающей техники',
            id: 'cat_0qht1fa',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_PARTS
          },
          {
            name: 'Для прочих с/х полевых машин',
            id: 'cat_0srcn0p',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_PARTS
          },
          {
            name: 'Для с/х прицепов',
            id: 'cat_09qkr8z',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_PARTS
          },
          {
            name: 'Для тракторов',
            id: 'cat_0h2r76l',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_PARTS
          },
          {
            name: 'Для уборочной техники',
            id: 'cat_1shw3nb',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_PARTS
          }
        ]
      },
      {
        name: 'Кормозаготовительная техника',
        id: 'cat_0sd5rk6',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: TECH_FIELD_IMPLEMENT
      },
      {
        name: 'Оборудование для тракторов и с/х транспорта',
        id: 'cat_14d9fwz',
        children: [
          {
            name: 'Бульдозерные отвалы',
            id: 'cat_1t320o7',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Грузозахватные механизмы',
            id: 'cat_1ooogwc',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_ATTACHED
          },
          {
            name: 'Грузоподъемное оборудование',
            id: 'cat_0ordji0',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_ATTACHED
          },
          {
            name: 'Грунторезы (баровое оборудование)',
            id: 'cat_09omyeu',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Загрузочные шнеки',
            id: 'cat_1bqyg7h',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_ATTACHED
          }
        ]
      },
      {
        name: 'Опрыскиватели',
        id: 'cat_061bu4i',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: TECH_FIELD_IMPLEMENT
      },
      {
        name: 'Посевная техника',
        id: 'cat_1hsvyq7',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: TECH_FIELD_IMPLEMENT
      },
      {
        name: 'Почвообрабатывающая техника',
        id: 'cat_0dun2w5',
        children: [
          {
            name: 'Бороны',
            id: 'cat_0f3wo5o',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Глубокорыхлители',
            id: 'cat_1eynrtk',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Гребнеобразователи',
            id: 'cat_0tk72ui',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Камнеподборщики',
            id: 'cat_0xat15o',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Канавокопатели',
            id: 'cat_1opjg7b',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Катки',
            id: 'cat_19r8oc1',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Комбинированные агрегаты',
            id: 'cat_0nseq21',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Компакторы',
            id: 'cat_0etckuv',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Культиваторы',
            id: 'cat_0qaykr0',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Лущильники',
            id: 'cat_0qg2a3y',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Машины для формирования парников',
            id: 'cat_090fq69',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Мульчировщики',
            id: 'cat_0m7gsjb',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Окучники',
            id: 'cat_114av9s',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Планировщики почвы',
            id: 'cat_0jkazjm',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Пленкоукладчики',
            id: 'cat_1emhud8',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Плуги',
            id: 'cat_0j04nwb',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Прополочные машины',
            id: 'cat_0ud9fic',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Фрезы',
            id: 'cat_0ucklcq',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          }
        ]
      },
      {
        name: 'Прицепы и полуприцепы',
        id: 'cat_06sqbm4',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: TECH_ATTACHED
      },
      {
        name: 'Техника для внесения удобрения',
        id: 'cat_1mietyh',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: TECH_FIELD_IMPLEMENT
      },
      {
        name: 'Тракторы сельскохозяйственные',
        id: 'cat_1a5miey',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: EQUIP_BASE
      },
      {
        name: 'Уборочная техника',
        id: 'cat_1le0bdv',
        children: [
          {
            name: 'Ботвоудалители',
            id: 'cat_0udqdxa',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Жатки',
            id: 'cat_1puznjn',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Измельчитель соломы',
            id: 'cat_0asbpja',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Картофелекопатели',
            id: 'cat_0kibh0p',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Комбайны',
            id: 'cat_1xhdsxj',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          },
          {
            name: 'Лукокопатели',
            id: 'cat_0e8dp30',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: TECH_FIELD_IMPLEMENT
          }
        ]
      },
      {
        name: 'Агродроны',
        id: 'cat_0wboir6',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: TECH_GENERAL_FEATURES
      },
      {
        name: 'Грузовой с/х транспорт',
        id: 'cat_1i7hdpb',
        children: [
          { name: 'Зерновозы', id: 'cat_0xkh2c8', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
          { name: 'Кормовозы', id: 'cat_1ijqwul', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
          { name: 'Молоковозы', id: 'cat_09bszjm', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
          { name: 'Сельхозники', id: 'cat_0vvlt81', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
          { name: 'Скотовозы', id: 'cat_03udhbs', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE }
        ]
      },
      {
        name: 'Мини-техника, мотокультиваторы, мотоблоки',
        id: 'cat_0rfa6jj',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: EQUIP_BASE
      },
      {
        name: 'Навигационные и контрольные системы',
        id: 'cat_1dttw86',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: TECH_GENERAL_FEATURES
      },
      { name: 'Погрузчики', id: 'cat_1pkkqxu', children: [], priceUnits: ['ITEM'], categoryFeatures: EQUIP_BASE },
      {
        name: 'Прочая с/х техника',
        id: 'cat_0x2s13e',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: EQUIP_BASE
      },
      {
        name: 'Техника для животноводства',
        id: 'cat_0p7ecm8',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: EQUIP_BASE
      },
      {
        name: 'Техника для полива и орошения',
        id: 'cat_06fxstz',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: EQUIP_BASE
      },
      {
        name: 'Техника для садоводства',
        id: 'cat_19kg2us',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: EQUIP_BASE
      },
      {
        name: 'Техника для хранения зерна в рукавах',
        id: 'cat_1i19yje',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: EQUIP_BASE
      }
    ]
  },
  {
    name: 'Тара и упаковка',
    id: 'cat_0l8ic37',
    iconId: 'Box',
    children: [
      {
        name: 'Поддоны и паллеты',
        id: 'cat_pallets',
        priceUnits: ['PIECE', 'ITEM'],
        categoryFeatures: [
          {
            name: 'material_type',
            label: 'Материал',
            type: 'SELECT',
            options: ['Дерево', 'Пластик', 'Металл', 'Картон']
          },
          { name: 'condition', label: 'Состояние', type: 'SELECT', options: ['Новое', 'Б/у', 'Восстановленное'] },
          {
            name: 'dimensions',
            label: 'Размеры (Д×Ш)',
            type: 'TEXT',
            placeholder: 'Например, 1200×800 мм',
            filterable: false
          }
        ],
        aliases: ['Паллеты', 'Поддоны', 'Европаллеты', 'Европоддоны']
      },
      {
        name: 'Пластиковые емкости крупногабаритные',
        id: 'cat_1ucc3cw',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: PACKAGING_CONTAINER_FEATURES
      },
      {
        name: 'Тара, упаковка',
        id: 'cat_0pwxnvr',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: PACKAGING_MATERIAL_FEATURES
      },
      {
        name: 'Упаковочные материалы и сырьё',
        id: 'cat_1bypbd1',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: PACKAGING_MATERIAL_FEATURES
      }
    ]
  },
  {
    name: 'Животное сырьё',
    id: 'cat_1fbekco',
    iconId: 'Shell',
    aliases: ['Сырьё животного происхождения', 'Техническое сырьё'],
    children: [
      {
        name: 'Натуральные оболочки',
        id: 'cat_187w6vh',
        children: [],
        priceUnits: ['KG', 'ITEM'],
        categoryFeatures: AGRO_CASING_FEATURES
      },
      {
        name: 'Овечьи шкуры',
        id: 'cat_1ahqgys',
        children: [],
        priceUnits: ['KG', 'ITEM'],
        categoryFeatures: AGRO_HIDE_FEATURES
      },
      {
        name: 'Перо, пух',
        id: 'cat_1oz8wnl',
        children: [],
        priceUnits: ['KG', 'ITEM'],
        categoryFeatures: AGRO_FEATHER_FEATURES
      },
      {
        name: 'Шерсть',
        id: 'cat_1hxlpw4',
        children: [],
        priceUnits: ['KG', 'ITEM'],
        categoryFeatures: AGRO_WOOL_FEATURES
      },
      {
        name: 'Шкуры',
        id: 'cat_0vspqr4',
        children: [],
        priceUnits: ['KG', 'ITEM'],
        categoryFeatures: AGRO_HIDE_FEATURES
      }
    ]
  },
  {
    name: 'Прочее',
    id: 'cat_06m2bvv',
    iconId: 'EqualApproximately',
    children: [
      {
        name: 'Ангары и каркасно-тентовые конструкции',
        id: 'cat_03y6e5a',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: OTHER_GOODS_FEATURES
      },
      {
        name: 'Веники и травы для бани',
        id: 'cat_0htqm0u',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: OTHER_DEFAULT_FEATURES
      },
      {
        name: 'Горюче-смазочные материалы',
        id: 'cat_0abat4y',
        children: [],
        priceUnits: ['TON', 'LITER', 'KG', 'M3', 'ITEM'],
        categoryFeatures: OTHER_FUEL_FEATURES
      },
      {
        name: 'Пеллеты, дрова, топливные брикеты, уголь древесный',
        id: 'cat_1rcfclg',
        children: [],
        priceUnits: ['TON', 'KG', 'M3', 'ITEM'],
        categoryFeatures: OTHER_SOLID_FUEL_FEATURES
      },
      {
        name: 'Программное обеспечение АПК',
        id: 'cat_0vhvwcn',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: [{ name: 'version', label: 'Версия', type: 'TEXT', filterable: false }]
      },
      {
        name: 'Прочие с/х товары',
        id: 'cat_001g8zu',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: OTHER_DEFAULT_FEATURES
      },
      {
        name: 'Различные товары для пищевой промышленности',
        id: 'cat_0oyyx0j',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: OTHER_DEFAULT_FEATURES
      },
      {
        name: 'Различные товары для сельского хозяйства',
        id: 'cat_1m5cwko',
        children: [
          {
            name: 'Амуниция для лошадей',
            id: 'cat_00klv4u',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: OTHER_DEFAULT_FEATURES
          },
          {
            name: 'Ветеринарные и зоотехнические товары',
            id: 'cat_1gidzmd',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: OTHER_DEFAULT_FEATURES
          },
          {
            name: 'Влагомеры',
            id: 'cat_0rh26og',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: OTHER_GOODS_FEATURES
          },
          {
            name: 'Кассеты и горшки для рассады',
            id: 'cat_1dlnmps',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: OTHER_GOODS_FEATURES
          },
          {
            name: 'Комплектующие',
            id: 'cat_0ez1mzi',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: OTHER_GOODS_FEATURES
          },
          {
            name: 'Опрыскиватели садовые ручные',
            id: 'cat_0zl07p7',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: OTHER_GOODS_FEATURES
          },
          {
            name: 'Органический материал для мульчирования',
            id: 'cat_1glk7sd',
            children: [],
            priceUnits: ['TON', 'KG', 'M3'],
            categoryFeatures: OTHER_WASTE_FEATURES
          },
          {
            name: 'Подстилки для с/х животных',
            id: 'cat_11x7isb',
            children: [],
            priceUnits: ['TON', 'KG', 'M3'],
            categoryFeatures: OTHER_WASTE_FEATURES
          },
          {
            name: 'Полимерные рукава для хранения сельхозпродукции',
            id: 'cat_0hpazuf',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: OTHER_GOODS_FEATURES
          },
          {
            name: 'Расходные материалы',
            id: 'cat_0mq29i4',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: OTHER_DEFAULT_FEATURES
          },
          {
            name: 'Садовый инвентарь',
            id: 'cat_114ijs6',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: OTHER_GOODS_FEATURES
          },
          {
            name: 'Сеялки ручные',
            id: 'cat_0geyn71',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: OTHER_GOODS_FEATURES
          },
          {
            name: 'Спецодежда',
            id: 'cat_0cgu5i4',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: OTHER_GOODS_FEATURES
          },
          {
            name: 'Средства защиты от насекомых и грызунов',
            id: 'cat_1t05xk2',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: OTHER_DEFAULT_FEATURES
          },
          {
            name: 'Укрывной материал, пленка, агроткань',
            id: 'cat_1s0uuw0',
            children: [],
            priceUnits: ['ITEM'],
            categoryFeatures: OTHER_GOODS_FEATURES
          },
          {
            name: 'Шпагат и сетка',
            id: 'cat_1deh59a',
            children: [],
            categoryFeatures: OTHER_GOODS_FEATURES,
            priceUnits: ['RUNNING_METER', 'ITEM']
          }
        ]
      },
      {
        name: 'С/х отходы и побочные продукты производства',
        id: 'cat_0ssree4',
        children: [],
        priceUnits: ['TON', 'KG', 'M3'],
        categoryFeatures: OTHER_WASTE_FEATURES
      },
      {
        name: 'Книги, документация, аграрные издания',
        id: 'cat_0dvtic0',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: [{ name: 'author', label: 'Автор/Издательство', type: 'TEXT', filterable: false }]
      }
    ]
  },
  {
    // Новая категория верхнего уровня — земля и с/х недвижимость (см.
    // обсуждение: изучили agroserver.ru и Авито "Недвижимость → Земельные
    // участки", обе площадки держат минимум структурированных полей, всё
    // остальное — в описании, см. REAL_ESTATE_LAND_FEATURES выше). Сама
    // вершина — лист (children: []), без подкатегорий: усложнять дерево не
    // имеет смысла при таком скромном наборе полей. priceUnits — явно
    // заданы явно: 'ITEM' для
    // абсолютной цены участка (как у мелких лотов на Авито) и 'HA' для цены
    // за гектар (как у agroserver для крупных с/х наделов) — продавец
    // выбирает нужное при подаче объявления.
    name: 'Земли и объекты с/х недвижимости',
    id: 'cat_0pypyaf',
    aliases: ['Земельные участки', 'Недвижимость', 'Земля'],
    iconId: 'LandPlot',
    children: [],
    categoryFeatures: REAL_ESTATE_LAND_FEATURES,
    priceUnits: ['ITEM', 'HA']
  },
  {
    name: 'Услуги',
    id: 'cat_0gl7jms',
    aliases: ['Сельхозуслуги', 'Услуги для АПК'],
    iconId: 'Wrench',
    children: [
      {
        name: 'Грузоперевозки',
        id: 'cat_02s8hvj',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: SERVICE_TRANSPORT_FEATURES
      },
      {
        name: 'Информационные услуги',
        id: 'cat_0v0e4gy',
        children: [],
        priceUnits: ['ITEM', 'HOUR'],
        categoryFeatures: SERVICE_CONSULTING_FEATURES
      },
      {
        name: 'Проектирование и строительство с/х объектов',
        id: 'cat_1gzxue7',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: SERVICE_CONSTRUCTION_FEATURES
      },
      {
        name: 'Ремонт и сервисное обслуживание',
        id: 'cat_1i6zqof',
        children: [],
        priceUnits: ['HOUR', 'ITEM'],
        categoryFeatures: SERVICE_REPAIR_FEATURES
      },
      {
        name: 'Складские услуги',
        id: 'cat_0c4fbk3',
        children: [],
        priceUnits: ['TON', 'ITEM'],
        categoryFeatures: SERVICE_STORAGE_FEATURES
      },
      {
        name: 'Услуги дилера, дистрибьютора, агента',
        id: 'cat_1rm8eoy',
        children: [],
        priceUnits: ['ITEM', 'HOUR'],
        categoryFeatures: SERVICE_CONSULTING_FEATURES
      },
      {
        name: 'Услуги переработки с/х сырья',
        id: 'cat_1qjlvz1',
        children: [],
        priceUnits: ['TON', 'KG', 'ITEM'],
        categoryFeatures: SERVICE_PROCESSING_FEATURES
      },
      {
        name: 'Услуги по уборке урожая',
        id: 'cat_1ane4jb',
        children: [],
        priceUnits: ['HA', 'HOUR', 'ITEM'],
        categoryFeatures: SERVICE_HARVEST_FEATURES
      },
      {
        name: 'Услуги полевых работ',
        id: 'cat_1ozkpk1',
        children: [],
        priceUnits: ['HA', 'HOUR', 'ITEM'],
        categoryFeatures: SERVICE_FIELD_WORK_FEATURES
      },
      {
        name: 'Услуги фасовки, упаковки, розлива',
        id: 'cat_0embg8u',
        children: [],
        priceUnits: ['TON', 'KG', 'ITEM'],
        categoryFeatures: SERVICE_PROCESSING_FEATURES
      },
      {
        name: 'Авиахимработы',
        id: 'cat_1byk23n',
        children: [],
        priceUnits: ['HA', 'HOUR', 'ITEM'],
        categoryFeatures: SERVICE_AERIAL_WORK_FEATURES
      },
      {
        name: 'Аренда спецтехники',
        id: 'cat_0umoswa',
        children: [],
        priceUnits: ['HOUR', 'ITEM'],
        categoryFeatures: SERVICE_RENTAL_FEATURES
      },
      {
        name: 'Инвестиции в с/х',
        id: 'cat_1tbd5b4',
        children: [],
        priceUnits: ['ITEM', 'HOUR'],
        categoryFeatures: SERVICE_INVESTMENT_FEATURES
      },
      {
        name: 'Производство продукции под ТМ заказчика',
        id: 'cat_19zuap7',
        children: [],
        priceUnits: ['TON', 'KG', 'ITEM'],
        categoryFeatures: SERVICE_PROCESSING_FEATURES
      },
      {
        name: 'Санитарная обработка',
        id: 'cat_09o6sws',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: SERVICE_SANITATION_FEATURES
      },
      {
        name: 'Сельский туризм',
        id: 'cat_0jz90mp',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: SERVICE_TOURISM_FEATURES
      },
      {
        name: 'Услуги агронома',
        id: 'cat_0zs8ktt',
        children: [],
        priceUnits: ['ITEM', 'HOUR'],
        categoryFeatures: SERVICE_CONSULTING_FEATURES
      },
      {
        name: 'Услуги ветеринара',
        id: 'cat_0mjogbg',
        children: [],
        priceUnits: ['ITEM', 'HOUR'],
        categoryFeatures: SERVICE_CONSULTING_FEATURES
      },
      {
        name: 'Услуги очистки, сушки и хранения зерна',
        id: 'cat_12l1fl5',
        children: [],
        priceUnits: ['TON', 'ITEM'],
        categoryFeatures: SERVICE_STORAGE_FEATURES
      },
      {
        name: 'Автоматизация и модернизация производства',
        id: 'cat_197t6zj',
        children: [],
        priceUnits: ['HOUR', 'ITEM'],
        categoryFeatures: SERVICE_REPAIR_FEATURES
      },
      {
        name: 'Услуги по выращиванию рассады',
        id: 'cat_0c55oea',
        children: [],
        priceUnits: ['ITEM'],
        categoryFeatures: SERVICE_SEEDLING_FEATURES
      },
      {
        name: 'Услуги по подготовке семян',
        id: 'cat_1jzm46b',
        children: [],
        priceUnits: ['TON', 'KG', 'ITEM'],
        categoryFeatures: SERVICE_SEED_PREP_FEATURES
      },
      {
        name: 'Услуги по содержанию с/х животных',
        id: 'cat_1uq7gr3',
        children: [],
        priceUnits: ['HEAD', 'ITEM'],
        categoryFeatures: SERVICE_ANIMAL_KEEPING_FEATURES
      },
      {
        name: 'Услуги по убою и первичной переработке',
        id: 'cat_13ubz4w',
        children: [],
        categoryFeatures: SERVICE_SLAUGHTER_FEATURES,
        priceUnits: ['HEAD', 'KG', 'ITEM']
      },
      {
        name: 'Услуги сертификации',
        id: 'cat_1eqnmy1',
        children: [],
        priceUnits: ['ITEM', 'HOUR'],
        categoryFeatures: SERVICE_CONSULTING_FEATURES
      },
      {
        name: 'Утилизация отходов',
        id: 'cat_1m9uawl',
        children: [],
        priceUnits: ['TON', 'M3', 'ITEM'],
        categoryFeatures: SERVICE_WASTE_FEATURES
      },
      {
        name: 'Учебные центры',
        id: 'cat_010s234',
        children: [],
        priceUnits: ['ITEM', 'HOUR'],
        categoryFeatures: SERVICE_CONSULTING_FEATURES
      }
    ]
  }
] satisfies CategorySeed[]

export const CATEGORIES_DATA: CategoryInput[] = materializeCategories(CATEGORY_TREE)

/** Используйте в тестах/CI; ошибок уровня error после текущих исправлений быть не должно. */
export const CATEGORY_VALIDATION_ISSUES = validateCategories(CATEGORIES_DATA)
