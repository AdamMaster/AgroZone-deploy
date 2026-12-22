import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Copy, Edit, Images, Plus, Trash2 } from 'lucide-react'
import { memo, useMemo, useState } from 'react'

import { Button, Checkbox, Input } from '@/components/ui'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { StatusBadge } from '@/components/ui/status-badge'
import { Textarea } from '@/components/ui/textarea'

import { AD_STATUS_LABELS } from '@/shared/constants/ad-statuses'
import { PRICE_UNITS_SHORT } from '@/shared/constants/units'
import { flattenCategories } from '@/shared/utils'

import { useAdPhones } from '../ads/components/ad-phone-field'
import { AdStatusBadge } from '../ads/components/ad-status-badge'
import { useCategories } from '../categories/hooks/use-categories'
import { ImportPhotos } from './import-photos'
import { type Batch, type Product, type Row, batchLimit, imports, newRows, submissionLimit } from './imports'
import { ProductDetails } from './product-details'
import { SpreadsheetInput } from './spreadsheet-input'
import { useBatch } from './use-batch'

const saveLabels = {
  clean: 'Сохранено',
  saving: 'Сохраняем…',
  dirty: 'Есть изменения',
  failed: 'Ошибка сохранения',
  conflict: 'Таблицу изменили в другой вкладке. Скопируйте свои правки перед обновлением.'
}
const columns = 'gap-2 @min-[590px]:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_100px_116px]'

const Fields = memo(function Fields({ row, onChange }: { row: Row; onChange: (id: string, patch: Product) => void }) {
  const { payload: p, position, id } = row
  return (
    <>
      <Input
        className='h-10 px-3 text-sm sm:h-10'
        aria-label={'Название ' + position}
        placeholder='Название'
        value={p.title ?? ''}
        onChange={e => onChange(id, { title: e.target.value })}
      />
      <Textarea
        aria-label={'Описание ' + position}
        className='max-h-40 min-h-10 resize-y px-3 text-sm'
        rows={1}
        placeholder='Описание'
        value={p.description ?? ''}
        onChange={e => onChange(id, { description: e.target.value })}
      />
      <Input
        className='h-10 px-3 text-sm tabular-nums sm:h-10'
        aria-label={'Цена ' + position}
        inputMode='numeric'
        placeholder='Цена, ₽'
        value={p.price ?? ''}
        onChange={e => onChange(id, { price: e.target.value })}
      />
    </>
  )
})

function MatchPreview({ batchId, rows }: { batchId: string; rows: Row[] }) {
  const candidates = rows.filter(
    row => typeof row.payload.title === 'string' && row.payload.title.trim() && row.payload.title.length <= 512
  )
  const products = candidates.map(({ payload }) => ({ title: payload.title, categoryId: payload.categoryId }))
  const { data, isError } = useQuery({
    queryKey: ['import-matches', batchId, products],
    queryFn: () => imports.matches(products),
    enabled: products.length > 0,
    staleTime: 30000,
    gcTime: 60000,
    retry: false,
    refetchOnWindowFocus: false
  })
  if (isError) return <p role='status'>Сейчас не удалось найти совпадения. Повторим при проверке объявлений.</p>
  if (!data?.length) return null
  return (
    <p role='status' className='rounded-lg bg-amber-100 p-3 text-sm text-amber-900'>
      Возможные совпадения с вашими объявлениями ({data.length}). Строки:{' '}
      {data.map(item => candidates[item.index].position).join(', ')}. Нажмите «Проверить объявления», чтобы решить,
      какие разместить повторно.
    </p>
  )
}

export function BatchEditor({ initial, close }: { initial: Batch; close: () => void }) {
  const { defaultPhone } = useAdPhones()
  const { rows, change, update, process, uploadPhotos, status, busy, run, results, confirmMatch, clearResults } =
    useBatch(initial)
  const [photoIds, setPhotoIds] = useState<string[]>([])
  const { categories, isLoadingCategories } = useCategories()
  const names = useMemo(() => new Map(flattenCategories(categories).map(c => [c.id, c.name])), [categories])
  const [details, setDetails] = useState<Row[]>([])
  const [checked, setChecked] = useState<string[]>([])
  const [toRemove, setToRemove] = useState<Row | null>(null)
  const drafts = rows.filter(row => !row.submittedAt)
  const selected = drafts.filter(row => checked.includes(row.id))
  const targets = selected.length ? selected : drafts
  const valid = results.filter(item => !item.errors.length && !item.submittedAt)
  const ready = valid.filter(item => !item.match || item.confirmed)
  const matches = valid.filter(item => item.match)
  const failed = results.filter(item => item.errors.length)
  const conflict = status === 'conflict'
  const full = rows.length >= batchLimit
  const changeSelection = (ids: string[]) => {
    clearResults()
    setChecked(ids)
  }
  function add(payload: Product) {
    const [row] = newRows([payload], defaultPhone, rows.at(-1)?.position)
    const position = row.position
    change([...rows, row])
    requestAnimationFrame(() =>
      document.querySelector<HTMLInputElement>('[aria-label="Название ' + position + '"]')?.focus()
    )
  }
  function removeRow(id: string) {
    change(rows.filter(row => row.id !== id))
    setChecked(previous => previous.filter(key => key !== id))
    setToRemove(null)
  }
  function apply(patch: Product) {
    change(
      rows.map(row => {
        if (!details.includes(row)) return row
        const changed = patch.categoryId && patch.categoryId !== row.payload.categoryId
        return { ...row, payload: { ...row.payload, ...(changed ? { features: {} } : {}), ...patch } }
      })
    )
    setDetails([])
  }
  function addEmpty() {
    const common = { ...drafts.at(-1)?.payload }
    delete common.title
    delete common.description
    delete common.price
    delete common.features
    add(common)
  }
  return (
    <div data-wide-profile-content className='@container w-full min-w-0 space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <Button variant='outline' disabled={busy || conflict} onClick={() => run(close)}>
          <ArrowLeft />
          Мои таблицы
        </Button>
        <span
          role='status'
          className={conflict || status === 'failed' ? 'text-sm text-red-700' : 'text-sm text-gray-500'}
        >
          {saveLabels[status]}
        </span>
        {conflict ? (
          <Button onClick={() => location.reload()}>Обновить</Button>
        ) : (
          status !== 'clean' && (
            <Button disabled={busy || status === 'saving'} onClick={() => run()}>
              Сохранить
            </Button>
          )
        )}
      </div>
      {status === 'clean' && !valid.length && !failed.length && drafts.length > 0 && (
        <MatchPreview batchId={initial.id} rows={drafts} />
      )}
      <fieldset disabled={busy || conflict} className='min-w-0 space-y-3'>
        {!rows.length && (
          <div className='bg-background rounded-xl border p-3'>
            <SpreadsheetInput
              existing={rows}
              disabled={busy || conflict}
              onImport={({ products }) => {
                changeSelection([])
                change([...rows, ...newRows(products, defaultPhone, rows.at(-1)?.position)])
              }}
            />
          </div>
        )}
        {!!drafts.length && (
          <div className='flex flex-wrap items-center gap-3 rounded-xl border bg-gray-50/40 p-3'>
            <label className='flex items-center gap-2 text-sm'>
              <Checkbox
                checked={selected.length === drafts.length}
                indeterminate={!!selected.length && selected.length !== drafts.length}
                onCheckedChange={v => changeSelection(v ? drafts.map(r => r.id) : [])}
              />
              Выбрать все
            </label>
            <Button disabled={!categories.length} variant='outline' onClick={() => setDetails(targets)}>
              {selected.length ? 'Изменить выбранные (' + selected.length + ')' : 'Общие данные для всех'}
            </Button>
            <Button variant='outline' onClick={() => setPhotoIds(targets.map(row => row.id))}>
              <Images />
              Добавить фото
            </Button>
          </div>
        )}
        {!categories.length && !!drafts.length && (
          <p>{isLoadingCategories ? 'Загружаем категории…' : 'Не удалось загрузить категории. Обновите страницу.'}</p>
        )}
        {!rows.length && (
          <p>Добавьте первый товар. Следующие строки унаследуют его категорию, адрес и условия продажи.</p>
        )}
        {!!rows.length && (
          <div className='bg-background divide-y rounded-xl border'>
            {!!drafts.length && (
              <div
                className={columns + ' rounded-t-xl bg-gray-50 py-3 pr-3 pl-15 text-sm font-medium @min-[590px]:grid'}
              >
                <span>Название</span>
                <span>Описание</span>
                <span>Цена, ₽</span>
              </div>
            )}
            {rows.map(row => {
              const { id, position, payload: p } = row
              const result = results.find(item => item.id === id)
              if (row.submittedAt)
                return (
                  <div key={id} className='flex flex-wrap items-center justify-between gap-2 bg-gray-50/30 p-3 text-sm'>
                    <span className='break-all'>
                      {position}. {p.title}
                    </span>
                    <AdStatusBadge status={row.adId ? (row.ad?.status ?? 'PENDING') : null} />
                  </div>
                )
              const info = [
                names.get(p.categoryId ?? ''),
                p.address,
                p.priceFrom ? 'Цена от' : null,
                p.unit ? (PRICE_UNITS_SHORT[p.unit] ?? 'За всё') : null,
                p.vatIncluded == null ? null : p.vatIncluded ? 'С НДС' : 'Без НДС'
              ]
                .filter(Boolean)
                .join(' · ')
              return (
                <div className={checked.includes(id) ? 'bg-gray-50/40 p-3' : 'p-3'} key={id}>
                  <div className='flex items-start gap-2'>
                    <label className='flex min-h-10 w-10 shrink-0 items-center gap-1 text-sm tabular-nums'>
                      <Checkbox
                        aria-label={'Выбрать строку ' + position}
                        checked={checked.includes(id)}
                        onCheckedChange={v => changeSelection(v ? [...checked, id] : checked.filter(key => key !== id))}
                      />
                      {position}
                    </label>
                    <div className='min-w-0 flex-1'>
                      <div className={columns + ' grid'}>
                        <Fields row={row} onChange={update} />
                        <div className='flex items-start gap-1'>
                          <Button
                            size='icon-lg'
                            variant='outline'
                            title='Изменить объявление'
                            aria-label={'Изменить строку ' + position}
                            disabled={!categories.length}
                            onClick={() => setDetails([row])}
                          >
                            <Edit />
                          </Button>
                          <Button
                            size='icon-lg'
                            variant='outline'
                            title='Дублировать'
                            aria-label={'Дублировать строку ' + position}
                            disabled={full}
                            onClick={() => add({ ...p })}
                          >
                            <Copy />
                          </Button>
                          <Button
                            size='icon-lg'
                            variant='outline'
                            title='Удалить'
                            aria-label={'Удалить строку ' + position}
                            onClick={() => {
                              if (!Object.keys(p).length && !row.images?.length) removeRow(id)
                              else setToRemove(row)
                            }}
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      </div>
                      <div className='mt-2 flex flex-wrap items-center gap-x-3 gap-y-2'>
                        <Button
                          size='sm'
                          variant='outline'
                          aria-label={'Фото строки ' + position}
                          onClick={() => setPhotoIds([id])}
                        >
                          <Images />
                          Фото{row.images?.length ? ' (' + row.images.length + ')' : ''}
                        </Button>
                        {info && <span className='text-muted-foreground min-w-0 text-sm break-words'>{info}</span>}
                        {!info && (
                          <span className='text-muted-foreground text-sm'>Категория и местоположение не указаны</span>
                        )}
                        {result && (
                          <StatusBadge
                            className='ml-auto'
                            tone={
                              result.errors.length ? 'error' : result.match && !result.confirmed ? 'warning' : 'success'
                            }
                          >
                            {result.errors.length
                              ? 'Ошибка'
                              : result.match && !result.confirmed
                                ? 'Совпадение'
                                : 'Готово'}
                          </StatusBadge>
                        )}
                      </div>
                      {result?.match ? (
                        <div className='mt-2 space-y-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-950'>
                          <p className='break-words'>
                            Похожее объявление — «{result.match.title}» · {AD_STATUS_LABELS[result.match.status]} ·{' '}
                            {result.match.address}
                          </p>
                          <label className='flex cursor-pointer items-center gap-2 font-medium'>
                            <Checkbox
                              checked={!!result.confirmed}
                              onCheckedChange={value => confirmMatch(id, !!value)}
                            />
                            Разместить как отдельное объявление
                          </label>
                        </div>
                      ) : (
                        !!result?.errors.length && (
                          <p className='mt-2 text-sm text-red-700'>{result.errors.join('. ')}</p>
                        )
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
        {!full && (
          <Button variant='outline' onClick={addEmpty}>
            <Plus />
            Добавить строку
          </Button>
        )}
        {!!drafts.length && (
          <div className='bg-background sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3 py-3 md:bottom-0'>
            <span className='text-sm' role='status'>
              {valid.length || failed.length
                ? 'Новых: ' +
                  (valid.length - matches.length) +
                  ' · Возможных совпадений: ' +
                  matches.length +
                  ' · С ошибками: ' +
                  failed.length
                : targets.length > submissionLimit
                  ? 'Выберите до 20 строк за раз'
                  : 'К проверке: ' + targets.length}
            </span>
            {ready.length ? (
              <Button
                size='lg'
                variant='secondary'
                onClick={() =>
                  process(
                    ready.map(r => r.id),
                    'submit'
                  )
                }
              >
                На модерацию ({ready.length})
              </Button>
            ) : (
              <Button
                disabled={targets.length > submissionLimit}
                variant='secondary'
                onClick={() =>
                  process(
                    targets.map(r => r.id),
                    'validate'
                  )
                }
              >
                {busy ? 'Подождите…' : 'Проверить объявления'}
              </Button>
            )}
          </div>
        )}
      </fieldset>
      {!!photoIds.length && (
        <ImportPhotos
          rows={drafts.filter(row => photoIds.includes(row.id))}
          busy={busy}
          upload={uploadPhotos}
          close={() => setPhotoIds([])}
        />
      )}
      {!!details.length && (
        <ProductDetails rows={details} categories={categories} apply={apply} close={() => setDetails([])} />
      )}
      <ConfirmDialog
        open={!!toRemove}
        onOpenChange={open => {
          if (!open) setToRemove(null)
        }}
        title={'Удалить строку №' + (toRemove?.position ?? '') + '?'}
        description='Черновик и его фотографии будут удалены.'
        confirmLabel='Удалить'
        destructive
        onConfirm={() => {
          if (toRemove) removeRow(toRemove.id)
        }}
      />
    </div>
  )
}
