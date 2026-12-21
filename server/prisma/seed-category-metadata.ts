import { CategoryStatus as DbCategoryStatus, Prisma, type PrismaClient } from '../src/generated/prisma/client'
import type { CategoryInput, CategoryStatus } from './data/categories'

const statusMap: Record<CategoryStatus, DbCategoryStatus> = {
  active: DbCategoryStatus.ACTIVE,
  hidden: DbCategoryStatus.HIDDEN,
  archived: DbCategoryStatus.ARCHIVED
}

export function categoryMetadata(category: Pick<CategoryInput, 'status' | 'isSelectable' | 'version' | 'aliases'>) {
  return {
    status: statusMap[category.status],
    isSelectable: category.isSelectable,
    version: category.version,
    aliases: category.aliases ?? []
  } satisfies Pick<Prisma.CategoryUncheckedCreateInput, 'status' | 'isSelectable' | 'version' | 'aliases'>
}

export type ResolvedCategory = { id: string; redirectToCategoryId: string | null }

/** Redirect targets can appear later in the tree. Resolve them after all categories exist. */
export function categoryRedirectUpdates(
  categories: readonly CategoryInput[],
  resolved: ReadonlyMap<string, ResolvedCategory>
): Prisma.CategoryUpdateArgs[] {
  return categories.flatMap(category => {
    const row = resolved.get(category.id)
    if (!row) throw new Error('Unresolved category ID: ' + category.id)
    const target = category.redirectToCategoryId ? resolved.get(category.redirectToCategoryId) : undefined
    if (category.redirectToCategoryId && !target)
      throw new Error('Unresolved redirect target: ' + category.redirectToCategoryId)
    if (target?.id === row.id) throw new Error('Category cannot redirect to itself: ' + category.id)
    const redirectToCategoryId = target?.id ?? null
    const update: Prisma.CategoryUpdateArgs[] =
      redirectToCategoryId !== row.redirectToCategoryId
        ? [
            {
              where: { id: row.id },
              data: {
                redirectToCategory: redirectToCategoryId
                  ? { connect: { id: redirectToCategoryId } }
                  : { disconnect: true }
              }
            }
          ]
        : []
    return [...update, ...categoryRedirectUpdates(category.children ?? [], resolved)]
  })
}

export async function seedCategoryRedirects(
  prisma: PrismaClient,
  categories: readonly CategoryInput[],
  resolved: ReadonlyMap<string, ResolvedCategory>
): Promise<void> {
  const updates = categoryRedirectUpdates(categories, resolved)
  if (updates.length) await prisma.$transaction(updates.map(args => prisma.category.update(args)))
}
