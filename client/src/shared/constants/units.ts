// ITEM — весь лот, PIECE — одна штука. Старые объявления сохраняют смысл цены.
export const PRICE_UNITS: Record<string, string> = {
  ITEM: 'За всё',
  PIECE: 'Штука',
  TON: 'Тонну',
  KG: 'Килограмм',
  LITER: 'Литр',
  M3: 'м³',
  BAG: 'Мешок',
  HEAD: 'Голову',
  DOSE: 'Дозу',
  RUNNING_METER: 'Погонный метр',
  HA: 'Гектар',
  HOUR: 'Час'
}

// Короткая форма — для мест, где цена и единица стоят в одной строке:
// карточки выдачи, избранное, «мои объявления». «14 200 ₽/т» читается с
// одного взгляда, а «14 200 ₽ за тонну» в узкой карточке переносится на
// вторую строку и ломает вёрстку. На странице объявления остаётся длинная
// форма из PRICE_UNITS — там есть место, и однозначность важнее краткости.
//
export const PRICE_UNITS_SHORT: Record<string, string> = {
  PIECE: 'шт.',
  TON: 'т',
  KG: 'кг',
  LITER: 'л',
  M3: 'м³',
  BAG: 'мешок',
  HEAD: 'гол.',
  DOSE: 'доза',
  RUNNING_METER: 'п. м.',
  HA: 'га',
  HOUR: 'час'
}

export function priceUnitPhrase(unit?: string | null): string {
  if (!unit || unit === 'ITEM') return ''
  if (unit === 'PIECE') return 'за штуку'
  const label = PRICE_UNITS[unit]
  return label ? 'за ' + label.toLowerCase() : ''
}
