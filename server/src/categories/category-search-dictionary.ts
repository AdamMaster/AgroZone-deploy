import { categorySynonyms, isTractorModel } from '../search/synonyms'
import { levenshtein } from './utils/semantic-search.util'

// Проверенные поисковые фразы для конечных категорий. Ключи — стабильные ID
// каталога. Учитываем назначение товара, чтобы отделять его от услуг и оборудования.
export const CATEGORY_SEARCH_TERMS: Readonly<Record<string, readonly string[]>> = {
  cat_green_assortment: ['зелень', 'ассорти зелени', 'набор зелени', 'микс зелени', 'зелень оптом'],
  cat_other_greens: ['прочая зелень', 'другая зелень', 'свежая мята', 'мята', 'щавель', 'тархун', 'эстрагон'],
  cat_onion_sets: ['лук севок', 'севок', 'севок лука', 'лук на посадку'],
  cat_seed_potato: ['семенной картофель', 'картофель на посадку', 'посадочный картофель', 'картофель семенной'],
  cat_seed_garlic: ['посадочный чеснок', 'чеснок на посадку', 'чеснок для посадки'],
  cat_food_additives: [
    'пектин',
    'агар агар',
    'ксантановая камедь',
    'лимонная кислота',
    'сорбат калия',
    'бензоат натрия'
  ],
  cat_food_flavors: ['пищевой краситель', 'пищевой ароматизатор', 'краситель пищевой', 'ароматизаторы'],
  cat_food_cultures: ['молочная закваска', 'закваска для сыра', 'закваска для йогурта', 'дрожжи хлебопекарные'],
  cat_food_enzymes: ['сычужный фермент', 'пищевой фермент', 'фермент для сыра'],
  cat_food_proteins: ['желатин', 'глютен', 'клейковина', 'пищевая клетчатка'],
  cat_plant_oils: ['растительное масло', 'масло подсолнечное', 'масло оливковое', 'масло рапсовое', 'масло льняное'],
  cat_food_salt: ['поваренная соль', 'пищевая соль', 'соль йодированная'],
  cat_pallets: ['паллет', 'палета', 'паллета', 'поддон', 'европоддон', 'европаллета', 'поддоны бу'],
  cat_growing_media: ['торф', 'верховой торф', 'низинный торф', 'перлит', 'вермикулит', 'кокосовый субстрат'],
  cat_paddy_rice: ['рис сырец', 'необрушенный рис', 'рис необрушенный'],
  cat_1hsvyq7: ['сеялка', 'сеялки', 'зерновая сеялка', 'сеялка точного высева', 'посевной комплекс'],
  cat_0sd5rk6: [
    'косилка',
    'косилки',
    'пресс подборщик',
    'пресс подборщики',
    'рулонный пресс подборщик',
    'грабли ворошилки'
  ],
  cat_1kh028g: ['инкубатор', 'инкубаторы', 'инкубатор для яиц', 'инкубатор для цыплят'],
  cat_1j97q8l: ['лук зелёный', 'зелёный лук', 'лук на перо', 'перо лука'],
  cat_1mqk3yg: ['лук', 'репчатый лук'],
  cat_0ilnm76: ['сухофрукты', 'сушёные яблоки', 'сушёные груши', 'сушёные овощи'],
  cat_0x8n8vv: ['клубника замороженная', 'замороженная клубника', 'замороженные ягоды'],
  cat_1gle48u: ['мёд', 'мёд липовый', 'липовый мёд', 'гречишный мёд', 'мёд цветочный'],
  cat_09mvioa: ['мёд', 'сотовый мёд', 'соты с мёдом'],
  cat_0e3pwnl: ['томат', 'томаты', 'помидор', 'томаты черри', 'помидоры черри'],
  cat_09vzt23: ['икра', 'икра красная', 'красная икра', 'икра чёрная', 'чёрная икра', 'икра кеты'],
  cat_1fxba3p: ['пшеница', 'пшеницу'],
  cat_0wtf5fu: ['кукуруза', 'кукурузу', 'кукуруза на силос'],
  cat_1rps3f4: ['семена кукурузы', 'семена пшеницы', 'семена ячменя', 'семена овса', 'семена гороха'],
  cat_1gzr2wi: [
    'семена лука',
    'семена томатов',
    'семена помидоров',
    'семена огурцов',
    'семена моркови',
    'семена капусты'
  ],
  cat_14y5w5k: ['саженцы яблони', 'саженец яблони', 'саженцы груши', 'саженцы вишни', 'саженцы сливы'],
  cat_0umoswa: ['аренда трактора', 'аренда комбайна', 'аренда экскаватора', 'прокат трактора'],
  cat_1a5miey: ['трактор', 'тракторы', 'мтз', 'мтз 82', 'мтз 80', 'беларус трактор', 'кировец', 'к 700', 'к 744'],
  cat_1xhdsxj: [
    'комбайн',
    'комбайны',
    'зерноуборочный комбайн',
    'кормоуборочный комбайн',
    'дон 1500',
    'акрос',
    'вектор комбайн'
  ],
  cat_06jcd9j: [
    'удобрение для картофеля',
    'карбамид',
    'мочевина',
    'аммиачная селитра',
    'селитра аммиачная',
    'нитроаммофоска',
    'азофоска',
    'нитрофоска',
    'аммофос',
    'диаммофос',
    'суперфосфат',
    'сульфат аммония',
    'калийная соль',
    'хлористый калий',
    'кас',
    'npk'
  ],
  cat_0jjjycq: [
    'гербицид',
    'гербициды',
    'фунгицид',
    'фунгициды',
    'инсектицид',
    'инсектициды',
    'пестициды',
    'протравитель',
    'сзр'
  ],
  cat_01slc9x: ['волчок', 'мясной волчок', 'промышленный волчок'],
  cat_1d4355v: ['мясорубка', 'мясорубка промышленная', 'промышленная мясорубка'],
  cat_1gs2dw7: [
    'картошка',
    'картошку',
    'картошки',
    'картофеля',
    'картофель столовый',
    'картофель гала',
    'гала картофель',
    'гала'
  ],
  cat_0tie794: [
    'яблоко',
    'яблок',
    'яблока',
    'гала яблоки',
    'яблоки гала',
    'айдаред',
    'фуджи',
    'гала',
    'яблоки голден',
    'яблоки гренни смит'
  ],
  cat_0p7ecm8: ['доильный аппарат', 'доильная установка', 'доильный зал'],
  cat_09ifvxj: [
    'комбикорм',
    'комбикорм для кур',
    'комбикорм для птицы',
    'комбикорм для бройлеров',
    'комбикорм для свиней',
    'комбикорм для крс',
    'зерносмесь'
  ],
  cat_143qdak: [
    'сено',
    'сено в рулонах',
    'сено люцерна',
    'сено люцерновое',
    'люцерновое сено',
    'солома',
    'силос',
    'сенаж'
  ],
  cat_0u9kbn3: [
    'подсолнечник',
    'семечки подсолнечника',
    'семена подсолнечника',
    'семена подсолнечника товарные',
    'подсолнечник масличный'
  ],
  cat_1fh9oor: [
    'семена подсолнечника',
    'семена подсолнечника для посева',
    'посевной подсолнечник',
    'семена рапса',
    'семена льна'
  ],
  cat_0vpd4k4: ['туи', 'туя', 'ель голубая', 'саженцы туи', 'саженцы ели', 'саженцы сосны'],
  cat_02s8hvj: ['доставка зерна', 'доставка урожая', 'перевозка урожая', 'перевозка зерна', 'транспортировка груза'],
  cat_13ohhf2: ['мандарин'],
  cat_0rfa6jj: ['мотоблок', 'мотокультиватор', 'минитрактор', 'мини трактор']
}

export function normalizeCategoryTerm(value: string) {
  return value
    .toLocaleLowerCase('ru')
    .replaceAll('ё', 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export function uniqueCategoryTerms(values: readonly string[]) {
  const terms = new Map<string, string>()
  for (const value of values) {
    const key = normalizeCategoryTerm(value)
    if (key.length >= 2 && !terms.has(key)) terms.set(key, value.trim())
  }
  return [...terms.values()]
}

export function trustedCategoryTerms(category: { id: string; name: string; aliases: string[] }) {
  return uniqueCategoryTerms([
    category.name,
    ...category.aliases,
    ...categorySynonyms(category.id),
    ...(CATEGORY_SEARCH_TERMS[category.id] ?? [])
  ])
}

export interface SearchDictionaryCategory {
  id: string
  name: string
  slug: string
  aliases: string[]
  parent: { name: string } | null
}

export function buildTrustedCategoryIndex(categories: SearchDictionaryCategory[]) {
  const index = new Map<string, SearchDictionaryCategory[]>()
  for (const category of categories) {
    for (const term of trustedCategoryTerms(category)) {
      const key = normalizeCategoryTerm(term)
      const owners = index.get(key) ?? []
      owners.push(category)
      index.set(key, owners)
    }
  }
  return index
}

const intentWords = new Set(['семена', 'саженцы', 'саженец', 'рассада', 'аренда', 'прокат', 'доставка', 'перевозка'])

// Назначение и товар могут стоять в любом порядке. Цель правила — проверенная
// фраза из того же индекса, поэтому недоступные категории не попадут в выдачу.
const intentRules = [
  {
    qualifier: /^(?:аренд[ауые]|прокат|напрокат|сдам|снять)$/,
    products: [
      [/^трактор(?:а|ы|ов|ом)?$/, 'аренда трактора'],
      [/^комбайн(?:а|ы|ов|ом)?$/, 'аренда комбайна'],
      [/^экскаватор(?:а|ы|ов|ом)?$/, 'аренда экскаватора']
    ]
  },
  {
    qualifier: /^(?:семена|семян|семенной|семенная|семенные|посев|посева|посевной|посевная|посевные|посадку|посадки)$/,
    products: [
      [/^кукуруз[аыу]$/, 'семена кукурузы'],
      [/^пшениц[аыу]$/, 'семена пшеницы'],
      [/^ячмен[ья]$/, 'семена ячменя'],
      [/^(?:овес|овса)$/, 'семена овса'],
      [/^гороха?$/, 'семена гороха'],
      [/^томат(?:ы|ов)?$/, 'семена томатов'],
      [/^помидор(?:ы|ов)?$/, 'семена помидоров'],
      [/^огурц(?:ы|ов)$/, 'семена огурцов'],
      [/^морков[ьи]$/, 'семена моркови'],
      [/^капуст[аы]$/, 'семена капусты'],
      [/^лук(?:а)?$/, 'семена лука'],
      [/^подсолнечник(?:а)?$/, 'семена подсолнечника для посева']
    ]
  },
  {
    qualifier: /^(?:сушен|вялен)(?:ые|ая|ый|ое|ых|ую)$/,
    products: [
      [
        /^(?:яблок[иоа]?|груш[аи]?|абрикосы?|слив[аы]|морков[ьи]|томаты?|помидоры?|лук|чеснок|ягод[аы]|фрукты?|овощи?)$/,
        'сухофрукты'
      ]
    ]
  },
  {
    qualifier: /^(?:зеленый|зеленого|зеленое|перо|перья)$/,
    products: [[/^лук(?:а)?$/, 'лук зеленый']]
  }
] satisfies { qualifier: RegExp; products: [RegExp, string][] }[]

function qualifiedTerm(words: string[]) {
  const terms = new Set<string>()
  for (const rule of intentRules) {
    if (!words.some(word => rule.qualifier.test(word))) continue
    for (const [pattern, term] of rule.products) {
      if (words.some(word => pattern.test(word))) terms.add(term)
    }
  }
  return terms.size === 1 ? [...terms][0] : undefined
}

export function matchCategoryTerm(query: string, index: Map<string, SearchDictionaryCategory[]>) {
  const phrase = query
    .replace(/^(?:продам|продаю|куплю|продажа) /, '')
    .replace(/(?:^| )\d+ ?(?:кг|тонн[аы]?|т|шт|килограмм(?:ов|а)?)(?= |$)/g, ' ')
    .replace(/ \d+ класса$/, '')
    .trim()
    .replace(/ +/g, ' ')
  const words = phrase.split(' ')
  if (words.length > 12) return undefined
  const direct = index.get(phrase)
  if (direct) return [phrase, direct] as const
  if (isTractorModel(phrase) && index.has('мтз')) return ['мтз', index.get('мтз')!] as const
  const planting = words.some(word =>
    /^(?:семенн(?:ой|ого|ому|ым|ые|ая)|посадочн(?:ый|ого|ые)|посадку|посадки|посев|посева)$/.test(word)
  )
  if (planting || words.includes('севок')) {
    const term = words.includes('севок')
      ? 'севок'
      : words.some(word => /^картофел[ьяюе]$|^картошк[аиу]$/.test(word))
        ? 'семенной картофель'
        : words.some(word => /^чеснок[ауы]?$/.test(word))
          ? 'посадочный чеснок'
          : words.some(word => /^лук[ауы]?$/.test(word))
            ? 'лук севок'
            : undefined
    const owners = term && index.get(term)
    if (term && owners) return [term, owners] as const
  }
  const qualified = qualifiedTerm(words)
  if (qualified) {
    const owners = index.get(qualified)
    if (owners) return [qualified, owners] as const
  }
  const matches = new Map<string, SearchDictionaryCategory[]>()
  for (let size = words.length; size > 0; size--) {
    for (let start = 0; start + size <= words.length; start++) {
      const term = words.slice(start, start + size).join(' ')
      const owners = index.get(term)
      if (owners && (size > 1 || !words.some(word => intentWords.has(word)))) {
        matches.set(term, owners)
      }
    }
    if (matches.size === 1) return [...matches.entries()][0]
    if (matches.size > 1) return undefined
  }
  if (words.length !== 1 || phrase.length < 5) return undefined
  for (const [term, owners] of index) {
    if (term.includes(' ') || Math.abs(term.length - phrase.length) > 1) continue
    if (levenshtein(phrase, term) === 1) matches.set(term, owners)
  }
  const ids = new Set([...matches.values()].flat().map(owner => owner.id))
  return ids.size === 1 ? [...matches.entries()][0] : undefined
}
