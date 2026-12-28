import { describe, expect, it } from '@jest/globals'
import { CATEGORIES_DATA, type CategoryInput } from '../../prisma/data/categories'
import {
  buildTrustedCategoryIndex,
  matchCategoryTerm,
  normalizeCategoryTerm
} from '../categories/category-search-dictionary'
import { SEARCH_SYNONYMS, splitSearchWords, synonymsFor, tractorModelPattern } from './synonyms'

describe('Синонимы и сокращения каталога', () => {
  const flatten = (items: CategoryInput[]): CategoryInput[] =>
    items.flatMap(item => [item, ...flatten(item.children ?? [])])
  const categories = flatten(CATEGORIES_DATA)
  const leaves = categories.filter(item => item.isSelectable && item.status === 'active')
  const index = buildTrustedCategoryIndex(
    leaves.map(item => ({
      id: item.id,
      name: item.name,
      slug: item.id,
      aliases: item.aliases ?? [],
      parent: null
    }))
  )

  it('проверяет все группы по действующим конечным категориям и не перезаписывает чужие термины', () => {
    for (const [id, terms] of Object.entries(SEARCH_SYNONYMS)) {
      expect(leaves.some(item => item.id === id)).toBe(true)
      for (const term of terms) {
        expect(synonymsFor(term)?.id).toBe(id)
        expect(index.get(normalizeCategoryTerm(term))?.map(item => item.id)).toContain(id)
      }
    }
  })

  it('учитывает словоформы и составные названия', () => {
    expect(synonymsFor('картошки')).toBe(synonymsFor('картофелем'))
    expect(synonymsFor('томатами')).toBe(synonymsFor('помидоров'))
    expect(splitSearchWords('крупный рогатый скот оптом')).toEqual(['крупный рогатый скот', 'оптом'])
    expect(splitSearchWords('трактор беларус 82 с доставкой')).toEqual(['трактор', 'беларус 82', 'с', 'доставкой'])
    expect(synonymsFor('гречка')).not.toBe(synonymsFor('гречиха'))
    expect(matchCategoryTerm('семена томатов', index)?.[1][0].id).toBe('cat_1gzr2wi')
    expect(matchCategoryTerm('беларус 82', index)?.[1][0].id).toBe('cat_1a5miey')
  })

  it('сопоставляет марку и номер модели целиком', () => {
    const source = tractorModelPattern('мтз-82')!
    const pattern = new RegExp(source.replaceAll('\\y', '\\b').replaceAll('[[:space:]-]', '[\\s-]'), 'iu')
    // В JavaScript граница слова не учитывает кириллицу. Для проверки
    // полного названия заменяем границы PostgreSQL на начало и конец.
    const exact = new RegExp('^' + pattern.source.replaceAll('\\b', '') + '$', 'iu')
    for (const title of ['МТЗ-82', 'МТЗ 82', 'Беларус 82', 'Belarus-82', 'MTZ82']) {
      expect(exact.test(title)).toBe(true)
    }
    for (const title of ['МТЗ-80', 'МТЗ-820', 'Беларус 82.1', 'МТЗ-82-1', '82']) {
      expect(exact.test(title)).toBe(false)
    }
  })
})
