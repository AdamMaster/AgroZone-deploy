import { expect, it } from '@jest/globals'
import { CategoryStatus } from '@/generated/prisma/enums'
import { CATEGORIES_DATA, validateCategories, type CategoryInput } from '../../prisma/data/categories'
import { categoryMetadata, categoryRedirectUpdates } from '../../prisma/seed-category-metadata'
import { canSelectCategory } from './category-selection'

const leaf = (id: string, patch: Partial<CategoryInput> = {}): CategoryInput => ({
  id,
  name: id,
  slug: id,
  sortOrder: 0,
  status: 'active',
  isSelectable: true,
  version: 1,
  children: [],
  priceUnits: ['ITEM'],
  ...patch
})

it('preserves metadata including aliases and explicit version in the seed', () => {
  expect(
    categoryMetadata(leaf('old', { status: 'archived', isSelectable: false, version: 3, aliases: ['Синоним'] }))
  ).toEqual({
    status: CategoryStatus.ARCHIVED,
    isSelectable: false,
    version: 3,
    aliases: ['Синоним']
  })
  expect(categoryMetadata(CATEGORIES_DATA[0]).isSelectable).toBe(false)
})

it('resolves redirects after both categories have been created, preserving actual database IDs', () => {
  const resolved = new Map([
    ['old', { id: 'existing-old', redirectToCategoryId: null }],
    ['new', { id: 'existing-new', redirectToCategoryId: null }]
  ])
  expect(
    categoryRedirectUpdates(
      [leaf('old', { status: 'archived', isSelectable: false, redirectToCategoryId: 'new' }), leaf('new')],
      resolved
    )
  ).toEqual([{ where: { id: 'existing-old' }, data: { redirectToCategory: { connect: { id: 'existing-new' } } } }])
  expect(categoryRedirectUpdates([leaf('old'), leaf('new')], resolved)).toEqual([])
})

it('rejects invalid metadata, missing targets and redirect cycles in the source', () => {
  const invalid = validateCategories([
    leaf('invalid', { version: 0, status: 'hidden', aliases: ['Повтор', 'повтор'] }),
    leaf('missing', { redirectToCategoryId: 'unknown' }),
    leaf('cycle1', { redirectToCategoryId: 'cycle2' }),
    leaf('cycle2', { redirectToCategoryId: 'cycle1' })
  ])
  expect(invalid.some(issue => issue.code === 'INVALID_CATEGORY_METADATA' && issue.severity === 'error')).toBe(true)
  expect(invalid.filter(issue => issue.code === 'INVALID_CATEGORY_REDIRECT')).toHaveLength(3)
})

it('allows new placement in active selectable categories only', () => {
  expect(canSelectCategory({ status: CategoryStatus.ACTIVE, isSelectable: true })).toBe(true)
  expect(canSelectCategory({ status: CategoryStatus.ACTIVE, isSelectable: false })).toBe(false)
  expect(canSelectCategory({ status: CategoryStatus.HIDDEN, isSelectable: false })).toBe(false)
  expect(canSelectCategory({ status: CategoryStatus.ARCHIVED, isSelectable: false })).toBe(false)
})

it('rejects a selectable leaf below a hidden parent', () => {
  const hidden = leaf('parent', { status: 'hidden', isSelectable: false, children: [leaf('child')] })
  expect(validateCategories([hidden])).toEqual(
    expect.arrayContaining([expect.objectContaining({ code: 'INVALID_CATEGORY_METADATA', severity: 'error' })])
  )
})
