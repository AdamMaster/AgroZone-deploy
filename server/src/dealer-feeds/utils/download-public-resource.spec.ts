/// <reference types="jest" />
import { isPublicAddress, publicHttpUrl } from './download-public-resource'

describe('Загрузка внешних ресурсов дилера', () => {
  it.each(['127.0.0.1', '10.0.0.1', '169.254.169.254', '100.64.0.1', '::1', '::ffff:127.0.0.1', 'fd00::1', 'fe80::1'])(
    'отклоняет непубличный адрес %s',
    address => expect(isPublicAddress(address)).toBe(false)
  )
  it.each(['8.8.8.8', '2606:4700:4700::1111'])('разрешает публичный адрес %s', address =>
    expect(isPublicAddress(address)).toBe(true)
  )
  it.each([
    'http://127.0.0.1',
    'http://[::1]',
    'http://2130706433',
    'http://example.test:6379',
    'https://user:pass@example.test',
    'file:///test'
  ])('отклоняет небезопасную ссылку %s', url => expect(() => publicHttpUrl(url)).toThrow())
})
