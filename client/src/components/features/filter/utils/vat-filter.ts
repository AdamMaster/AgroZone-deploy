export type VatOption = 'included' | 'excluded'
export type VatFilter = VatOption | 'specified'

export const VAT_OPTIONS: ReadonlyArray<{ value: VatOption; label: string }> = [
  { value: 'included', label: 'С НДС' },
  { value: 'excluded', label: 'Без НДС' }
]

export function parseVatFilter(value: unknown): VatFilter | undefined {
  return value === 'included' || value === 'excluded' || value === 'specified' ? value : undefined
}

export function isVatSelected(value: VatFilter | undefined, option: VatOption): boolean {
  return value === 'specified' || value === option
}

export function toggleVatFilter(value: VatFilter | undefined, option: VatOption): VatFilter | undefined {
  if (value === option) return undefined
  if (value === 'specified') return option === 'included' ? 'excluded' : 'included'
  return value ? 'specified' : option
}
