import { api } from '@/shared/api'

export type Product = {
  title?: string
  description?: string
  categoryId?: string
  price?: string | number | null
  unit?: string
  priceFrom?: boolean
  vatIncluded?: boolean | null
  phone?: string
  address?: string
  lat?: number
  lng?: number
  region?: string
  regionIsoCode?: string
  locality?: string
  localityFiasId?: string
  features?: Record<string, unknown>
}
export type Row = {
  id: string
  position: number
  payload: Product
  images?: string[]
  submittedAt?: string | null
  adId?: string | null
  ad?: { status: string } | null
}
type Summary = { id: string; revision: number; updatedAt: string }
export type Batch = Summary & { rows: Row[]; incoming?: boolean }
type Match = { id: string; title: string; address: string; status: string }
export type Result = Pick<Row, 'id' | 'submittedAt' | 'adId'> & { errors: string[]; match?: Match; confirmed?: boolean }
export const submissionLimit = 20
export const batchLimit = 100
export function newRows(products: Product[], defaultPhone: string, after = 0): Row[] {
  return products.map((product, index) => ({
    id: crypto.randomUUID(),
    position: after + index + 1,
    payload: { phone: defaultPhone, ...product }
  }))
}
const url = 'ad-imports'
export const imports = {
  list: (page: number) => api.get<(Summary & { _count: { rows: number } })[]>(url, { params: { page } }),
  create: (source: 'MANUAL' | 'XLSX' | 'PASTE' = 'MANUAL') => api.post<Summary>(url, { source }),
  get: (id: string) => api.get<Batch>(url + '/' + id),
  statuses: (id: string) => api.get<Pick<Row, 'id' | 'submittedAt' | 'adId' | 'ad'>[]>(url + '/' + id + '/statuses'),
  remove: ({ id, revision }: Summary) =>
    api.delete(url + '/' + id, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision }) }),
  matches: (products: Pick<Product, 'title' | 'categoryId'>[]) =>
    api.post<(Match & { index: number })[]>(url + '/matches', { products }),
  process: (
    id: string,
    revision: number,
    rowIds: string[],
    action: 'validate' | 'submit',
    confirmed: { rowId: string; adId: string }[]
  ) => api.post<{ revision: number; rows: Result[] }>(url + '/' + id + '/' + action, { revision, rowIds, confirmed })
}

// Снимок подтверждённых строк обновляем после каждого запроса, включая частичное сохранение.
export class BatchWriter {
  private saved: Map<string, Row>
  revision: number
  private id: string
  constructor(batch: Batch) {
    this.saved = new Map(batch.incoming ? [] : batch.rows.map(row => [row.id, row]))
    this.revision = batch.revision
    this.id = batch.id
  }
  async savePhotos(row: Row, keep: number[], files: File[]) {
    const form = new FormData()
    form.set('revision', String(this.revision))
    form.set('keep', keep.join(','))
    for (const file of files) form.append('files', file)
    const result = await api.post<{ revision: number; images: string[] }>(
      url + '/' + this.id + '/rows/' + row.id + '/photos',
      form
    )
    this.revision = result.revision
    const updated = { ...row, images: result.images }
    this.saved.set(row.id, updated)
    return updated
  }
  async save(rows: Row[]) {
    const current = new Set(rows.map(r => r.id))
    let removeIds = [...this.saved.keys()].filter(id => !current.has(id))
    const changes = rows.filter(row => !row.submittedAt && this.saved.get(row.id) !== row)
    while (changes.length || removeIds.length) {
      const chunk: Row[] = []
      let bytes = 0
      for (const row of changes) {
        const size = new Blob([JSON.stringify(row)]).size
        if (chunk.length && bytes + size > 80000) break
        bytes += size
        chunk.push(row)
      }
      const response = await api.patch<{ revision: number }>(url + '/' + this.id, {
        revision: this.revision,
        removeIds,
        rows: chunk.map(({ id, position, payload }) => ({ id, position, payload }))
      })
      this.revision = response.revision
      for (const id of removeIds) this.saved.delete(id)
      removeIds = []
      for (const row of chunk) this.saved.set(row.id, row)
      changes.splice(0, chunk.length)
    }
  }
}
