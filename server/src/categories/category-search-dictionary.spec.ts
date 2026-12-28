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
  parent: null,
  isSelectable: true,
  _count: { children: 0 }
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

  it('учитывает назначение, состояние и количество независимо от порядка слов', () => {
    const catalog = [
      ...categories,
      category('cat_0umoswa', 'Аренда спецтехники'),
      category('cat_1rps3f4', 'Семена зерновых и зернобобовых культур'),
      category('cat_0wtf5fu', 'Кукуруза'),
      category('cat_0ilnm76', 'Сушёные овощи, фрукты, сухофрукты'),
      category('cat_1gzr2wi', 'Семена овощных культур'),
      category('cat_onion_sets', 'Лук-севок'),
      category('cat_seed_potato', 'Семенной картофель'),
      category('cat_seed_garlic', 'Посадочный чеснок'),
      category('cat_1j97q8l', 'Лук зелёный (перо)'),
      category('cat_1mqk3yg', 'Лук репчатый')
    ]
    const index = buildTrustedCategoryIndex(catalog)
    const cases = [
      ['cat_0umoswa', 'трактор в аренду', 'сдам трактор МТЗ-82', 'аренда трактора'],
      ['cat_0umoswa', 'комбайн напрокат'],
      ['cat_1rps3f4', 'кукуруза для посева', 'посевная кукуруза', 'семена кукурузы'],
      ['cat_0ilnm76', 'яблоки сушёные', 'сушёные яблоки', 'продам 10 кг сушёных груш'],
      ['cat_1gs2dw7', 'продам 20 тонн картошки', 'картофель 20 т', '20 кг картофеля'],
      ['cat_1gzr2wi', 'морковь на посев', 'семена лука'],
      ['cat_onion_sets', 'лук-севок', 'севок лука', 'лук на посадку'],
      ['cat_seed_potato', 'куплю 3 тонны семенного картофеля', 'картофель на посадку'],
      ['cat_seed_garlic', 'чеснок на посадку', 'посадочный чеснок'],
      ['cat_1j97q8l', 'лук зелёный', 'зелёный лук', 'лук на перо'],
      ['cat_1mqk3yg', 'лук репчатый'],
      ['cat_0wtf5fu', 'кукуруза'],
      ['cat_1a5miey', 'трактор МТЗ-82'],
      ['cat_0tie794', 'яблоки на сок']
    ]
    for (const [id, ...queries] of cases) {
      for (const query of queries) {
        expect(matchCategoryTerm(normalizeCategoryTerm(query), index)?.[1].map(item => item.id)).toEqual([id])
      }
    }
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

  it('оставляет общий алиас раздела для уточнения в дереве категорий', async () => {
    const parent = {
      ...category('animals', 'С/х животные', ['Сельхозживотные']),
      isSelectable: false,
      _count: { children: 1 }
    }
    const prisma = {
      category: { findMany: jest.fn().mockResolvedValue([...categories, parent]) },
      categoryTerm: { findMany: jest.fn().mockResolvedValue([]) }
    }
    const embeddings = { getQueryEmbedding: jest.fn() }
    const service = new CategoriesService(prisma as never, embeddings as never, { get: () => undefined } as never)
    await service.reloadTermCache()
    expect(await service.searchBySemantic('сельхозживотные')).toEqual([])
    expect(embeddings.getQueryEmbedding).not.toHaveBeenCalled()
  })

  it('объединяет параллельные запросы и сбрасывает результаты после обновления словаря', async () => {
    const prisma = {
      category: { findMany: jest.fn().mockResolvedValue(categories) },
      categoryTerm: {
        findMany: jest.fn().mockResolvedValue([
          { term: 'фруктовый сад', embedding: [1], category: apples },
          { term: 'поле', embedding: [0.9], category: potatoes }
        ])
      }
    }
    const embeddings = { getQueryEmbedding: jest.fn().mockResolvedValue([1]) }
    const service = new CategoriesService(prisma as never, embeddings as never, { get: () => undefined } as never)
    await service.reloadTermCache()
    const [first, second] = await Promise.all([
      service.searchBySemantic('фрукты', 1),
      service.searchBySemantic('ФРУКТЫ', 2)
    ])
    expect(first).toHaveLength(1)
    expect(second).toHaveLength(2)
    expect(embeddings.getQueryEmbedding).toHaveBeenCalledTimes(1)
    await service.reloadTermCache()
    await service.searchBySemantic('фрукты')
    expect(embeddings.getQueryEmbedding).toHaveBeenCalledTimes(2)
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
