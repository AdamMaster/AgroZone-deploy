import { ImagePlus, X } from 'lucide-react'
import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'

import { useProfile } from '@/shared/hooks'
import { photoVariantUrl } from '@/shared/utils/photo-variants'

import type { Row } from './imports'
import type { useBatch } from './use-batch'

type LocalPhoto = { file: File; url: string; rowId: string }
type Props = { rows: Row[]; busy: boolean; close: () => void; upload: ReturnType<typeof useBatch>['uploadPhotos'] }

function suggestRow(file: File, rows: Row[]) {
  if (rows.length === 1) return rows[0].id
  const name = file.name
    .replace(/\.[^.]+$/, '')
    .trim()
    .toLowerCase()
  const position = /^(\d+)(?:[_-]\d+)?$/.exec(name)
  const matches = rows.filter(
    row => row.payload.title?.trim().toLowerCase() === name || row.position === Number(position?.[1])
  )
  return matches.length === 1 ? matches[0].id : ''
}

function label(row: Row) {
  return '№' + row.position + ' · ' + (row.payload.title || 'Без названия')
}

export function ImportPhotos({ rows, busy, close, upload }: Props) {
  const { user } = useProfile()
  const limit = user?.maxUploadLimit ?? 5
  const picker = useRef<HTMLInputElement>(null)
  const urls = useRef(new Set<string>())
  const [pending, setPending] = useState<LocalPhoto[]>([])
  const [removed, setRemoved] = useState<string[]>([])
  const [progress, setProgress] = useState('')
  const [failed, setFailed] = useState(false)
  const [confirmClose, setConfirmClose] = useState(false)
  useEffect(() => {
    const active = urls.current
    return () => active.forEach(url => URL.revokeObjectURL(url))
  }, [])
  function discard(items: LocalPhoto[]) {
    for (const item of items) {
      URL.revokeObjectURL(item.url)
      urls.current.delete(item.url)
    }
    setPending(prev => prev.filter(item => !items.includes(item)))
  }
  function choose(files: File[]) {
    if (pending.length + files.length > 100) return toast.error('Выберите до 100 фотографий за раз')
    const bad = files.find(file => !file.type.startsWith('image/') || file.type === 'image/svg+xml' || !file.size)
    if (bad) return toast.error('Проверьте формат файла «' + bad.name + '»')
    const photos = files.map(file => {
      const url = URL.createObjectURL(file)
      urls.current.add(url)
      return { file, url, rowId: suggestRow(file, rows) }
    })
    setPending(prev => [...prev, ...photos])
  }
  const jobs = rows
    .map(row => {
      const images = row.images ?? []
      const keep = images.flatMap((url, i) => (removed.includes(url) ? [] : [i]))
      const files = pending.filter(p => p.rowId === row.id).map(p => p.file)
      return {
        id: row.id,
        position: row.position,
        keep,
        files,
        total: keep.length + files.length,
        changed: keep.length !== images.length || files.length > 0
      }
    })
    .filter(job => job.changed)
  const over = jobs.find(job => job.total > limit)
  const unassigned = pending.filter(item => !item.rowId).length
  const blocked = !!over || !!unassigned || !jobs.length
  async function send() {
    let completed = 0
    let success = false
    const total = jobs.reduce((sum, job) => sum + Math.max(1, job.files.length), 0)
    setProgress('Сохранение…')
    setFailed(false)
    await upload(
      jobs,
      (id, files) => {
        completed += Math.max(1, files.length)
        setProgress('Сохранено ' + completed + ' из ' + total)
        const old = rows.find(row => row.id === id)?.images ?? []
        setRemoved(previous => previous.filter(url => !old.includes(url)))
        discard(pending.filter(item => files.includes(item.file)))
      },
      () => {
        success = true
        toast.success('Фотографии сохранены')
      }
    )
    if (success) close()
    else {
      setProgress('')
      setFailed(true)
    }
  }
  function cancel() {
    if (busy) return
    if (pending.length || removed.length) setConfirmClose(true)
    else close()
  }
  return (
    <Dialog
      open
      onOpenChange={open => {
        if (!open) cancel()
      }}
    >
      <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-xl' showCloseButton={!busy}>
        <DialogTitle className='pr-7'>
          {rows.length === 1 ? 'Фото · ' + label(rows[0]) : 'Фотографии объявлений'}
        </DialogTitle>
        {rows.length > 1 && (
          <p>
            Для строки №3 подойдут имена 3.jpg, 3_1.jpg или точное название товара. Проверьте привязку перед
            сохранением.
          </p>
        )}
        <fieldset className='min-w-0 space-y-3' disabled={busy}>
          <input
            hidden
            ref={picker}
            type='file'
            accept='image/*'
            multiple
            onChange={event => {
              const files = Array.from(event.target.files ?? [])
              event.target.value = ''
              if (files.length) choose(files)
            }}
          />
          <div className='flex flex-wrap items-center gap-2'>
            <Button variant='outline' onClick={() => picker.current?.click()}>
              <ImagePlus />
              Выбрать фото
            </Button>
            <span className='text-gray-500'>До {limit} фото на объявление</span>
          </div>
          {pending.map(photo => (
            <div key={photo.url} className='flex items-center gap-2'>
              <Image
                unoptimized
                width={64}
                height={64}
                className='size-16 rounded-lg object-cover'
                src={photo.url}
                alt={photo.file.name}
              />
              <div className='min-w-0 flex-1'>
                <p className='truncate'>{photo.file.name}</p>
                {rows.length > 1 && (
                  <Select
                    disabled={busy}
                    value={photo.rowId || null}
                    onValueChange={(id: string | null) => {
                      if (id) setPending(prev => prev.map(item => (item === photo ? { ...item, rowId: id } : item)))
                    }}
                  >
                    <SelectTrigger aria-label={'Строка для ' + photo.file.name} className='w-full'>
                      <SelectValue placeholder='Выберите объявление'>
                        {(id: string | null) => {
                          const row = rows.find(r => r.id === id)
                          return row ? label(row) : 'Выберите объявление'
                        }}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {rows.map(row => (
                        <SelectItem key={row.id} value={row.id}>
                          {label(row)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
              <Button
                variant='outline'
                size='icon-lg'
                aria-label={'Убрать ' + photo.file.name}
                onClick={() => discard([photo])}
              >
                <X />
              </Button>
            </div>
          ))}
          {rows.map(
            row =>
              !!row.images?.length && (
                <div key={row.id}>
                  {rows.length > 1 && <p className='mb-2'>{label(row)}</p>}
                  <div className='flex flex-wrap gap-2'>
                    {row.images.map((url, i) => (
                      <button
                        type='button'
                        key={url}
                        className='relative'
                        aria-label={
                          (removed.includes(url) ? 'Вернуть' : 'Убрать') +
                          ' фото ' +
                          (i + 1) +
                          ' строки ' +
                          row.position
                        }
                        onClick={() =>
                          setRemoved(prev => (prev.includes(url) ? prev.filter(u => u !== url) : [...prev, url]))
                        }
                      >
                        <Image
                          unoptimized
                          src={photoVariantUrl(url, 400)}
                          width={88}
                          height={88}
                          className='size-22 rounded-lg object-cover'
                          alt={'Фото ' + (i + 1)}
                        />
                        {removed.includes(url) ? (
                          <span className='absolute inset-0 grid place-items-center rounded-lg bg-black/60 text-white'>
                            Вернуть
                          </span>
                        ) : (
                          <X className='absolute top-1 right-1 size-6 rounded-full bg-black/60 p-1 text-white' />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )
          )}
        </fieldset>
        <div className='bg-background sticky bottom-0 space-y-2 py-2'>
          {unassigned > 0 && <p role='status'>Выберите объявление для фото: {unassigned}</p>}
          {over && (
            <p role='alert' className='text-red-700'>
              В строке №{over.position} выбрано {over.total} фото. Допустимо до {limit}.
            </p>
          )}
          {failed && (
            <p role='alert'>Часть изменений не сохранена. Проверьте оставшиеся фотографии и повторите попытку.</p>
          )}
          <div className='flex flex-wrap gap-2'>
            <Button disabled={busy || blocked} onClick={send}>
              {busy ? progress : 'Сохранить фото'}
            </Button>
            <Button disabled={busy} variant='outline' onClick={cancel}>
              Отмена
            </Button>
          </div>
        </div>
        <ConfirmDialog
          open={confirmClose}
          onOpenChange={setConfirmClose}
          title='Закрыть без сохранения?'
          description='Оставшиеся изменения фотографий будут потеряны.'
          confirmLabel='Закрыть'
          destructive
          onConfirm={close}
        />
      </DialogContent>
    </Dialog>
  )
}
