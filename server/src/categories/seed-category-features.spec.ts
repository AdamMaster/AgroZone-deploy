import { describe, expect, it, jest } from '@jest/globals'
import type { PrismaClient } from '@/generated/prisma/client'
import { categoryFeatureUpsertArgs, seedCategoryFeatures } from '../../prisma/seed-category-features'

const feature = {
  id: 'template-id',
  name: 'package_size',
  label: 'Фасовка',
  type: 'NUMBER' as const,
  units: ['кг', 'г'],
  min: 1
}

describe('category feature identity', () => {
  it('uses a category-scoped identity independent of changing labels and preset IDs', () => {
    const first = categoryFeatureUpsertArgs('cat_a', feature, 0)
    const renamed = categoryFeatureUpsertArgs(
      'cat_a',
      { ...feature, id: 'new-template-id', label: 'Масса упаковки' },
      1
    )
    const other = categoryFeatureUpsertArgs('cat_b', feature, 0)

    expect(first.where).toEqual({ categoryId_name: { categoryId: 'cat_a', name: 'package_size' } })
    expect(first.create.id).toBe(renamed.create.id)
    expect(first.create.id).not.toBe(other.create.id)
    expect(renamed.update).toMatchObject({ label: 'Масса упаковки', sortOrder: 1, units: ['кг', 'г'], min: 1 })
    expect(renamed.update).not.toHaveProperty('id')
    expect(renamed.update).not.toHaveProperty('name')
    expect(renamed.update).not.toHaveProperty('categoryId')
  })

  it('only upserts supplied definitions and does not delete retired features', async () => {
    const upsert = jest.fn()
    const transaction = jest.fn()
    const prisma = { categoryFeature: { upsert }, $transaction: transaction } as unknown as PrismaClient

    await seedCategoryFeatures(prisma, 'cat_a', [feature])
    await seedCategoryFeatures(prisma, 'cat_a', [])
    expect(upsert).toHaveBeenCalledTimes(1)
    expect(upsert).toHaveBeenCalledWith(categoryFeatureUpsertArgs('cat_a', feature, 0))
    expect(transaction).toHaveBeenCalledTimes(1)
  })
})
