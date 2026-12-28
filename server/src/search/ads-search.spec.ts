import { describe, expect, it } from '@jest/globals'
import { buildSearchConditions, normalizeSearchWords } from './ads-search'

describe('Поиск товаров и подсказки', () => {
  it.each(['купить яблоки', 'Яблоки купить', 'ПРОДАМ яблоки', 'куплю яблоки', 'продаю яблоки'])(
    'выделяет товар в запросе «%s»',
    query => {
      expect(normalizeSearchWords(query)).toEqual(normalizeSearchWords('яблоки'))
    }
  )

  it('сохраняет самостоятельный запрос и составное название', () => {
    expect(normalizeSearchWords('купить').words).toEqual(['купить'])
    expect(normalizeSearchWords('продам крупный рогатый скот оптом').words).toEqual(['крупный рогатый скот', 'оптом'])
  })

  it('в подсказках требует совпадения товара и условия продажи в заголовке', () => {
    const { words } = normalizeSearchWords('помидры оптом')
    const conditions = buildSearchConditions(words, false, true)
    expect(conditions).toHaveLength(2)
    expect(conditions[0].sql).toContain('ads.title ~*')
    expect(conditions[1].values).toContain('%оптом%')
    expect(conditions.every(condition => !condition.sql.includes('description'))).toBe(true)
  })
})
