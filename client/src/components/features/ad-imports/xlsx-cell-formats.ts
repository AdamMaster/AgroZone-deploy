import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'

// read-excel-file 9.3.31 в режиме detailed ожидает numFmtId даже у стилей,
// задающих только шрифт или заливку. Сохраняем унаследованный формат или General.
export async function normalizeCellFormats(file: File) {
  let remaining = 32 * 1024 * 1024
  const parts = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: ({ name, originalSize }) => {
      if (!name.endsWith('.xml') && !name.endsWith('.xml.rels')) return false
      remaining -= originalSize
      if (remaining < 0) throw Error('Слишком большой объём данных в таблице')
      return true
    }
  })
  const path = 'xl/styles.xml'
  if (!parts[path]) return
  const doc = new DOMParser().parseFromString(strFromU8(parts[path]), 'application/xml')
  if (doc.documentElement.localName !== 'styleSheet') return
  const styles = (name: string) => doc.getElementsByTagNameNS('*', name)[0]?.getElementsByTagNameNS('*', 'xf')
  const bases = styles('cellStyleXfs')
  let changed = false
  for (const cell of Array.from(styles('cellXfs') ?? [])) {
    if (cell.hasAttribute('numFmtId')) continue
    const baseId = cell.getAttribute('xfId')
    const base = baseId === null ? undefined : bases?.[Number(baseId)]
    cell.setAttribute('numFmtId', base?.getAttribute('numFmtId') ?? '0')
    changed = true
  }
  if (!changed) return
  parts[path] = strToU8(new XMLSerializer().serializeToString(doc))
  return zipSync(parts, { level: 0 })
}
