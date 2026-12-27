import { PRICE_UNITS, PRICE_UNITS_SHORT } from '@/shared/constants/units'
import { flattenCategories, selectableCategoryTree } from '@/shared/utils/categories'

import type { ICategory } from '../categories/types'
import { type Product, type Row, batchLimit } from './imports'

export const columns = {
  title: 'Название',
  description: 'Описание',
  price: 'Цена, ₽',
  categoryId: 'Категория',
  address: 'Местоположение',
  unit: 'Единица',
  priceFrom: 'Цена от',
  vatIncluded: 'НДС'
}
export type Column = keyof typeof columns
export type Mapping = (Column | 'skip')[]
export type Incoming = { source: 'XLSX' | 'PASTE'; products: Product[] }
export const keys = Object.keys(columns) as Column[]
const normalize = (text: string) => text.toLowerCase().replaceAll('ё', 'е').trim().replace(/\s+/g, ' ')
const headers = new Map<string, Column>(keys.map(key => [normalize(columns[key]), key]))
for (const [key, names] of Object.entries({
  title: ['название объявления', 'товар', 'наименование', 'наименование товара'],
  description: ['описание объявления'],
  address: ['адрес', 'город', 'локация'],
  price: ['цена', 'цена руб', 'цена, руб.', 'стоимость', 'цена ₽'],
  unit: ['ед. изм.', 'единица цены', 'единица измерения'],
  vatIncluded: ['с ндс']
})) {
  for (const name of names) headers.set(name, key as Column)
}
const units = new Map<string, string>([[normalize('За всю партию'), 'ITEM']])
for (const [key, name] of Object.entries(PRICE_UNITS)) {
  for (const alias of [key, name, PRICE_UNITS_SHORT[key]]) if (alias) units.set(normalize(alias), key)
}
for (const [alias, key] of Object.entries({ шт: 'PIECE', тонна: 'TON', голова: 'HEAD', м3: 'M3', литры: 'LITER' }))
  units.set(alias, key)

export function categoryOptions(tree: ICategory[]) {
  return flattenCategories(selectableCategoryTree(tree)).filter(c => !c.hasChildren)
}

export function prepareTable(data: string[][]) {
  const rows = data.filter(row => row.some(value => value.trim()))
  if (!rows.length) throw Error('В таблице нет данных')
  if (rows.length > batchLimit + 1)
    throw Error('В одной таблице до ' + batchLimit + ' товаров. Разделите список на части.')
  const width = Math.max(...rows.map(row => row.length))
  if (width > 32) throw Error('Выберите до 32 столбцов с данными о товарах.')
  const first = Array.from({ length: width }, (_, i) => rows[0][i]?.trim() ?? '')
  const detected = first.map(value => headers.get(normalize(value)))
  const header = detected.includes('title') || detected.filter(Boolean).length >= 2
  const mapping: Mapping = detected.map((key, i) => (header ? (key ?? 'skip') : (keys[i] ?? 'skip')))
  if (!header && width === 2 && rows.every(row => /^\d[\d\s.,]*\s*₽?$/.test(row[1]?.trim()))) mapping[1] = 'price'
  return { rows, first, header, mapping }
}

// Excel экранирует многострочные ячейки кавычками, а внутренние кавычки удваивает.
export function parsePaste(text: string) {
  if (text.length > 2000000) throw Error('Слишком много данных для вставки. Разделите список на части.')
  const source = text.replace(/\r\n?/g, '\n')
  const rows: string[][] = []
  let row: string[] = []
  let value = ''
  let quoted = false
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (quoted) {
      if (char !== '"') value += char
      else if (source[i + 1] === '"') {
        value += '"'
        i++
      } else quoted = false
    } else if (char === '"' && !value && (i === 0 || source[i - 1] === '\t' || source[i - 1] === '\n')) quoted = true
    else if (char === '\t' || char === '\n') {
      row.push(value)
      value = ''
      if (row.length > 32) throw Error('Выберите до 32 столбцов.')
      if (char === '\n') {
        if (row.some(v => v.trim())) rows.push(row)
        row = []
      }
      if (rows.length > batchLimit + 1) throw Error('Вставьте до ' + batchLimit + ' товаров за раз.')
    } else value += char
  }
  if (quoted) throw Error('Проверьте кавычки в последней ячейке.')
  rows.push([...row, value])
  return prepareTable(rows)
}

function flag(value: string, field: 'priceFrom' | 'vatIncluded') {
  const key = normalize(value)
  if (['да', '1', 'true'].includes(key)) return true
  if (['нет', '0', 'false'].includes(key)) return false
  if (field === 'priceFrom' && key === 'от') return true
  if (field === 'vatIncluded' && ['с ндс', 'без ндс'].includes(key)) return key === 'с ндс'
  throw Error('укажите «Да» или «Нет»')
}

function signature(product: Product) {
  return JSON.stringify(keys.map(key => String(product[key] ?? '').trim()))
}

export function previewRows(data: string[][], mapping: Mapping, header: boolean, tree: ICategory[], existing: Row[]) {
  const products: Product[] = []
  const errors: string[] = []
  const chosen = mapping.filter(key => key !== 'skip')
  if (!chosen.includes('title')) errors.push('Выберите столбец с названием.')
  if (new Set(chosen).size !== chosen.length) errors.push('Каждое поле можно выбрать только один раз.')
  const categories = new Map<string, string | null>()
  if (chosen.includes('categoryId')) {
    for (const c of categoryOptions(tree)) {
      for (const name of [c.id, c.name, c.path.join(' / ')]) {
        const key = normalize(name)
        categories.set(key, categories.has(key) && categories.get(key) !== c.id ? null : c.id)
      }
    }
  }
  const seen = new Set(existing.map(r => signature(r.payload)))
  let duplicates = 0
  if (!errors.length)
    data.forEach((row, index) => {
      if (header && index === 0) return
      const product: Product = {}
      for (const [i, key] of mapping.entries()) {
        const value = row[i]?.trim()
        if (!value || key === 'skip') continue
        try {
          switch (key) {
            case 'categoryId': {
              const category = categories.get(normalize(value))
              if (!category)
                throw Error(
                  'выберите точное название из справочника или пропустите столбец и задайте категорию в редакторе'
                )
              product.categoryId = category
              break
            }
            case 'unit': {
              const unit = units.get(normalize(value))
              if (!unit) throw Error('неизвестная единица «' + value + '»')
              product.unit = unit
              break
            }
            case 'priceFrom':
            case 'vatIncluded':
              product[key] = flag(value, key)
              break
            case 'price': {
              const amount = value.replace(/\s*(?:₽|руб\.?)$/i, '').trim()
              product.price = /^\d{1,3}(?:\s\d{3})+(?:[.,]0+)?$/.test(amount) ? amount.replace(/\s/g, '') : amount
              break
            }
            default:
              product[key] = value
          }
        } catch (error) {
          errors.push(
            'Строка ' +
              (index + 1) +
              ', ' +
              columns[key] +
              ' — ' +
              (error instanceof Error ? error.message : 'проверьте значение')
          )
        }
      }
      if (!Object.keys(product).length) return
      const json = JSON.stringify(product)
      if (json.includes('\\u0000') || new TextEncoder().encode(json).length > 32768)
        errors.push('Строка ' + (index + 1) + ' содержит недопустимые символы или превышает 32 КБ.')
      const id = signature(product)
      if (seen.has(id)) {
        duplicates++
        return
      }
      seen.add(id)
      products.push(product)
    })
  if (products.length + existing.length > batchLimit)
    errors.push('Свободных строк в таблице: ' + (batchLimit - existing.length) + '. Разделите список на части.')
  return { products, errors, duplicates }
}
