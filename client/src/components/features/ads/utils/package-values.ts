// Числовые варианты фасовки используют одну выбранную единицу измерения.
export function packageValueRows(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value]
  const rows = values.map(item => (typeof item === 'number' || typeof item === 'string' ? String(item) : ''))
  return rows.length ? rows : ['']
}

export function parsePackageValues(values: unknown[]): number[] | undefined {
  const parsed: number[] = []
  for (const raw of values) {
    if (raw == null || (typeof raw === 'string' && !raw.trim())) continue
    const text = typeof raw === 'string' ? raw.trim().replace(',', '.') : undefined
    if (text !== undefined && !/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) return undefined
    if (typeof raw !== 'number' && text === undefined) return undefined
    const value = typeof raw === 'number' ? raw : Number(text)
    if (!Number.isFinite(value) || value <= 0) return undefined
    parsed.push(value)
  }
  return [...new Set(parsed)]
}

// Допускаем промежуточный ввод дроби (например, «1,»), но запрещаем буквы и второй разделитель.
export function isPackageValueInput(value: string): boolean {
  return /^\d*(?:[.,]\d*)?$/.test(value)
}
