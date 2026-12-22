'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { Button, Skeleton } from '@/components/ui'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'

import { toastMessageHandler } from '@/shared/utils'

import { useAdPhones } from '../ads/components/ad-phone-field'
import { BatchEditor } from './batch-editor'
import { type Batch, imports, newRows } from './imports'
import { SpreadsheetInput } from './spreadsheet-input'

const dates = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
})

export function ImportWorkspace() {
  const { defaultPhone, isLoading } = useAdPhones()
  const [page, setPage] = useState(1)
  const [batch, open] = useState<Batch | null>(null)
  const [importing, setImporting] = useState(false)
  const [toRemove, setToRemove] = useState<Parameters<typeof imports.remove>[0] | null>(null)
  const client = useQueryClient()
  const refresh = () => client.invalidateQueries({ queryKey: ['ad-imports'] })
  const list = useQuery({ queryKey: ['ad-imports', page], queryFn: () => imports.list(page), enabled: !batch })
  const start = useMutation({
    mutationFn: async (id?: string) => (id ? imports.get(id) : { ...(await imports.create()), rows: [] }),
    onSuccess: data => open(data),
    onError: toastMessageHandler
  })
  const remove = useMutation({
    mutationFn: imports.remove,
    onError: toastMessageHandler,
    onSuccess: () => {
      setToRemove(null)
      if (list.data?.length === 1 && page > 1) setPage(page - 1)
      return refresh()
    }
  })
  if (batch)
    return (
      <BatchEditor
        key={batch.id}
        initial={batch}
        close={() => {
          open(null)
          setPage(1)
          void refresh()
        }}
      />
    )
  const pending = isLoading || importing || start.isPending || remove.isPending
  return (
    <div className='space-y-5'>
      <p className='text-gray-600'>
        Одна строка — одно объявление. Категорию и местоположение можно выбрать сразу для нескольких товаров.
      </p>
      <div className='bg-background flex flex-wrap items-center gap-2'>
        <Button variant='secondary' disabled={pending} onClick={() => start.mutate(undefined)}>
          <Plus />
          Создать таблицу
        </Button>
        <SpreadsheetInput
          disabled={pending}
          onImport={async ({ source, products }) => {
            setImporting(true)
            try {
              const rows = newRows(products, defaultPhone)
              open({ ...(await imports.create(source)), rows, incoming: true })
            } finally {
              setImporting(false)
            }
          }}
        />
      </div>
      {list.isLoading && <Skeleton className='h-20' />}
      {list.isError && (
        <Button variant='outline' onClick={() => list.refetch()}>
          Повторить загрузку
        </Button>
      )}
      {!!list.data?.length && (
        <section>
          <h3 className='mb-2 font-semibold'>Мои таблицы</h3>
          <div className='bg-background overflow-hidden rounded-xl border'>
            <table className='w-full text-left text-sm'>
              <thead className='bg-gray-50'>
                <tr>
                  <th scope='col' className='px-3 py-3 font-medium'>
                    Дата изменения
                  </th>
                  <th scope='col' className='px-2 py-3 text-center font-medium'>
                    Объявлений
                  </th>
                  <th scope='col' className='w-23 px-3 py-3'>
                    <span className='sr-only'>Действия</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.data.map(item => (
                  <tr key={item.id} className='border-t transition-colors hover:bg-gray-50/40'>
                    <td className='px-3 py-3'>
                      <button
                        type='button'
                        disabled={pending}
                        onClick={() => start.mutate(item.id)}
                        className='text-left hover:underline disabled:opacity-50'
                      >
                        {dates.format(new Date(item.updatedAt))}
                      </button>
                    </td>
                    <td className='px-2 py-3 text-center tabular-nums'>{item._count.rows}</td>
                    <td className='px-3 py-2'>
                      <div className='flex justify-end gap-1'>
                        <Button
                          size='icon-lg'
                          variant='outline'
                          disabled={pending}
                          title='Открыть таблицу'
                          aria-label={'Открыть таблицу от ' + dates.format(new Date(item.updatedAt))}
                          onClick={() => start.mutate(item.id)}
                        >
                          <ChevronRight />
                        </Button>
                        <Button
                          size='icon-lg'
                          variant='outline'
                          disabled={pending}
                          title='Удалить таблицу'
                          aria-label={'Удалить таблицу от ' + dates.format(new Date(item.updatedAt))}
                          onClick={() => setToRemove(item)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <div className='flex gap-2'>
        {page > 1 && (
          <Button variant='outline' onClick={() => setPage(page - 1)}>
            Назад
          </Button>
        )}
        {list.data?.length === 20 && (
          <Button variant='outline' onClick={() => setPage(page + 1)}>
            Далее
          </Button>
        )}
        {page > 1 && list.data?.length === 0 && <span>Больше таблиц нет</span>}
      </div>
      <ConfirmDialog
        open={!!toRemove}
        onOpenChange={open => {
          if (!open) setToRemove(null)
        }}
        title='Удалить таблицу?'
        description='Таблица и её черновики будут удалены. Отправленные объявления и их фотографии сохранятся.'
        confirmLabel='Удалить'
        pendingLabel='Удаляем…'
        destructive
        isPending={remove.isPending}
        onConfirm={() => {
          if (toRemove) remove.mutate(toRemove)
        }}
      />
    </div>
  )
}
