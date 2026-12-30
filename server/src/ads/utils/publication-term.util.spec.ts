import { ownerAdTerm, publicationTerm } from './publication-term.util'

describe('Срок хранения', () => {
  const now = new Date('2026-01-30T12:00:00+03:00')
  const ad = {
    expiresAt: null,
    updatedAt: new Date('2026-01-01T12:00:00+03:00'),
    archivedAt: new Date('2026-01-02T12:00:00+03:00')
  }

  it('учитывает первую ночную очистку после срока хранения', () => {
    expect(ownerAdTerm({ ...ad, status: 'DRAFT' }, now)?.text).toBe('Черновик удалится через 1 день')
    expect(ownerAdTerm({ ...ad, status: 'DRAFT', updatedAt: now }, now)?.text).toBe('Черновик удалится через 30 дней')
    expect(ownerAdTerm({ ...ad, status: 'ARCHIVED' }, now)?.text).toBe('Объявление удалится 2 февраля')
    expect(ownerAdTerm({ ...ad, status: 'EXPIRED' }, now)).toBeNull()
  })

  it.each(['сегодня', 'завтра'])('показывает «%s» при остатке меньше суток', when => {
    const cleanup = new Date(2026, 1, 1, 3, 30)
    const current = new Date(cleanup.getTime() - (when === 'сегодня' ? 1 : 12) * 3_600_000)
    expect(ownerAdTerm({ ...ad, status: 'DRAFT' }, current)).toEqual({
      text: `Черновик удалится ${when}`,
      urgent: true
    })
  })
})

describe('Срок публикации', () => {
  const now = new Date('2026-01-06T12:00:00+03:00')

  it.each([
    [null, 'Без срока', false],
    [now, 'Срок публикации истёк', true],
    [new Date('2026-01-06T23:59:00+03:00'), 'Срок истекает сегодня', true],
    [new Date('2026-01-07T00:00:00+03:00'), 'Осталось меньше суток', true],
    [new Date('2026-01-07T12:00:00+03:00'), 'До 7 января · остался 1 день', true],
    [new Date('2026-01-09T12:00:00+03:00'), 'До 9 января · осталось 3 дня', true],
    [new Date('2026-01-18T12:00:00+03:00'), 'До 18 января · осталось 12 дней', false]
  ] as const)('для %s показывает %s', (expiresAt, text, urgent) => {
    expect(publicationTerm(expiresAt, now)).toEqual({ text, urgent })
  })
})
