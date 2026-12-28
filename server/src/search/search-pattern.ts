import { Prisma } from '@/generated/prisma/client'
import { formsFor, wordFormPattern } from './word-forms'
import { synonymsFor, tractorModelPattern } from './synonyms'

export function escapeSearchPattern(value: string) {
  return value.replace(/[\\%_]/g, '\\$&')
}

// Только кириллица. Ограничиваем длину, чтобы размер выражения оставался
// предсказуемым. Границы слова исключают совпадения внутри длинных слов.
export function singleTypoPattern(word: string) {
  if (!/^[а-яё]{5,24}$/u.test(word)) return undefined
  const variants = new Set<string>()
  const letter = '[а-яё]'
  for (let i = 0; i < word.length; i++) {
    const before = word.slice(0, i)
    const after = word.slice(i + 1)
    variants.add(before + after)
    variants.add(before + letter + after)
    variants.add(before + letter + word.slice(i))
    if (i + 1 < word.length && word[i] !== word[i + 1]) {
      variants.add(before + word[i + 1] + word[i] + word.slice(i + 2))
    }
  }
  variants.add(word + letter)
  return `\\y(?:${[...variants].join('|')})\\y`
}

// Для коротких слов, артикулов и слов с проверенными формами сохраняем
// точное сопоставление. Предлоги могут давать пустой tsquery.
export function supportsRussianSearch(word: string) {
  return (
    /^[а-яё]{3,}$/u.test(word) &&
    !wordFormPattern(word) &&
    !synonymsFor(word) &&
    !['для', 'при', 'над', 'под', 'без', 'или', 'как', 'что', 'это', 'есть', 'все', 'ещё', 'еще'].includes(word)
  )
}

export function russianMatch(column: Prisma.Sql, word: string) {
  return Prisma.sql`to_tsvector('pg_catalog.russian', coalesce(${column}, '')) @@ plainto_tsquery('pg_catalog.russian', ${word})`
}

export function textMatch(column: Prisma.Sql, word: string, allowTypos = false, useFormIndex = false) {
  const model = tractorModelPattern(word)
  if (model) return Prisma.sql`${column} ~* ${model}`
  const group = synonymsFor(word)
  const forms = group?.pattern ?? wordFormPattern(word)
  if (forms) {
    const terms = group?.terms ?? formsFor(word)
    if (useFormIndex && terms.every(term => /^[а-яё]{3,}$/u.test(term))) {
      const query = terms.join(' | ')
      return Prisma.sql`(to_tsvector('pg_catalog.russian', coalesce(${column}, '')) @@ to_tsquery('pg_catalog.russian', ${query}) AND ${column} ~* ${forms})`
    }
    return Prisma.sql`${column} ~* ${forms}`
  }
  const pattern = `%${escapeSearchPattern(word)}%`
  if (!allowTypos) return Prisma.sql`${column} ILIKE ${pattern}`
  const typo = singleTypoPattern(word)
  if (typo) return Prisma.sql`(${column} ILIKE ${pattern} OR ${column} ~* ${typo})`
  if (word.length >= 4) return Prisma.sql`(${column} ILIKE ${pattern} OR ${column} % ${word})`
  return Prisma.sql`${column} ILIKE ${pattern}`
}
