import type { PriceUnit } from '@/generated/prisma/client'
import { categoryProfiles } from './catalog-profiles'

// ITEM всегда означает весь лот. Первый пункт задаёт единицу по умолчанию.
export function categoryPriceUnits(id: string, units: PriceUnit[]): PriceUnit[] {
  const supply = categoryProfiles.get(id)?.supply
  const result = [...new Set(units)]
  if (!supply) return result
  if (!result.includes('ITEM')) result.push('ITEM')
  if (supply.units !== 'гол.' && !result.includes('HEAD') && !result.includes('PIECE')) {
    const lot = result.indexOf('ITEM')
    result.splice(lot === 0 ? result.length : lot, 0, 'PIECE')
  }
  return result
}
