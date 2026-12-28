import { Injectable } from '@nestjs/common'
import { PrismaService } from '@/prisma/prisma.service'
import { escapeSearchPattern, russianMatch, supportsRussianSearch, textMatch } from './search-pattern'
import { CategoriesService } from '@/categories/categories.service'
import { buildSearchConditions, normalizeSearchWords, useRussianForProduct } from './ads-search'
import { Prisma } from '@/generated/prisma/client'

interface SearchRow {
  id: string
  slug: string
  score: number
}

interface CategoryRow extends SearchRow {
  name: string
  parent_name: string | null
  full_path: string
}

interface AdRow extends SearchRow {
  title: string
  category_full_path: string | null
}

@Injectable()
export class SearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly categories: CategoriesService
  ) {}

  async getSearchSuggestions(qRaw: string) {
    try {
      const { normalizedQuery: q, words } = normalizeSearchWords(qRaw)

      if (!q || q.length < 2) {
        return []
      }

      // Для ILIKE спецсимволы запроса (% _ \) экранируем, иначе «20%» или «а_б»
      // превращаются в шаблоны.
      const qLike = escapeSearchPattern(q)

      const indexed = supportsRussianSearch(q)
      const categoryIds = this.categories.trustedCategoryIds(q)
      const exactCategory = Prisma.sql`(c.id = ANY(${categoryIds}::text[]) OR EXISTS (
        SELECT 1 FROM unnest(c.aliases) alias WHERE lower(alias) = ${q}
      ))`
      const findCategories = (match: Prisma.Sql) =>
        this.prisma.$queryRaw<CategoryRow[]>`
        SELECT
          c.id,
          c.name,
          c.slug,
          c.full_path,
          p.name AS parent_name,
          CASE WHEN ${exactCategory} THEN 1.6 ELSE similarity(c.name, ${q}) *
          CASE
            WHEN c.name ILIKE ${qLike + '%'} THEN 1.5
            WHEN c.name ILIKE ${'%' + qLike + '%'} THEN 1.0
            ELSE 0.8
          END END AS score
        FROM categories c
        LEFT JOIN categories p ON p.id = c.parent_id
        WHERE c.status = 'ACTIVE' AND (${exactCategory} OR ${match})
        ORDER BY score DESC
        LIMIT 5
      `

      const findAds = (match: Prisma.Sql) =>
        this.prisma.$queryRaw<AdRow[]>`
        SELECT * FROM (
          SELECT DISTINCT ON (ads.title)
            ads.id,
            ads.title,
            ads.slug,
            c.full_path AS category_full_path,
            GREATEST(
              similarity(lower(ads.title), ${q}),
              word_similarity(${q}, lower(ads.title))
            ) *
            CASE
              WHEN ads.title ILIKE ${qLike + '%'} THEN 1.5
              WHEN ads.title ILIKE ${'%' + qLike + '%'} THEN 1.0
              ELSE 0.7
            END AS score
          FROM ads
          LEFT JOIN categories c ON ads.category_id = c.id
          WHERE
            ads.status = 'PUBLISHED'
            AND (ads.expires_at IS NULL OR ads.expires_at > NOW())
            AND ${match}
          ORDER BY ads.title, score DESC
        ) AS unique_ads
        ORDER BY score DESC -- ⚡ Вот теперь итоговый результат сортируется строго по качеству совпадения!
        LIMIT 10
      `
      const search = async <T>(column: Prisma.Sql, find: (match: Prisma.Sql) => Promise<T[]>) => {
        if (indexed) {
          const rows = await find(russianMatch(column, q))
          if (rows.length) return rows
        }
        return find(textMatch(column, q, true))
      }
      const suggestAds = async () => {
        if (words.length <= 1) return search(Prisma.sql`ads.title`, findAds)
        const useRussian = words.some(useRussianForProduct)
        const match = (indexed: boolean) => Prisma.join(buildSearchConditions(words, indexed, true), ' AND ')
        const rows = await findAds(match(useRussian))
        return rows.length || !useRussian ? rows : findAds(match(false))
      }
      const [categories, ads] = await Promise.all([
        categoryIds.length ? findCategories(Prisma.sql`FALSE`) : search(Prisma.sql`c.name`, findCategories),
        suggestAds()
      ])

      const categoryItems = categories.map(category => ({
        id: category.id,
        type: 'category' as const,
        rawName: category.name,
        name: category.name,
        parentName: category.parent_name,
        slug: category.slug,
        url: `/catalog/${category.full_path || category.slug}`,
        score: Number(category.score || 0)
      }))

      const adItems = ads.map(ad => ({
        id: ad.id,
        type: 'ad' as const,
        rawName: ad.title,
        name: ad.title,
        slug: ad.slug,
        url: `/catalog/${ad.category_full_path || ''}?search=${encodeURIComponent(ad.title)}`,
        score: Number(ad.score)
      }))

      return [...categoryItems, ...adItems].sort((a, b) => b.score - a.score).slice(0, 10)
    } catch (e) {
      console.error('SEARCH ERROR:', e)
      throw e
    }
  }
}
