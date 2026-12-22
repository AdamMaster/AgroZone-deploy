import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { FetchError } from '@/shared/fetch/fetch-error'
import { toastMessageHandler } from '@/shared/utils'
import { compressImage } from '@/shared/utils/compress-image'

import { IMAGE_COMPRESSION, MAX_IMAGE_SIZE } from '../ads/constants/ads.constants'
import { type Batch, BatchWriter, type Product, type Result, type Row, imports } from './imports'

export function useBatch(initial: Batch) {
  const client = useQueryClient()
  const [writer] = useState(() => new BatchWriter(initial))
  const [rows, setRows] = useState(initial.rows)
  const latest = useRef(initial.rows)
  const pending = useRef<Promise<void> | null>(null)
  const dirty = useRef(!!initial.incoming)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const lastSave = useRef(0)
  const [status, setStatus] = useState<'clean' | 'dirty' | 'saving' | 'failed' | 'conflict'>('clean')
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState<Result[]>([])
  const { data: refreshed } = useQuery({
    queryKey: ['ad-import-status', initial.id],
    queryFn: () => imports.statuses(initial.id),
    enabled: !busy && rows.some(row => !!row.submittedAt && !!row.adId),
    refetchInterval: 30000
  })
  useEffect(() => {
    if (!refreshed) return
    const submitted = new Map(refreshed.map(row => [row.id, row]))
    let changed = false
    const next = latest.current.map(row => {
      const current = submitted.get(row.id)
      if (!row.submittedAt || !current || (row.adId === current.adId && row.ad?.status === current.ad?.status)) return row
      changed = true
      return { ...row, adId: current.adId, ad: current.ad, images: [] }
    })
    if (changed) {
      latest.current = next
      setRows(next)
    }
  }, [refreshed])
  const report = useCallback((error: unknown) => {
    if (error instanceof FetchError && error.statusCode === 409) setStatus('conflict')
    else if (dirty.current) setStatus('failed')
    toastMessageHandler(error instanceof Error ? error : new Error('Не удалось выполнить запрос'))
  }, [])

  const save = useCallback(async () => {
    clearTimeout(timer.current)
    if (pending.current) return pending.current
    const drain = async () => {
      while (dirty.current) {
        const snapshot = latest.current
        setStatus('saving')
        lastSave.current = Date.now()
        await writer.save(snapshot)
        dirty.current = latest.current !== snapshot
      }
      setStatus('clean')
    }
    pending.current = drain().finally(() => {
      pending.current = null
    })
    return pending.current
  }, [writer])

  useEffect(() => {
    if (dirty.current) void save().catch(report)
    function warn(event: BeforeUnloadEvent) {
      if (dirty.current) {
        event.preventDefault()
        event.returnValue = true
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
      clearTimeout(timer.current)
      if (dirty.current) void save().catch(report)
    }
  }, [report, save])

  const change = useCallback(
    (next: Row[]) => {
      latest.current = next
      dirty.current = true
      setRows(next)
      setResults([])
      setStatus('dirty')
      clearTimeout(timer.current)
      // Оставляем запас под ручные сохранения при лимите 15 запросов в минуту.
      timer.current = setTimeout(() => void save().catch(report), Math.max(1200, lastSave.current + 4500 - Date.now()))
    },
    [report, save]
  )

  const update = useCallback(
    (id: string, patch: Product) => {
      change(latest.current.map(row => (row.id === id ? { ...row, payload: { ...row.payload, ...patch } } : row)))
    },
    [change]
  )

  async function run(task?: () => void | Promise<void>) {
    if (busy) return
    setBusy(true)
    try {
      await save()
      await task?.()
    } catch (error) {
      report(error)
    } finally {
      setBusy(false)
    }
  }
  function uploadPhotos(jobs: PhotoJob[], saved: (id: string, files: File[]) => void, done: () => void) {
    return run(async () => {
      setResults([])
      for (const job of jobs) {
        let row = latest.current.find(item => item.id === job.id)
        if (!row || row.submittedAt) throw Error('Строка недоступна для изменения')
        let keep = job.keep
        // До четырёх файлов по 10 МБ в пределах лимита nginx. Без параллельной распаковки снимков.
        for (let i = 0; i < Math.max(1, job.files.length); i += 4) {
          const originals = job.files.slice(i, i + 4)
          const files: File[] = []
          for (const file of originals) {
            const compressed = await compressImage(file, IMAGE_COMPRESSION)
            if (compressed.size > MAX_IMAGE_SIZE) throw Error(file.name + ' превышает 10 МБ после сжатия')
            files.push(compressed)
          }
          const updated = await writer.savePhotos(row, keep, files)
          latest.current = latest.current.map(item => (item.id === updated.id ? updated : item))
          setRows(latest.current)
          saved(job.id, originals)
          row = updated
          keep = updated.images.map((_, index) => index)
        }
      }
      done()
    })
  }

  function process(rowIds: string[], action: 'validate' | 'submit') {
    return run(async () => {
      const confirmed =
        action === 'submit'
          ? results.flatMap(row =>
              row.confirmed && row.match && rowIds.includes(row.id) ? [{ rowId: row.id, adId: row.match.id }] : []
            )
          : []
      const result = await imports.process(initial.id, writer.revision, rowIds, action, confirmed)
      if (action === 'submit' && result.rows.some(row => row.match))
        toast.warning('Появились новые совпадения. Проверьте отмеченные строки.')
      writer.revision = result.revision
      setResults(previous =>
        action === 'submit' ? [...previous.filter(item => !rowIds.includes(item.id)), ...result.rows] : result.rows
      )
      const sent = new Map(result.rows.filter(row => row.submittedAt).map(row => [row.id, row]))
      if (!sent.size) return
      latest.current = latest.current.map(row => {
        const item = sent.get(row.id)
        return item
          ? { ...row, adId: item.adId, submittedAt: item.submittedAt, ad: item.adId ? { status: 'PENDING' } : null }
          : row
      })
      setRows(latest.current)
      toast.success('Отправлено на модерацию: ' + sent.size)
      for (const key of ['my-ads', 'my-ads-status-counts']) void client.invalidateQueries({ queryKey: [key] })
    })
  }
  function confirmMatch(id: string, confirmed: boolean) {
    setResults(previous => previous.map(item => (item.id === id ? { ...item, confirmed } : item)))
  }
  return {
    rows,
    change,
    update,
    process,
    uploadPhotos,
    status,
    busy,
    run,
    results,
    confirmMatch,
    clearResults: () => setResults([])
  }
}

export type PhotoJob = { id: string; keep: number[]; files: File[] }
