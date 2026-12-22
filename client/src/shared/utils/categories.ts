import { ICategory } from '@/components/features/ads/types/ad.types'

export interface IFlatCategory {
  id: string
  priceUnits: string[]
  name: string
  path: string[]
  searchTerms: string[]
  // Есть ли у категории подкатегории — раньше подсказки поиска в
  // CategoryCascader не различали листовые и промежуточные категории:
  // клик по категории с детьми молча закрывал список и ничего не выбирал
  // (categoryId оставался пустым), выглядело как будто клик не сработал.
  // Теперь по этому флагу рендерим разное поведение/подсказку для таких
  // пунктов (см. CategoryCascader).
  hasChildren: boolean
}

// categoryFeatures здесь раньше тоже прокидывался, но нигде не читался
// (CategoryCascader использует flattenCategories только ради path и
// hasChildren) — убран вместе с полем в ICategory (см. комментарий в
// categories.types.ts), лишний повод его тут держать пропал.
export const flattenCategories = (
  cats: ICategory[],
  parentPath: string[] = [],
  parentTerms: string[] = []
): IFlatCategory[] => {
  return cats.flatMap((cat): IFlatCategory[] => {
    const currentPath = [...parentPath, cat.name]
    const searchTerms = [...parentTerms, cat.name, ...(cat.aliases ?? [])]
    const hasChildren = !!cat.children?.length

    const current: IFlatCategory = {
      id: cat.id,
      priceUnits: cat.priceUnits,
      name: cat.name,
      path: currentPath,
      searchTerms,
      hasChildren
    }

    const children = hasChildren ? flattenCategories(cat.children!, currentPath, searchTerms) : []

    return [current, ...children]
  })
}

export const getPathToCategory = (categories: ICategory[], targetId: string): string[] => {
  for (const cat of categories) {
    if (cat.id === targetId) return [cat.id]
    if (cat.children) {
      const path = getPathToCategory(cat.children, targetId)
      if (path.length > 0) return [cat.id, ...path]
    }
  }
  return []
}

export const findCategoryById = (cats: ICategory[], id: string): ICategory | null => {
  for (const cat of cats) {
    if (cat.id === id) return cat
    if (cat.children) {
      const found = findCategoryById(cat.children, id)
      if (found) return found
    }
  }
  return null
}

/** Preserve the public tree for browsing; prune only the new-ad selection tree. */
export function selectableCategoryTree(categories: readonly ICategory[]): ICategory[] {
  return categories.flatMap(category => {
    if (category.status && category.status !== 'ACTIVE') return []
    if (!category.children?.length) return category.isSelectable === false ? [] : [category]
    const children = selectableCategoryTree(category.children)
    return children.length ? [{ ...category, children }] : []
  })
}
