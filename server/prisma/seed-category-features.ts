import { Prisma, type PrismaClient } from '../src/generated/prisma/client'
import { canonicalUnit, normalizeUnits } from '../src/categories/measurement-units'
import type { CategoryFeatureInput } from './data/categories'

type SeedFeature = CategoryFeatureInput & { description?: string }

/**
 * Identity is scoped to a category and its immutable JSON key. Existing
 * database IDs are retained; retired definitions remain available for old ads.
 */
export function categoryFeatureUpsertArgs(
  categoryId: string,
  feature: SeedFeature,
  index: number
): Prisma.CategoryFeatureUpsertArgs {
  const definition = {
    label: feature.label,
    description: feature.description ?? null,
    type: feature.type,
    min: feature.min ?? null,
    max: feature.max ?? null,
    required: false,
    filterable: feature.filterable ?? true,
    placeholder: feature.placeholder ?? null,
    unit: feature.unit ? canonicalUnit(feature.unit) : null,
    units: normalizeUnits(feature.units?.length ? feature.units : feature.unit ? [feature.unit] : []),
    options: feature.options ?? Prisma.JsonNull,
    sortOrder: feature.sortOrder ?? index
  }

  return {
    where: { categoryId_name: { categoryId, name: feature.name } },
    create: {
      id: categoryId + ':' + feature.name,
      categoryId,
      name: feature.name,
      ...definition
    },
    update: definition
  }
}

export async function seedCategoryFeatures(
  prisma: PrismaClient,
  categoryId: string,
  features: readonly SeedFeature[] = []
): Promise<void> {
  if (!features.length) return

  await prisma.$transaction(
    features.map((feature, index) =>
      prisma.categoryFeature.upsert(categoryFeatureUpsertArgs(categoryId, feature, index))
    )
  )
}
