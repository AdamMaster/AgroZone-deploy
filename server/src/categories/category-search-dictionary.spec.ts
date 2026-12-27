/// <reference types="jest" />
import { CategoriesService } from './categories.service'
import { CATEGORIES_DATA, type CategoryInput } from '../../prisma/data/categories'
import {
  CATEGORY_SEARCH_TERMS,
  buildTrustedCategoryIndex,
  matchCategoryTerm,
  normalizeCategoryTerm
} from './category-search-dictionary'

const category = (id: string, name: string, aliases: string[] = []) => ({
  id,
  name,
  slug: id,
  aliases,
  parent: null
})

describe('Словарь выбора категории', () => {
  const tractors = category('cat_1a5miey', 'Тракторы сельскохозяйственные')
  const serviceCategory = category('rent', 'Аренда спецтехники')
  const apples = category('cat_0tie794', 'Яблоки')
  const potatoes = category('cat_1gs2dw7', 'Картофель')
  const categories = [tractors, serviceCategory, apples, potatoes]

  it('привязывает проверенные термины к существующим доступным разделам каталога', () => {
    const flatten = (items: CategoryInput[]): CategoryInput[] =>
      items.flatMap(item => [item, ...flatten(item.children ?? [])])
    const byId = new Map(flatten(CATEGORIES_DATA).map(item => [item.id, item]))
    for (const id of Object.keys(CATEGORY_SEARCH_TERMS)) {
      expect(byId.get(id)).toEqual(expect.objectContaining({ status: 'active', isSelectable: true }))
    }
  })

  it('нормализует буквы, регистр, разделители и пробелы', () => {
    expect(normalizeCategoryTerm('  МТЗ–82 ')).toBe('мтз 82')
    expect(normalizeCategoryTerm('Сушёные   фрукты')).toBe('сушеные фрукты')
  })

  it('отделяет назначение товара от названия и исправляет однозначные опечатки', () => {
    const seeds = category('cat_1rps3f4', 'Семена зерновых и зернобобовых культур')
    const corn = category('cat_0wtf5fu', 'Кукуруза')
    const index = buildTrustedCategoryIndex([...categories, seeds, corn])
    expect(matchCategoryTerm('семена кукурузы', index)?.[1]).toEqual([seeds])
    expect(matchCategoryTerm('кукуруза', index)?.[1]).toEqual([corn])
    expect(matchCategoryTerm('продам картофель 5 тонн', index)?.[1]).toEqual([potatoes])
    expect(matchCategoryTerm('яблаки', index)?.[1]).toEqual([apples])
    expect(matchCategoryTerm('аренда трактора', index)).toBeUndefined()
    expect(matchCategoryTerm('яблоки картофель', index)).toBeUndefined()
  })

  it('сохраняет обоснованную неоднозначность сорта', () => {
    expect(
      buildTrustedCategoryIndex(categories)
        .get('гала')
        ?.map(item => item.id)
    ).toEqual([apples.id, potatoes.id])
  })

  it('точный проверенный термин указывает на товар без запроса к модели', async () => {
    const embeddings = { getQueryEmbedding: jest.fn() }
    const prisma = {
      category: { findMany: jest.fn().mockResolvedValue(categories) },
      categoryTerm: {
        findMany: jest.fn().mockResolvedValue([
          { term: 'трактор', embedding: [1], category: serviceCategory },
          { term: 'тракторы', embedding: [1], category: tractors }
        ])
      }
    }
    const service = new CategoriesService(prisma as never, embeddings as never, { get: () => undefined } as never)
    await service.reloadTermCache()
    for (const q of ['трактор', 'МТЗ-82', 'Тракторы сельскохозяйственные']) {
      await expect(service.searchBySemantic(q)).resolves.toEqual([expect.objectContaining({ id: tractors.id })])
    }
    expect(embeddings.getQueryEmbedding).not.toHaveBeenCalled()
    await expect(service.searchBySemantic('гала')).resolves.toHaveLength(2)
  })

  it('отбрасывает конфликтующий с проверенным словарём сгенерированный термин', async () => {
    const prisma = {
      category: { findMany: jest.fn().mockResolvedValue(categories) },
      categoryTerm: {
        findMany: jest.fn().mockResolvedValue([
          { term: 'трактор', embedding: [1], category: serviceCategory },
          { term: 'тракторы', embedding: [1], category: tractors }
        ])
      }
    }
    const embeddings = { getQueryEmbedding: jest.fn().mockResolvedValue([1]) }
    const service = new CategoriesService(prisma as never, embeddings as never, { get: () => undefined } as never)
    await service.reloadTermCache()
    const result = await service.searchBySemantic('трактр')
    expect(result.map(item => item.id)).toEqual([tractors.id])
  })
})
