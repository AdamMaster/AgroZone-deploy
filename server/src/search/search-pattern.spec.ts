import { describe, expect, it } from '@jest/globals'
import { singleTypoPattern, supportsRussianSearch } from './search-pattern'
import { wordFormPattern } from './word-forms'

describe('Поиск по отдельному слову заголовка', () => {
  it.each(['картофль', 'картофелль', 'картофаль', 'картофлеь'])('учитывает одну ошибку в «%s»', query => {
    const pattern = singleTypoPattern(query)
    expect(pattern).toBeDefined()
    // В PostgreSQL граница слова обозначается \y, в JavaScript проверяем само слово.
    const word = new RegExp('^' + pattern!.slice(2, -2) + '$', 'iu')
    expect(word.test('Картофель')).toBe(true)
    expect(word.test('Картофельные')).toBe(false)
    expect(word.test('Картофелина')).toBe(false)
  })

  it.each(['лук', 'мтз-82', '20%', 'а_б', 'а'.repeat(25)])('не расширяет запрос «%s»', query => {
    expect(singleTypoPattern(query)).toBeUndefined()
  })
})

describe('Словоформы товаров', () => {
  it('использует русский индекс для новых слов, сохраняя проверенные формы и артикулы', () => {
    expect(supportsRussianSearch('удобрениями')).toBe(true)
    for (const word of ['сыром', 'сливки', 'яблоко', 'мтз-82', 'для', '20%']) {
      expect(supportsRussianSearch(word)).toBe(false)
    }
  })

  it.each([
    ['яблоко', 'яблоки', 'яблок', 'яблоками'],
    ['картофель', 'картофеля', 'картофелем'],
    ['слива', 'сливы', 'сливам'],
    ['сливки', 'сливок', 'сливками']
  ])('ищет одинаковые формы для «%s»', (...words) => {
    const pattern = wordFormPattern(words[0])
    expect(pattern).toBeDefined()
    for (const word of words) expect(wordFormPattern(word)).toBe(pattern)
  })

  it('различает целые слова и соседние товары', () => {
    const plums = wordFormPattern('сливы')!
    const pattern = new RegExp('^' + plums.slice(2, -2) + '$', 'iu')
    expect(pattern.test('Слива')).toBe(true)
    expect(pattern.test('Сливки')).toBe(false)
    expect(pattern.test('Сливочное')).toBe(false)
    expect(wordFormPattern('сливки')).not.toBe(plums)
    expect(wordFormPattern('томат')).not.toContain('автомат')
  })
})
