import { lookup } from 'node:dns'
import { isIP, type LookupFunction } from 'node:net'
import ipaddr from 'ipaddr.js'
import { Agent, fetch } from 'undici'

const blocked = () => new Error('Разрешены только публичные HTTP(S)-адреса')

export function isPublicAddress(address: string) {
  try {
    const ip = ipaddr.process(address)
    if (ip.range() !== 'unicast') return false
    // IPv6 global unicast, исключая специальные диапазоны, которые старый ipaddr не знает.
    if (ip.kind() === 'ipv6') {
      const v6 = ip as ipaddr.IPv6
      return (
        v6.match(ipaddr.IPv6.parse('2000::'), 3) &&
        !v6.match(ipaddr.IPv6.parse('2001::'), 23) &&
        !v6.match(ipaddr.IPv6.parse('3fff::'), 20)
      )
    }
    return !(ip as ipaddr.IPv4).match(ipaddr.IPv4.parse('198.18.0.0'), 15)
  } catch {
    return false
  }
}

export function publicHttpUrl(input: string) {
  const url = new URL(input)
  const hostname = url.hostname.replace(/^\[|\]$/g, '')
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    (url.port && url.port !== (url.protocol === 'https:' ? '443' : '80')) ||
    (isIP(hostname) && !isPublicAddress(hostname))
  )
    throw blocked()
  return url
}

// Валидация выполняется непосредственно для адресов, возвращаемых сетевому
// соединению. Повторного DNS-запроса после проверки нет.
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, '')
    const first = addresses[0]
    if (!first || addresses.some(item => !isPublicAddress(item.address))) return callback(blocked(), '')
    if (options.all) callback(null, addresses)
    else callback(null, first.address, first.family)
  })
}

interface Options {
  timeoutMs: number
  maxBytes: number
  contentTypes?: readonly string[]
}

export async function downloadPublicResource(input: string, options: Options) {
  let url = publicHttpUrl(input)
  const signal = AbortSignal.timeout(options.timeoutMs)
  const dispatcher = new Agent({ connect: { lookup: publicLookup } })
  try {
    for (let redirects = 0; redirects <= 5; redirects++) {
      const response = await fetch(url, { signal, dispatcher, redirect: 'manual' })
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location')
        await response.body?.cancel()
        if (!location || redirects === 5) throw new Error('Слишком много перенаправлений')
        url = publicHttpUrl(new URL(location, url).href)
        continue
      }
      if (!response.ok) throw new Error('Сервер дилера вернул HTTP ' + response.status)
      const contentType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? ''
      if (options.contentTypes && !options.contentTypes.includes(contentType))
        throw new Error('Неподдерживаемый тип файла')
      if (Number(response.headers.get('content-length')) > options.maxBytes) throw new Error('Файл слишком большой')
      const reader = response.body?.getReader()
      if (!reader) throw new Error('Пустой ответ')
      const chunks: Buffer[] = []
      let size = 0
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          size += value.byteLength
          if (size > options.maxBytes) throw new Error('Файл слишком большой')
          chunks.push(Buffer.from(value as Uint8Array))
        }
      } finally {
        await reader.cancel().catch(() => undefined)
        reader.releaseLock()
      }
      if (!size) throw new Error('Пустой ответ')
      return { buffer: Buffer.concat(chunks, size), contentType }
    }
    throw new Error('Слишком много перенаправлений')
  } finally {
    await dispatcher.destroy()
  }
}
