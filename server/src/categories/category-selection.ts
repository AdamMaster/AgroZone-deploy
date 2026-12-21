import { CategoryStatus } from '@/generated/prisma/enums'

/** Archived/hidden definitions stay readable, but new listings cannot select them. */
export function canSelectCategory(category: { status: CategoryStatus; isSelectable: boolean }): boolean {
  return category.status === CategoryStatus.ACTIVE && category.isSelectable
}
