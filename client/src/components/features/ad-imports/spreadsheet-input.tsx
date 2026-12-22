import { ClipboardPaste, Download, FileSpreadsheet } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogTitle,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui'
import { Textarea } from '@/components/ui/textarea'

import { useCategories } from '../categories/hooks/use-categories'
import type { Row } from './imports'
import { type Incoming, type Mapping, columns, keys, parsePaste, previewRows } from './spreadsheet'
import { readWorkbook, template } from './workbook'

interface Props {
  existing?: Row[]
  disabled: boolean
  onImport: (data: Incoming) => Promise<void> | void
}
type Table = ReturnType<typeof parsePaste> & { source: Incoming['source'] }
const empty: Row[] = []
function explain(error: unknown) {
  toast.error(error instanceof Error ? error.message : 'Не удалось обработать таблицу')
}

export function SpreadsheetInput({ existing = empty, disabled, onImport }: Props) {
  const { categories, isLoadingCategories } = useCategories()
  const [table, setTable] = useState<Table>()
  const [pasting, setPasting] = useState(false)
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const locked = disabled || loading
  const preview = useMemo(
    () => (table ? previewRows(table.rows, table.mapping, table.header, categories, existing) : null),
    [table, existing, categories]
  )
  function paste(value: string) {
    try {
      setTable({ ...parsePaste(value), source: 'PASTE' })
      setPasting(false)
    } catch (error) {
      explain(error)
    }
  }
  useEffect(() => {
    function handle(event: ClipboardEvent) {
      if (
        locked ||
        table ||
        pasting ||
        event.defaultPrevented ||
        !anchor.current?.getClientRects().length ||
        document.querySelector('[role="dialog"]')
      )
        return
      const value = event.clipboardData?.getData('text/plain')
      if (!value || (!value.includes('\t') && !value.trim().includes('\n'))) return
      if (event.target instanceof HTMLInputElement && !value.includes('\t')) return
      if (event.target instanceof HTMLElement && event.target.closest('textarea,[contenteditable=true]')) return
      event.preventDefault()
      paste(value)
    }
    document.addEventListener('paste', handle)
    return () => document.removeEventListener('paste', handle)
  }, [locked, pasting, table])
  async function perform(task: () => Promise<void>) {
    setLoading(true)
    try {
      await task()
    } catch (error) {
      explain(error)
    } finally {
      setLoading(false)
    }
  }
  async function download() {
    const blob = await template(categories)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'AgroZone — объявления.xlsx'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
  function reset() {
    setTable(undefined)
    setText('')
    setPasting(false)
  }
  return (
    <div ref={anchor} className='flex flex-wrap gap-2'>
      <input
        hidden
        ref={file}
        type='file'
        accept='.xlsx'
        onChange={event => {
          const selected = event.target.files?.[0]
          event.target.value = ''
          if (selected) void perform(async () => setTable({ ...(await readWorkbook(selected)), source: 'XLSX' }))
        }}
      />
      <Button disabled={locked} variant='outline' onClick={() => file.current?.click()}>
        <FileSpreadsheet />
        Загрузить Excel
      </Button>
      <Button disabled={locked} variant='outline' onClick={() => setPasting(true)}>
        <ClipboardPaste />
        Вставить таблицу
      </Button>
      <Button disabled={locked || !categories.length} variant='outline' onClick={() => perform(download)}>
        <Download />
        {!loading ? 'Скачать шаблон' : 'Обрабатываем…'}
      </Button>

      <Dialog
        open={pasting || !!table}
        onOpenChange={open => {
          if (!open && !locked) reset()
        }}
      >
        <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-2xl'>
          <DialogTitle>{table ? 'Проверка таблицы' : 'Вставка из таблицы'}</DialogTitle>
          {pasting && (
            <>
              <p>Скопируйте ячейки из Excel или Google Таблиц и вставьте сюда. Можно вместе с заголовками.</p>
              <Textarea
                autoFocus
                value={text}
                onChange={e => setText(e.target.value)}
                placeholder='Название, описание, цена…'
                className='max-h-60'
              />
              <Button variant='secondary' disabled={!text.trim()} onClick={() => paste(text)} className='w-fit'>
                Продолжить
              </Button>
            </>
          )}
          {table && preview && (
            <>
              <label className='flex items-center gap-2'>
                <Checkbox checked={table.header} onCheckedChange={header => setTable({ ...table, header })} />
                Первая строка содержит заголовки
              </label>
              <ScrollArea
                horizontal
                className='max-h-[42dvh] min-w-0 rounded-lg border [&>[data-slot=scroll-area-viewport]]:max-h-[inherit]'
              >
                <table className='w-full text-left text-sm'>
                  <thead className='bg-background sticky top-0'>
                    <tr>
                      {table.first.map((name, i) => (
                        <th className='max-w-64 min-w-40 p-2' key={i}>
                          <span className='mb-2 block truncate font-normal text-gray-500'>
                            {table.header && name ? name : 'Столбец ' + (i + 1)}
                          </span>
                          <Select
                            value={table.mapping[i]}
                            onValueChange={(key: Mapping[number] | null) => {
                              if (key)
                                setTable({
                                  ...table,
                                  mapping: table.mapping.map((prev, index) => (index === i ? key : prev))
                                })
                            }}
                          >
                            <SelectTrigger
                              aria-label={'Поле столбца ' + (i + 1)}
                              className='h-10! rounded-md font-medium'
                            >
                              <SelectValue>
                                {(key: Mapping[number]) => (key === 'skip' ? 'Пропустить' : columns[key])}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value='skip'>Пропустить</SelectItem>
                              {keys.map(key => (
                                <SelectItem key={key} value={key}>
                                  {columns[key]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.slice(Number(table.header)).map((row, i) => (
                      <tr key={i} className='border-t'>
                        {table.mapping.map((key, j) => (
                          <td
                            key={j}
                            className={'max-w-64 p-2 align-top break-words ' + (key === 'skip' ? 'text-gray-400' : '')}
                          >
                            <div className='line-clamp-3'>{row[j]}</div>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollArea>
              {table.mapping.includes('skip') && (
                <p>
                  Пропущенные столбцы:{' '}
                  {table.mapping
                    .flatMap((key, i) => (key === 'skip' ? [(table.header && table.first[i]) || i + 1] : []))
                    .join(', ')}
                </p>
              )}
              {preview.duplicates > 0 && <p>Пропущено совпадающих строк: {preview.duplicates}</p>}
              {preview.errors.length > 0 && (
                <ScrollArea className='max-h-28 min-w-0 pr-2 [&>[data-slot=scroll-area-viewport]]:max-h-[inherit]'>
                  <ul className='text-red-700' role='alert'>
                    {preview.errors.map((error, i) => (
                      <li key={i}>{error}</li>
                    ))}
                  </ul>
                </ScrollArea>
              )}
              {!preview.products.length && !preview.errors.length && <p>Нет новых строк для добавления.</p>}
              {table.mapping.includes('categoryId') && !categories.length && (
                <p>
                  {isLoadingCategories
                    ? 'Загружаем категории…'
                    : 'Справочник категорий недоступен. Повторите загрузку.'}
                </p>
              )}
              <div className='flex flex-wrap gap-2'>
                <Button
                  variant='secondary'
                  disabled={locked || !!preview.errors.length || !preview.products.length}
                  onClick={() =>
                    perform(async () => {
                      await onImport({ source: table.source, products: preview.products })
                      reset()
                    })
                  }
                >
                  Добавить в таблицу ({preview.products.length})
                </Button>
                <Button variant='outline' disabled={locked} onClick={reset}>
                  Отмена
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
