import { Prisma } from '@/generated/prisma/client'
import { GREEN_ASSORTMENT_ID, GREEN_TYPES, GREEN_TYPES_KEY } from '../categories/green-types'
import { splitSearchWords } from './synonyms'
import { russianMatch, supportsRussianSearch, textMatch } from './search-pattern'

const purchaseWords = new Set(['купить', 'куплю', 'продам', 'продаю', 'продать'])

export function normalizeSearchWords(raw: string): { normalizedQuery: string; words: string[] } {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, ' ')
  const product = cleaned
    .split(' ')
    .filter(token => !purchaseWords.has(token))
    .join(' ')
  const normalizedQuery = product || cleaned
  const words = splitSearchWords(normalizedQuery)

  return { normalizedQuery, words }
}

const saleModifiers = new Set(['оптом', 'опт', 'врозницу', 'розница', 'розницу', 'доставка', 'доставкой'])

export function useRussianForProduct(word: string) {
  return !saleModifiers.has(word) && supportsRussianSearch(word)
}

export function includeGreenAssortment(condition: Prisma.Sql, green?: (typeof GREEN_TYPES)[number]) {
  if (!green) return condition
  return Prisma.sql`(${condition} OR (ads.category_id = ${GREEN_ASSORTMENT_ID} AND ads.features->${GREEN_TYPES_KEY}::text ? ${green.name}::text))`
}

export function buildSearchConditions(words: string[], useRussian: boolean, titleOnly = false) {
  const products = words.filter(word => !saleModifiers.has(word) && word !== 'в' && word !== 'с')
  const hasModifier = words.some(word => saleModifiers.has(word)) && products.length > 0
  const anchors: Prisma.Sql[] = []
  const conditions = words.map(word => {
    const indexed = useRussian && useRussianForProduct(word)
    const titleMatch = indexed
      ? russianMatch(Prisma.sql`ads.title`, word)
      : textMatch(Prisma.sql`ads.title`, word, true, words.length === 1)
    const green = GREEN_TYPES.find(item => item.name.toLowerCase().split(' ')[0] === word.replace(/у$/, 'а'))
    const title = includeGreenAssortment(titleMatch, green)
    if (titleOnly) return title
    const description = indexed
      ? russianMatch(Prisma.sql`ads.description`, word)
      : textMatch(Prisma.sql`ads.description`, word, false, words.length === 1)
    if (hasModifier && products.includes(word)) {
      anchors.push(Prisma.sql`(${title} OR EXISTS (
        SELECT 1 FROM categories c WHERE c.id = ads.category_id AND ${indexed ? russianMatch(Prisma.sql`c.name`, word) : textMatch(Prisma.sql`c.name`, word)}
      ))`)
    }
    return Prisma.sql`(${title} OR ${description})`
  })
  // Условия продажи не должны превращать упоминание товара в общем
  // перечне ассортимента в совпадение с самим объявлением.
  if (anchors.length) conditions.push(Prisma.sql`(${Prisma.join(anchors, ' OR ')})`)
  return conditions
}
