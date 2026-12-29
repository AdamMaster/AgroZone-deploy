import { publicationTerm } from './publication-term.util'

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
