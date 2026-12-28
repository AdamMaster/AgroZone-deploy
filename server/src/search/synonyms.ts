import { formsFor } from './word-forms'

/** Поисковые названия одного товара или услуги. ID связывает их с разделом
 * каталога. Составные названия проверяются целиком, включая сокращения.
 */
export const SEARCH_SYNONYMS: Readonly<Record<string, readonly string[]>> = {
  cat_1gs2dw7: ['картофель', 'картошка'],
  cat_0e3pwnl: ['помидор', 'томат'],
  cat_01smflp: ['баклажан', 'баклажаны', 'синенькие'],
  cat_0er2qyi: ['батат', 'сладкий картофель'],
  cat_1bb388h: ['топинамбур', 'земляная груша'],
  cat_1allj51: ['свёкла', 'свекла', 'бурак', 'столовая свёкла', 'свёкла столовая'],
  cat_01ytrgz: ['пекинская капуста', 'капуста пекинская', 'пекинка'],
  cat_0pq66uz: ['болгарский перец', 'перец болгарский', 'сладкий перец', 'перец сладкий'],
  cat_1i4au99: ['острый перец', 'перец острый', 'перец чили', 'чили'],
  cat_0cq8tv3: ['стручковая фасоль', 'фасоль стручковая', 'спаржевая фасоль'],
  cat_1j97q8l: ['зелёный лук', 'лук зелёный', 'лук на перо', 'перо лука'],
  cat_1z0c8kn: ['рукола', 'руккола'],
  cat_1x0uk0y: ['арахис', 'земляной орех'],
  cat_0skf4n3: ['фундук', 'лесной орех'],
  cat_0u9kbn3: ['подсолнечник', 'подсолнух'],
  cat_1xxlijr: ['морская капуста', 'ламинария'],
  cat_1hm2hlm: ['сухое молоко', 'молоко сухое', 'сухое коровье молоко'],
  cat_19e3ji8: ['сгущёнка', 'сгущённое молоко', 'молоко сгущённое'],
  cat_0s0ief1: ['гречка', 'гречневая крупа', 'крупа гречневая'],
  cat_0iggkc0: ['манка', 'манная крупа', 'крупа манная'],
  cat_1kv4x1v: ['перловка', 'перловая крупа', 'крупа перловая'],
  cat_1hc3150: ['пшено', 'пшённая крупа', 'крупа пшённая'],
  cat_07w3fse: ['ячка', 'ячневая крупа', 'крупа ячневая'],
  cat_06yp324: ['макароны', 'макаронные изделия'],
  cat_0zlshpz: ['тушёнка', 'тушёное мясо', 'мясные консервы', 'консервы мясные'],
  cat_171xb33: ['шпик', 'шпег'],
  cat_1x4xjf6: ['фуражное зерно', 'зерно фуражное', 'зернофураж'],
  cat_0zyqqke: ['зцм', 'заменитель цельного молока', 'заменители цельного молока'],
  cat_1z009fa: ['мкм', 'мясокостная мука', 'мука мясокостная'],
  cat_0jjjycq: ['сзр', 'средства защиты растений', 'средство защиты растений'],
  cat_0abat4y: ['гсм', 'горюче-смазочные материалы', 'горюче смазочные материалы'],
  cat_0v9u8md: ['крс', 'крупный рогатый скот', 'крупного рогатого скота'],
  cat_0wboir6: ['агродрон', 'агродроны', 'сельскохозяйственный дрон', 'аграрный беспилотник', 'беспилотник', 'бпла'],
  cat_0p7ecm8: ['доильный аппарат', 'доильная установка'],
  cat_1x3aisl: ['тестомес', 'тестомесы', 'тестомесильная машина', 'тестомесильные машины'],
  cat_17yyow7: ['льдогенератор', 'льдогенераторы', 'генератор льда'],
  cat_0e9ofo8: ['электропастух', 'электропастухи', 'электроизгородь'],
  cat_0elmm51: ['зерносушилка', 'зерносушилки', 'зерносушильное оборудование'],
  cat_1s0uuw0: ['агроволокно', 'спанбонд', 'укрывной материал'],
  cat_1ucc3cw: ['еврокуб', 'еврокубы', 'ibc контейнер', 'ibc-контейнер'],
  cat_02s8hvj: ['грузоперевозки', 'перевозка грузов', 'перевозки грузов', 'доставка грузов'],
  cat_0jz90mp: ['агротуризм', 'сельский туризм'],
  cat_0mjogbg: ['ветврач', 'ветеринарный врач', 'ветеринар', 'услуги ветеринара'],
  cat_1ane4jb: ['уборка урожая', 'уборочные работы', 'услуги по уборке урожая']
}

const groups = new Map<string, { id: string; pattern: string; terms: string[] }>()
for (const [id, terms] of Object.entries(SEARCH_SYNONYMS)) {
  const forms = [...new Set(terms.flatMap(formsFor).map(term => term.replaceAll('ё', 'е')))]
  const alternatives = forms.map(term => term.replaceAll('е', '[её]').replace(/[ -]+/g, '[[:space:]-]+'))
  const group = { id, terms: forms, pattern: `\\y(?:${alternatives.join('|')})\\y` }
  for (const form of forms) groups.set(form, group)
}

export function synonymsFor(word: string) {
  return groups.get(word.replaceAll('ё', 'е'))
}

export function categorySynonyms(id: string) {
  return (SEARCH_SYNONYMS[id] ?? []).flatMap(formsFor)
}

export function isTractorModel(word: string) {
  return /^(?:мтз|mtz|беларусь?|belarus)[ -]?\d{2,4}(?:[.,-]\d{1,2})?$/u.test(word)
}

export function tractorModelPattern(word: string) {
  if (!isTractorModel(word)) return undefined
  const model = word.match(/\d{2,4}(?:[.,-]\d{1,2})?$/u)![0].replace(/[.,-]/, '[.,-]')
  return `\\y(?:мтз|mtz|беларусь?|belarus)[[:space:]-]*${model}\\y(?![.,-][0-9])`
}

export function splitSearchWords(query: string) {
  const tokens = query.split(' ').filter(Boolean)
  const words: string[] = []
  for (let i = 0; i < tokens.length; ) {
    let count = Math.min(3, tokens.length - i)
    while (count > 1) {
      const phrase = tokens.slice(i, i + count).join(' ')
      if (synonymsFor(phrase) || isTractorModel(phrase)) break
      count--
    }
    words.push(tokens.slice(i, i + count).join(' '))
    i += count
  }
  return [...new Set(words)].slice(0, 8)
}
