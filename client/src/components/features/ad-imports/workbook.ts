import { PRICE_UNITS } from '@/shared/constants/units'

import type { ICategory } from '../categories/types'
import { categoryOptions, columns, keys, prepareTable } from './spreadsheet'

export async function readWorkbook(file: File) {
  if (!/\.xlsx$/i.test(file.name)) throw Error('Сохраните файл в формате Excel (.xlsx).')
  if (file.size > 5 * 1024 * 1024) throw Error('Размер файла превышает 5 МБ. Оставьте только строки с товарами.')
  const { readSheet } = await import('read-excel-file/browser')
  const read = (input: File | Uint8Array) => readSheet(input, { detailed: true as const })
  const data = await read(file)
    .catch(async error => {
      if (!(error instanceof TypeError)) throw error
      const { normalizeCellFormats } = await import('./xlsx-cell-formats')
      const normalized = await normalizeCellFormats(file)
      if (!normalized) throw error
      return read(normalized)
    })
    .catch((cause: unknown) => {
      throw Error('Не удалось прочитать таблицу. Сохраните её как файл .xlsx без пароля и попробуйте ещё раз.', {
        cause
      })
    })
  const values = data.map((row, index) =>
    row.map(cell => {
      if (cell?.formula)
        throw Error('Строка ' + (index + 1) + ' содержит формулу. Вставьте в Excel её результат как значение.')
      const value = cell?.value
      if (value instanceof Date)
        throw Error('Строка ' + (index + 1) + ' содержит дату. Измените формат ячейки на текстовый.')
      return String(value ?? '')
    })
  )
  return prepareTable(values)
}

const heading = (names: string[]) =>
  names.map(value => ({ value, fontWeight: 'bold' as const, textColor: '#FFFFFF', backgroundColor: '#19355B', height: 26 }))
export async function template(categories: ICategory[]) {
  const { default: write } = await import('write-excel-file/browser')
  const widths = [36, 60, 16, 40, 44, 18, 16, 16]
  const header = heading(keys.map(key => columns[key]))
  const catalog = categoryOptions(categories).map(c => [
    c.path.join(' / '),
    c.priceUnits.map(unit => PRICE_UNITS[unit]).join(', ')
  ])
  return write([
    { sheet: 'Объявления', stickyRowsCount: 1, columns: widths.map(width => ({ width })), data: [header] },
    {
      sheet: 'Пример',
      stickyRowsCount: 1,
      columns: widths.map(width => ({ width })),
      data: [
        header,
        ['Яблоки Гала', 'Свежие яблоки из собственного сада', 85, 'Яблоки', 'г. Краснодар', 'кг', 'Да', 'Без НДС'],
        ['Картофель Гала', 'Картофель столовый, урожай этого года', 30, 'Картофель', 'г. Краснодар', 'кг', '', '']
      ]
    },
    {
      sheet: 'Справочник',
      stickyRowsCount: 1,
      columns: [{ width: 100 }, { width: 80 }],
      data: [heading(['Категория', 'Единицы цены']), ...catalog]
    },
    {
      sheet: 'Как заполнить',
      columns: [{ width: 115 }],
      data: [
        heading(['Массовое размещение на AgroZone']),
        ...[
          'Заполняйте первый лист. Одна строка — один товар. Сохраните заголовки столбцов.',
          'Для размещения нужны название, описание и местоположение. Категорию можно выбрать на сайте.',
          'Общий адрес и категорию можно применить ко всем строкам после загрузки.',
          'Цену указывайте в целых рублях. Для цены «от» укажите «Да» в соседнем поле «Цена от».',
          'НДС — «С НДС», «Без НДС» или пустая ячейка.',
          'Телефон подставляется из профиля. Выбрать другой подтверждённый номер или оставить поле пустым можно на сайте.',
          'До 100 товаров в таблице. Проверять и отправлять на модерацию можно по 20 за раз.',
          'Используйте значения без формул. Категорию можно скопировать с листа «Справочник».'
        ].map(value => [{ value, wrap: true, height: 30 }])
      ]
    }
  ]).toBlob()
}
