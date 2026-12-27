import type { PriceUnit } from '@/generated/prisma/client'
import { categoryProfiles } from './catalog-profiles'

// ITEM всегда означает весь лот. Первый пункт задаёт единицу по умолчанию.
export function categoryPriceUnits(id: string, units: PriceUnit[]): PriceUnit[] {
  const profile = categoryProfiles.get(id)
  const supply = profile?.supply
  const result = [...new Set(units)]
  if (!supply) return result
  if (!result.includes('ITEM')) result.push('ITEM')
  if (supply.units !== 'гол.' && !result.includes('HEAD')) {
    const packaged = profile.main.split(' ').includes('packaging_type')
    const ordered = result.filter(unit => !['ITEM', 'PIECE', 'PACKAGE'].includes(unit))
    if (packaged && ordered.length === 0 && supply.units.startsWith('кг')) ordered.push('KG')
    return [...ordered, 'PIECE', ...(packaged ? ['PACKAGE' as const] : []), 'ITEM']
  }
  return result
}
