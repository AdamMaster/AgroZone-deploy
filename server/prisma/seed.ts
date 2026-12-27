import { PrismaClient } from '../src/generated/prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { Pool } from 'pg'
import {
  CATEGORIES_DATA,
  CATEGORY_VALIDATION_ISSUES,
  type CategoryInput,
  assertCategoriesValid,
  slugifyCategoryName
} from './data/categories'
import { RU_CITIES_DATA } from './data/ru-cities'
import { categoryMetadata, seedCategoryRedirects, type ResolvedCategory } from './seed-category-metadata'
import { seedCategoryFeatures } from './seed-category-features'

const pool = new Pool({
  connectionString: process.env.POSTGRES_URI
})

const adapter = new PrismaPg(pool)

const prisma = new PrismaClient({
  adapter
})

function generateCode(name: string) {
  return name
    .toLowerCase()
    .trim()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9\s-]/gi, '')
    .replace(/\s+/g, '-')
}

function buildCode(parentCode: string | null, name: string) {
  const base = generateCode(name)
  return parentCode ? `${parentCode}_${base}` : base
}

async function upsertCategory(
  data: CategoryInput,
  resolved: Map<string, ResolvedCategory>,
  parentId: string | null = null,
  parentCode: string | null = null,
  parentPath: string[] = [],
  level = 0,
  defaultSortOrder = 0
) {
  const slug = slugifyCategoryName(data.name)
  const path = [...parentPath, slug]
  const fullPath = path.join('/')
  const code = data.code ?? buildCode(parentCode, data.name)
  const priceUnits = data.priceUnits
  const sortOrder = data.sortOrder ?? defaultSortOrder

  // 1. Ищем существующую категорию — ПО ID, а не по fullPath. fullPath
  // (и code) считаются из текущего name, поэтому меняются при
  // переименовании/переносе категории; матчить по ним означало, что сид не
  // находил старую строку и создавал дубликат с новым id вместо обновления
  // существующей — объявления при этом не ломались (FK на старую строку
  // оставался валиден), но в дереве копился висящий дубль-призрак со старым
  // названием (см. обсуждение с пользователем). id стабилен (см. CategoryInput
  // выше), поэтому такого больше не происходит.
  //
  // Фолбэк на fullPath оставлен только на случай, если для какой-то строки
  // в базе ещё нет соответствия по id (не должно случаться для дерева из
  // data/categories.ts — там id проставлены для всех узлов, — но подстрахует
  // ручные правки в базе или более старые данные). В этом случае id
  // существующей строки НЕ трогаем (менять первичный ключ у строки, на
  // которую уже могут ссылаться объявления, — плохая идея), только
  // предупреждаем в консоль.
  let existing = await prisma.category.findUnique({ where: { id: data.id } })

  if (!existing) {
    existing = await prisma.category.findUnique({ where: { fullPath } })

    if (existing) {
      console.warn(
        `⚠ Категория "${data.name}" найдена по fullPath, а не по id (ожидался ${data.id}, у существующей строки id=${existing.id}). ` +
          `Использую существующую строку без изменения id. Если категория была переименована — убедитесь, что в CATEGORY_TREE ` +
          `для неё явно указан id: '${existing.id}'.`
      )
    }
  }

  const categoryData = {
    ...categoryMetadata(data),
    name: data.name,
    slug,
    path,
    fullPath,
    code,
    iconId: data.iconId,
    priceUnits,
    level,
    sortOrder,
    parentId
  }

  // description намеренно вынесен из общего categoryData: этим полем
  // управляет отдельный скрипт (enrich-category-descriptions.ts, GigaChat
  // генерирует список синонимов под каждую категорию), а не дерево в
  // data/categories.ts — там description почти никогда не задаётся явно.
  // Раньше здесь было "description: data.description ?? null" прямо в
  // categoryData, и это затирало уже обогащённое описание в null при
  // КАЖДОМ прогоне сида, даже если дерево вообще не несёт своего значения
  // (см. обсуждение с пользователем — нашли при добавлении раздела
  // "Услуги"). Теперь при апдейте существующей категории описание трогаем,
  // только если дерево явно принесло своё значение — иначе оставляем то,
  // что уже в базе (GigaChat-обогащение или ручная правка).
  const category = existing
    ? await prisma.category.update({
        where: { id: existing.id },
        data: { ...categoryData, ...(data.description !== undefined ? { description: data.description } : {}) }
      })
    : await prisma.category.create({ data: { id: data.id, ...categoryData, description: data.description ?? null } })

  resolved.set(data.id, { id: category.id, redirectToCategoryId: category.redirectToCategoryId })

  // 2. Обновляем определения по стабильному ключу, сохраняя прежние ID.
  await seedCategoryFeatures(prisma, category.id, data.categoryFeatures)

  // 3. Обрабатываем дочерние элементы
  if (data.children?.length) {
    for (let i = 0; i < data.children.length; i++) {
      await upsertCategory(data.children[i], resolved, category.id, category.code, path, level + 1, i)
    }
  }

  return category
}

// Справочник городов (RuCity) — статичный, полностью заменяем при каждом
// сиде (deleteMany + createMany), в отличие от категорий тут не нужен
// upsert по одной записи — нет ни дочерних сущностей, ни ручных
// правок поверх сид-данных, которые было бы жалко потерять.
async function seedCities() {
  console.log(`🌍 Импорт справочника городов (${RU_CITIES_DATA.length})...`)

  await prisma.ruCity.deleteMany()
  await prisma.ruCity.createMany({ data: RU_CITIES_DATA })

  console.log('✔ Справочник городов импортирован')
}

async function main() {
  const args = process.argv.slice(2)
  if (args.some(arg => arg !== '--categories-only')) {
    throw new Error('Допустимый параметр: --categories-only')
  }
  console.log('🔎 Проверка дерева категорий...')
  assertCategoriesValid(CATEGORIES_DATA)

  const warnings = CATEGORY_VALIDATION_ISSUES.filter(issue => issue.severity === 'warning')
  if (warnings.length > 0) {
    const warningsByCode = warnings.reduce<Record<string, number>>((acc, issue) => {
      acc[issue.code] = (acc[issue.code] ?? 0) + 1
      return acc
    }, {})
    console.warn(`⚠ Предупреждений валидации категорий: ${warnings.length}`, warningsByCode)
  }

  console.log('🚀 Начало импорта категорий...')
  const resolved = new Map<string, ResolvedCategory>()

  for (let i = 0; i < CATEGORIES_DATA.length; i++) {
    const category = CATEGORIES_DATA[i]
    await upsertCategory(category, resolved, null, null, [], 0, i)
    console.log(`✔ Категория обработана: ${category.name}`)
  }

  await seedCategoryRedirects(prisma, CATEGORIES_DATA, resolved)
  if (!args.includes('--categories-only')) await seedCities()

  console.log('🎉 Импорт успешно завершён!')
}

main()
  .catch(e => {
    console.error('❌ Ошибка при импорте:', e)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
    await pool.end()
  })
