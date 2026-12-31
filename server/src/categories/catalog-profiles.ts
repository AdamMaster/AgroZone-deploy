import { GREEN_ASSORTMENT_ID, GREEN_TYPES, GREEN_TYPES_KEY } from './green-types'
// В профилях указаны стабильные ID листьев и ключи Ad.features.
// Существующее определение из БД имеет приоритет над новым полем с тем же ключом.
export interface CatalogProfile {
  ids: string[]
  supply?: { key: 'batch_weight' | 'batch_volume' | 'quantity'; units: string }
  main: string
  more: string
  packaging?: 'loose' | 'fresh' | 'eggs' | 'hay'
}

interface Field {
  label: string
  units?: string[]
  options?: string[]
}

export const newFields: Record<string, Field> = {
  air: { label: 'Расход воздуха', units: ['м³/ч'] },
  air_method: { label: 'Способ обработки', options: ['Дрон', 'Самолёт', 'Вертолёт'] },
  automation: { label: 'Автоматизация', options: ['Ручная', 'Полуавтоматическая', 'Автоматическая'] },
  band: { label: 'Ширина ленты', units: ['мм'] },
  batch_volume: { label: 'В наличии', units: ['л'] },
  batch_weight: { label: 'В наличии', units: ['кг', 'т'] },
  bin: { label: 'Вместимость бункера', units: ['кг'] },
  block_size: { label: 'Максимальный размер блока' },
  bodies: { label: 'Число корпусов', units: ['шт.'] },
  body_type: { label: 'Тип кузова', options: ['Самосвальный', 'Бортовой', 'Бункер', 'Цистерна', 'Другой'] },
  book_year: { label: 'Год издания', units: ['год'] },
  bottles: { label: 'Производительность', units: ['бутылок/ч'] },
  bowl: { label: 'Объём чаши', units: ['л'] },
  brand: { label: 'Бренд' },
  building_height: { label: 'Высота', units: ['м'] },
  bunch_weight: { label: 'Масса пучка', units: ['г'] },
  buoyancy: { label: 'Плавучесть', options: ['Плавающий', 'Тонущий', 'Медленно тонущий'] },
  cell_volume: { label: 'Объём ячейки или горшка', units: ['мл', 'л'] },
  cells: { label: 'Количество ячеек', units: ['шт.'] },
  channels: { label: 'Каналы дозирования', units: ['шт.'] },
  cheese: { label: 'Тип сыра', options: ['Твёрдый', 'Полутвёрдый', 'Мягкий', 'Рассольный', 'Плавленый', 'Другой'] },
  cleaning: { label: 'Вид очистки', options: ['Предварительная', 'Первичная', 'Вторичная', 'Комбинированная'] },
  climate: { label: 'Назначение', options: ['Обогрев', 'Вентиляция', 'Охлаждение', 'Увлажнение', 'Управление'] },
  combine: {
    label: 'Тип комбайна',
    options: ['Зерноуборочный', 'Кормоуборочный', 'Картофелеуборочный', 'Свеклоуборочный', 'Другой']
  },
  compatibility: { label: 'Совместимость' },
  compatible_model: { label: 'Совместимая модель' },
  condition: { label: 'Состояние', options: ['Новое', 'Б/у', 'Восстановленное'] },
  conveyor: {
    label: 'Вид транспортёра',
    options: ['Шнековый', 'Ленточный', 'Скребковый', 'Нория', 'Пневматический', 'Другой']
  },
  cooling: { label: 'Охлаждение', options: ['Есть', 'Нет'] },
  cover: { label: 'Покрытие', options: ['Плёнка', 'Стекло', 'Поликарбонат', 'Без покрытия', 'Другое'] },
  crop: { label: 'Культура' },
  crop_type: { label: 'Культура' },
  cube: { label: 'Размер кубика', units: ['мм'] },
  cut_height: { label: 'Высота пропила', units: ['мм'] },
  cut_width: { label: 'Ширина реза', units: ['мм'] },
  cutting: { label: 'Тип резки', options: ['Гильотинная', 'Роторная', 'Другая'] },
  daily_ice: { label: 'Выработка льда', units: ['кг/сутки'] },
  density: { label: 'Поверхностная плотность', units: ['г/м²'] },
  device_type: { label: 'Вид устройства' },
  diameter: { label: 'Диаметр', units: ['мм'] },
  dimensions: { label: 'Размеры' },
  dispenser: { label: 'Тип дозатора' },
  dose: { label: 'Диапазон дозирования с единицей' },
  dough: { label: 'Загрузка теста', units: ['кг'] },
  down: { label: 'Доля пуха', units: ['%'] },
  drive: { label: 'Привод', options: ['Ручной', 'Электрический', 'Гидравлический', 'Механический', 'Другой'] },
  drum: { label: 'Объём барабана', units: ['л'] },
  dryer: { label: 'Тип сушилки', options: ['Шахтная', 'Барабанная', 'Конвейерная', 'Камерная', 'Модульная', 'Другая'] },
  egg_use: { label: 'Назначение', options: ['Пищевое', 'Инкубационное'] },
  eggs: { label: 'Вместимость инкубатора', units: ['яиц'] },
  eggs_pack: { label: 'Количество яиц в упаковке', units: ['шт.'] },
  eggs_rate: { label: 'Производительность', units: ['яиц/ч'] },
  evaporation: { label: 'Испарённая влага', units: ['кг/ч'] },
  fertilizer_kind: { label: 'Тип удобрения', options: ['Азотное', 'Фосфорное', 'Калийное', 'Комплексное', 'Другое'] },
  fibre_length: { label: 'Длина волокна', units: ['мм'] },
  fineness: { label: 'Тонина', units: ['мкм'] },
  fish_cut: { label: 'Разделка', options: ['Целая', 'Потрошёная', 'Тушка', 'Филе', 'Стейк', 'Другая'] },
  fish_species: { label: 'Вид рыбы' },
  fish_weight: { label: 'Навеска', units: ['г', 'кг'] },
  flow: { label: 'Подача', units: ['м³/ч'] },
  food_rate: { label: 'Производительность', units: ['кг/ч'] },
  forage: { label: 'Вид корма', options: ['Сено', 'Солома', 'Силос', 'Сенаж'] },
  fractions: { label: 'Число фракций', units: ['шт.'] },
  frame_type: { label: 'Стандарт рамки', options: ['Дадан', 'Рута', 'Магазинная', 'Другой'] },
  frame_count: { label: 'Число рам', units: ['шт.'] },
  frames: { label: 'Число рамок', units: ['шт.'] },
  fuel: { label: 'Топливо', options: ['Газ', 'Дизель', 'Электричество', 'Твёрдое топливо', 'Комбинированное'] },
  gauge: { label: 'Калибр оболочки,  мм' },
  gluten: { label: 'Клейковина', units: ['%'] },
  primary_rate: { label: 'Первичная очистка', units: ['т/ч'] },
  grain_rate: { label: 'Производительность', units: ['т/ч'] },
  grain_service: { label: 'Операция', options: ['Очистка', 'Сушка', 'Хранение', 'Комплекс'] },
  grain_use: { label: 'Назначение', options: ['Продовольственное', 'Фуражное', 'Семенное', 'Техническое'] },
  granule: { label: 'Размер гранулы', units: ['мм'] },
  guests: { label: 'Число гостей', units: ['чел.'] },
  harvest_year: { label: 'Год урожая', units: ['год'] },
  head: { label: 'Напор', units: ['м'] },
  header: { label: 'Жатка в комплекте', options: ['Да', 'Нет'] },
  heads_rate: { label: 'Производительность', units: ['голов/ч'] },
  heat: { label: 'Нагрев', options: ['Электричество', 'Газ', 'Пар', 'Твёрдое топливо', 'Комбинированный'] },
  hitch: { label: 'Тип агрегатирования', options: ['Навесное', 'Полунавесное', 'Прицепное', 'Самоходное'] },
  hive: { label: 'Вид изделия', options: ['Улей', 'Корпус', 'Рамка', 'Комплектующие'] },
  honey_machine: { label: 'Вид оборудования', options: ['Медогонка', 'Декристаллизатор', 'Фильтр', 'Другое'] },
  hours: { label: 'Наработка', units: ['мото-ч'] },
  housing: { label: 'Содержание', options: ['Привязное', 'Беспривязное'] },
  humidity: { label: 'Регулирование влажности', options: ['Есть', 'Нет'] },
  hydro: { label: 'Тип системы', options: ['Капельная', 'NFT', 'DWC', 'Периодическое затопление', 'Другая'] },
  ice: { label: 'Тип льда', options: ['Чешуйчатый', 'Кубиковый', 'Гранулированный', 'Другой'] },
  impulse: { label: 'Энергия импульса', units: ['Дж'] },
  indicator: { label: 'Измеряемый показатель' },
  irrigation: { label: 'Тип полива', options: ['Капельный', 'Дождевание', 'Внутрипочвенный', 'Другой'] },
  kneader: { label: 'Тип тестомеса', options: ['Спиральный', 'Вилочный', 'Планетарный', 'Горизонтальный', 'Другой'] },
  knife: { label: 'Тип ножей' },
  length: { label: 'Длина', units: ['м'] },
  levels: { label: 'Число уровней', units: ['шт.'] },
  license: { label: 'Тип лицензии', options: ['Подписка', 'Бессрочная', 'Бесплатная'] },
  lift_height: { label: 'Высота подъёма', units: ['м'] },
  lift_load: { label: 'Предельная нагрузка', units: ['кг', 'т'] },
  liquid_rate: { label: 'Производительность', units: ['л/ч'] },
  litres: { label: 'Объём', units: ['л', 'м³'] },
  livestock: {
    label: 'Вид животных',
    options: ['КРС', 'Свиньи', 'Овцы', 'Козы', 'Птица', 'Кролики', 'Лошади', 'Разные']
  },
  loader: {
    label: 'Тип погрузчика',
    options: ['Фронтальный', 'Телескопический', 'Вилочный', 'Зернометатель', 'Шнековый', 'Ленточный', 'Другой']
  },
  loading: { label: 'Загрузка за цикл', units: ['кг'] },
  machine: { label: 'Вид оборудования' },
  manufacturer: { label: 'Производитель' },
  manure: { label: 'Тип системы', options: ['Скреперная', 'Транспортёрная', 'Гидравлическая', 'Другая'] },
  marking: { label: 'Производительность', units: ['шт/мин'] },
  material: { label: 'Материал' },
  meat_source: { label: 'Сырьё', options: ['Охлаждённое', 'Замороженное', 'Оба варианта'] },
  mileage: { label: 'Пробег', units: ['км'] },
  milk_day: { label: 'Объём переработки', units: ['л/сутки'] },
  milk_unit: {
    label: 'Тип оборудования',
    options: ['Танк открытый', 'Танк закрытый', 'Поточный охладитель', 'Пастеризатор', 'Комбинированное']
  },
  milking: { label: 'Тип установки', options: ['Мобильная', 'Стационарная', 'Доильный зал', 'Робот'] },
  milking_count: { label: 'Одновременное доение', units: ['гол.'] },
  min_area: { label: 'Минимальная площадь', units: ['га'] },
  min_batch: { label: 'Минимальный объём заказа', units: ['кг', 'т'] },
  min_hours: { label: 'Минимальный срок аренды', units: ['ч'] },
  minimum_order: { label: 'Продажа от', units: ['кг', 'т'] },
  mixer: { label: 'Тип миксера', options: ['Планетарный', 'Ручной', 'Погружной', 'Другой'] },
  mobile_unit: { label: 'Исполнение', options: ['Мобильное', 'Стационарное'] },
  model: { label: 'Модель' },
  moisture: { label: 'Влажность', units: ['%'] },
  needles: { label: 'Число игл', units: ['шт.'] },
  nozzles: { label: 'Число насадок', units: ['шт.'] },
  npk: { label: 'Марка NPK' },
  object_type: { label: 'Объект обработки' },
  oil: { label: 'Масличность', units: ['%'] },
  operation: { label: 'Операция' },
  orientation: { label: 'Исполнение', options: ['Горизонтальное', 'Вертикальное'] },
  oven: { label: 'Тип печи', options: ['Ротационная', 'Подовая', 'Конвекционная', 'Туннельная', 'Другая'] },
  package_volume: { label: 'Объём одной упаковки', units: ['л', 'мл'] },
  net_weight: { label: 'Масса нетто одной упаковки', units: ['кг', 'г', 'т'] },
  package_weight: { label: 'Масса нетто одной упаковки', units: ['кг', 'г', 'т'] },
  packaging_type: { label: 'Упаковка', options: ['Мешок', 'Биг-бэг', 'Насыпью'] },
  packing: { label: 'Вид упаковки' },
  passage: { label: 'Ширина прохода', units: ['мм'] },
  payload: { label: 'Полезная нагрузка', units: ['кг'] },
  pickup: { label: 'Вывоз', options: ['Есть', 'Нет'] },
  piece_rate: { label: 'Производительность', units: ['шт/ч'] },
  places: { label: 'Число мест', units: ['шт.'] },
  plate: { label: 'Диаметр решётки', units: ['мм'] },
  plough: { label: 'Тип плуга', options: ['Оборотный', 'Обычный'] },
  portion: { label: 'Масса изделия,  г (от и до)' },
  potato_use: { label: 'Назначение', options: ['Столовый', 'Семенной', 'Для переработки', 'Кормовой'] },
  poultry_kind: { label: 'Вид птицы', options: ['Куры', 'Утки', 'Гуси', 'Индейки', 'Перепела', 'Другая'] },
  pre_rate: { label: 'Предварительная очистка', units: ['т/ч'] },
  precision: { label: 'Дискретность', units: ['г'] },
  pressure: { label: 'Давление', units: ['бар'] },
  product_kind: { label: 'Вид продукта' },
  property_type: {
    label: 'Тип объекта',
    options: ['Участок', 'Ферма', 'Склад', 'Теплица', 'Производственное помещение', 'Другое']
  },
  protein_content: { label: 'Содержание белка', units: ['%'] },
  pump: { label: 'Тип насоса', options: ['Центробежный', 'Винтовой', 'Роторный', 'Мембранный', 'Другой'] },
  pump_kind: { label: 'Вид оборудования', options: ['Насос', 'Компрессор', 'Насосная станция'] },
  quantity: { label: 'Количество', units: ['шт.'] },
  raw_material: { label: 'Сырьё' },
  roll_width: { label: 'Ширина раскатки', units: ['мм'] },
  rows: { label: 'Число рядов', units: ['шт.'] },
  rtk: { label: 'Поддержка RTK', options: ['Есть', 'Нет'] },
  saw: { label: 'Тип пилы', options: ['Ленточная', 'Дисковая', 'Сабельная', 'Другая'] },
  scales: {
    label: 'Тип весов',
    options: ['Платформенные', 'Автомобильные', 'Крановые', 'Настольные', 'Бункерные', 'Другие']
  },
  season: { label: 'Сезон', options: ['Лето', 'Зима', 'Демисезон', 'Всесезонная'] },
  sections: { label: 'Число секций', units: ['шт.'] },
  seeder: { label: 'Тип сеялки', options: ['Зерновая', 'Пропашная', 'Овощная', 'Универсальная', 'Другая'] },
  seedling: { label: 'Посадочный материал' },
  seeds_rate: { label: 'Очистка семян', units: ['т/ч'] },
  sharpening: { label: 'Способ заточки' },
  shell: { label: 'Очистка', options: ['В скорлупе', 'Очищенные'] },
  shift_rate: { label: 'Производительность за смену', units: ['кг'] },
  sieve: { label: 'Диаметр отверстий сита', units: ['мм'] },
  size: { label: 'Размер' },
  slice: { label: 'Вид нарезки', options: ['Ломтики', 'Кубики', 'Соломка', 'Универсальная', 'Другая'] },
  smoke: { label: 'Вид изделия', options: ['Коптильня', 'Термокамера', 'Рама'] },
  sorting: { label: 'Сортировка', options: ['По размеру', 'По массе', 'Оптическая', 'Комбинированная'] },
  spacing: { label: 'Междурядье', units: ['см'] },
  species_name: { label: 'Вид животного' },
  stage_name: { label: 'Этап выращивания' },
  storage_kind: { label: 'Вид хранилища', options: ['Силос', 'Бункер', 'Склад', 'Рукав', 'Другое'] },
  sugar: { label: 'Сахаристость', units: ['%'] },
  supply: { label: 'Питание', options: ['Сеть', 'Аккумулятор', 'Солнечная батарея', 'Комбинированное'] },
  table_type: { label: 'Тип стола', options: ['Роликовый', 'Ленточный', 'Стационарный', 'Другой'] },
  tare: { label: 'Вид тары' },
  temperature: { label: 'Температурный диапазон,  °C' },
  thickness: { label: 'Толщина', units: ['мм'] },
  throw_distance: { label: 'Дальность броска', units: ['м'] },
  tiers: { label: 'Число ярусов', units: ['шт.'] },
  tonnage: { label: 'Вместимость по пшенице', units: ['т'] },
  tons: { label: 'Грузоподъёмность', units: ['т', 'кг'] },
  tons_day: { label: 'Переработка сырья', units: ['т/сутки'] },
  tractor_drive: { label: 'Привод', options: ['4×4', '4×2', 'Гусеничный', 'Другой'] },
  transmission: { label: 'Трансмиссия' },
  tray: { label: 'Ширина противня', units: ['мм'] },
  tray_format: { label: 'Формат противня' },
  usage: { label: 'Назначение' },
  vacuum: { label: 'Вакуум', options: ['Есть', 'Нет'] },
  variety: { label: 'Сорт' },
  voltage: { label: 'Напряжение', options: ['220 В', '380 В', '220/380 В', 'Другое'] },
  volume: { label: 'Объём', units: ['м³'] },
  wash: { label: 'Способ мойки' },
  waste_type: { label: 'Вид отходов' },
  wheat_class: { label: 'Класс пшеницы', options: ['1', '2', '3', '4', '5', 'Неклассная'] },
  wheat_rate: { label: 'Пшеница при сушке с 20 до 14%', units: ['т/ч'] },
  width: { label: 'Ширина', units: ['м'] },
  withers: { label: 'Рост в холке', units: ['см'] }
}

const profiles: CatalogProfile[] = [
  {
    ids: ['cat_food_additives'],
    supply: { key: 'batch_weight', units: 'кг т л' },
    main: 'additive_purpose form packaging_type',
    more: 'package_size manufacturer'
  },
  {
    ids: ['cat_food_flavors', 'cat_food_cultures', 'cat_food_enzymes'],
    supply: { key: 'batch_weight', units: 'кг т л' },
    main: 'form packaging_type',
    more: 'package_size manufacturer'
  },
  {
    ids: ['cat_food_proteins'],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'form packaging_type',
    more: 'package_size manufacturer'
  },
  {
    ids: ['cat_plant_oils', 'cat_vinegar'],
    supply: { key: 'batch_volume', units: 'л м³' },
    main: 'packaging_type',
    more: 'package_volume'
  },
  {
    ids: ['cat_seed_potato', 'cat_onion_sets', 'cat_seed_garlic'],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'variety caliber packaging_type',
    more: 'package_weight'
  },
  {
    ids: ['cat_pallets'],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'material_type condition dimensions',
    more: ''
  },
  {
    ids: [
      'cat_0hcxiwr', // Биопрепараты
      'cat_1dmwsqf', // Микроудобрения
      'cat_1hrek7v' // Органические удобрения
    ],
    supply: { key: 'batch_weight', units: 'кг т л' },
    main: 'form target_crop packaging_type',
    more: 'active_ingredient concentration package_size',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_growing_media', // Торф и субстраты для выращивания
      'cat_11h0ntu' // Грунты
    ],
    supply: { key: 'batch_weight', units: 'кг т м³' },
    main: 'soil_type acidity packaging_type',
    more: 'composition package_volume',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_06jcd9j', // Минеральные удобрения
      'cat_0070v9p' // Органоминеральные удобрения
    ],
    supply: { key: 'batch_weight', units: 'кг т л' },
    main: 'form fertilizer_kind packaging_type',
    more: 'npk package_size',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_134mucl', // Моющие и дезинфицирующие средства
      'cat_1br1ual' // Дезинфицирующие средства для животноводческих помещений
    ],
    supply: { key: 'batch_weight', units: 'кг т л' },
    main: 'form application_purpose packaging_type',
    more: 'active_ingredient concentration package_size'
  },
  {
    ids: [
      'cat_0inw257', // Регуляторы роста
      'cat_0mx0jqn', // Дезинсекция и дератизация
      'cat_0jjjycq' // Средства защиты растений
    ],
    supply: { key: 'batch_weight', units: 'кг т л' },
    main: 'form target_crop packaging_type',
    more: 'active_ingredient application_purpose package_size'
  },
  {
    ids: [
      'cat_0v9u8md', // Крупный рогатый скот (КРС)
      'cat_1ir8arw', // Свиньи
      'cat_085p4hk', // Овцы и бараны
      'cat_1iv91fq', // Козы
      'cat_1rlh4fd' // Кролики
    ],
    supply: { key: 'quantity', units: 'гол.' },
    main: 'animal_purpose sex age',
    more: 'breed weight quantity'
  },
  {
    ids: [
      'cat_08jlumt' // Лошади
    ],
    supply: { key: 'quantity', units: 'гол.' },
    main: 'animal_purpose sex age',
    more: 'breed withers'
  },
  {
    ids: [
      'cat_1cf6mzs' // Сельхозптица
    ],
    supply: { key: 'quantity', units: 'гол.' },
    main: 'poultry_kind item_type age',
    more: 'breed quantity'
  },
  {
    ids: [
      'cat_1jwshhn' // Пчёлы, пчелосемьи и пчеломатки
    ],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'item_type',
    more: 'bee_breed quantity queen_year'
  },
  {
    ids: [
      'cat_11uo9em' // Рыбопосадочный материал и малёк
    ],
    supply: { key: 'quantity', units: 'шт. кг' },
    main: 'fish_species stage weight',
    more: 'quantity'
  },
  {
    ids: [
      'cat_026yvmi' // Другие сельскохозяйственные животные
    ],
    supply: { key: 'quantity', units: 'гол.' },
    main: 'species_name age sex',
    more: 'breed quantity'
  },
  {
    ids: [
      'cat_1ns3f59', // Вакцины
      'cat_1ohcyxo', // Антибиотики и противомикробные препараты
      'cat_0ep3uii', // Антипаразитарные средства
      'cat_072wci4', // Витамины, минералы и лечебные добавки
      'cat_1yuqgbv', // Гормональные и репродуктивные препараты
      'cat_0tozcu1', // Обезболивающие и противовоспалительные
      'cat_1ed4ocz', // Инфузионные растворы и препараты для инъекций
      'cat_0ya7zj7' // Прочие ветпрепараты
    ],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'animal_type form packaging_type',
    more: 'active_ingredient expiry_date package_size'
  },
  {
    ids: [
      'cat_0gbvkad' // Расходные материалы
    ],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'item_type packaging_type',
    more: 'size quantity_per_pack'
  },
  {
    ids: [
      'cat_09ifvxj', // Комбикорма, зерносмеси
      'cat_01prdg7', // Корма экструдированные
      'cat_0zyqqke', // Заменители цельного молока
      'cat_1qg7msh', // Некондиционные продукты на корм
      'cat_02cax95' // Прочие корма
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'animal_type protein packaging_type',
    more: 'moisture batch_weight package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_11bu5s2' // Корма для рыб
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'fish_species granule protein packaging_type',
    more: 'buoyancy batch_weight package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_117k4fl' // Корма для кошек и собак
    ],
    supply: { key: 'batch_weight', units: 'кг шт.' },
    main: 'pet_type feed_form age_group packaging_type',
    more: 'brand package_weight'
  },
  {
    ids: [
      'cat_1q6sgf3' // Жидкие корма
    ],
    supply: { key: 'batch_volume', units: 'л м³ т' },
    main: 'dry_matter packaging_type',
    more: 'composition batch_volume package_volume'
  },
  {
    ids: [
      'cat_14t1224', // Барда, пивная дробина
      'cat_0duhpr9', // Жмых, шрот, жом, патока
      'cat_0f6lqia', // Отруби
      'cat_1z009fa', // Мука мясокостная
      'cat_1lrofi2', // Мука кровяная
      'cat_1xl6lxz', // Мука мясная
      'cat_1yq33bb', // Мука перьевая
      'cat_10pqfdj', // Мука рыбная
      'cat_1p0fsng', // Мука травяная
      'cat_09ppzhy' // Кормовые дрожжи
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'protein moisture packaging_type',
    more: 'batch_weight package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_1x4xjf6' // Зерно фуражное
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'crop moisture batch_weight packaging_type',
    more: 'harvest_year package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_143qdak' // Сено, солома, силос
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'forage harvest_year packaging_type',
    more: 'batch_weight moisture package_weight',
    packaging: 'hay'
  },
  {
    ids: [
      'cat_1pcg4ux' // Кормовые корнеплоды
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'harvest_year packaging_type',
    more: 'moisture batch_weight package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_1lr8gh5', // Соль кормовая
      'cat_1wltahs', // Кормовые добавки
      'cat_1xb66p1', // Ингредиенты для кормов
      'cat_0arml3x' // Пробиотики
    ],
    supply: { key: 'batch_weight', units: 'кг шт.' },
    main: 'animal_type form packaging_type',
    more: 'active_ingredient package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_1btmuyl' // Средства для силосования
    ],
    supply: { key: 'batch_weight', units: 'кг т л' },
    main: 'culture form packaging_type',
    more: 'manufacturer package_size'
  },
  {
    ids: [
      'cat_1267uqj' // Зерноочистительное оборудование
    ],
    main: 'condition cleaning primary_rate',
    more: 'pre_rate brand model year'
  },
  {
    ids: [
      'cat_10krk0k' // Зернопогрузчики, зернометатели
    ],
    main: 'condition loader grain_rate',
    more: 'throw_distance brand model year'
  },
  {
    ids: [
      'cat_0elmm51' // Зерносушильное оборудование (зерносушилки)
    ],
    main: 'condition dryer fuel wheat_rate',
    more: 'mobile_unit brand model year'
  },
  {
    ids: [
      'cat_0ui9gha' // Зернотранспортное оборудование
    ],
    main: 'condition conveyor grain_rate',
    more: 'length brand model year'
  },
  {
    ids: [
      'cat_1mbj7xv', // Мукомольно-крупяное оборудование
      'cat_1ogpl89', // Для производства паст, соков, пюре
      'cat_1rhv2yj' // Для масложирового производства
    ],
    main: 'condition machine raw_material',
    more: 'food_rate brand model year'
  },
  {
    ids: [
      'cat_0dng2e9' // Оборудование для анализа качества зерна
    ],
    main: 'condition indicator',
    more: 'crop brand model year'
  },
  {
    ids: [
      'cat_0gzuj5c' // Оборудование для хранения зерна
    ],
    main: 'condition storage_kind volume',
    more: 'tonnage brand model year'
  },
  {
    ids: [
      'cat_1jz7zio', // Прочее оборудование
      'cat_1a7nuhh', // Прочее мясное оборудование
      'cat_10f1jhx', // Прочее молокоперерабатывающее оборудование
      'cat_0rhhrtt', // Прочее оборудование
      'cat_12w7jpn', // Прочее оборудование
      'cat_13jzr1i' // Прочее оборудование
    ],
    main: 'condition usage',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_01kjjy8' // Компрессорное и насосное оборудование
    ],
    main: 'condition pump_kind flow',
    more: 'head pressure brand model year'
  },
  {
    ids: [
      'cat_0y1qast' // Блокорезки
    ],
    main: 'condition cutting food_rate',
    more: 'block_size brand model year'
  },
  {
    ids: [
      'cat_01slc9x' // Волчки
    ],
    main: 'condition meat_source plate food_rate',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_0eih9mn', // Запчасти и расходные материалы
      'cat_0bl67li', // Запчасти и комплектующие
      'cat_0mfcatl' // Запчасти для оборудования
    ],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'condition part_number compatible_brand compatible_model',
    more: 'part_origin'
  },
  {
    ids: [
      'cat_1g91g7y' // Инъекторы
    ],
    main: 'condition needles food_rate',
    more: 'band brand model year'
  },
  {
    ids: [
      'cat_1ydvho6' // Клипсаторы, перекрутчики
    ],
    main: 'condition machine automation',
    more: 'gauge brand model year'
  },
  {
    ids: [
      'cat_1uc0x7u' // Коптильни, термокамеры, рамы
    ],
    main: 'condition smoke',
    more: 'frame_count dimensions brand model year'
  },
  {
    ids: [
      'cat_0w4cuil', // Котлетные автоматы
      'cat_0oxatmy', // Тестоделительные машины
      'cat_0lcz0eh' // Тестоокруглительные машины
    ],
    main: 'condition piece_rate',
    more: 'portion brand model year'
  },
  {
    ids: [
      'cat_0xqgnvw' // Куттеры
    ],
    main: 'condition bowl vacuum',
    more: 'loading brand model year'
  },
  {
    ids: [
      'cat_1bgvfo0' // Линии для разделки птицы
    ],
    main: 'condition poultry_kind heads_rate',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_17yyow7' // Льдогенераторы
    ],
    main: 'condition ice daily_ice',
    more: 'bin brand model year'
  },
  {
    ids: [
      'cat_1d4v36l' // Массажеры
    ],
    main: 'condition drum vacuum',
    more: 'loading brand model year'
  },
  {
    ids: [
      'cat_1b0lihu' // Машины для нарезки
    ],
    main: 'condition slice automation',
    more: 'thickness brand model year'
  },
  {
    ids: [
      'cat_1l1k0gz' // Модульные мясные цеха и мини-заводы
    ],
    main: 'condition product_kind shift_rate',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_1d4355v' // Мясорубки
    ],
    main: 'condition food_rate voltage',
    more: 'plate brand model year'
  },
  {
    ids: [
      'cat_194lfiq', // Для обработки субпродуктов
      'cat_0eb709l' // Для переработки рыбы и морепродуктов
    ],
    main: 'condition operation raw_material',
    more: 'food_rate brand model year'
  },
  {
    ids: [
      'cat_06w3w5i' // Оборудование для убоя
    ],
    main: 'condition livestock machine',
    more: 'heads_rate brand model year'
  },
  {
    ids: [
      'cat_0h1ffrc' // Пельменные аппараты
    ],
    main: 'condition food_rate',
    more: 'portion brand model year'
  },
  {
    ids: [
      'cat_05z4pkp' // Пилы для разделки мяса
    ],
    main: 'condition saw voltage',
    more: 'cut_height brand model year'
  },
  {
    ids: [
      'cat_07m0ruc' // Подвесные пути, подъемники
    ],
    main: 'condition machine lift_load',
    more: 'lift_height brand model year'
  },
  {
    ids: [
      'cat_1sexpcc' // Пресса механической обвалки
    ],
    main: 'condition meat_source food_rate',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_0kbjl9i' // Станки для заточки ножей
    ],
    main: 'condition knife sharpening',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_1sd6hae' // Тендерайзеры
    ],
    main: 'condition drive passage',
    more: 'food_rate brand model year'
  },
  {
    ids: [
      'cat_1dud0mi' // Фаршемешалки
    ],
    main: 'condition loading vacuum',
    more: 'bowl brand model year'
  },
  {
    ids: [
      'cat_07v3byp' // Шкуросъемные машины
    ],
    main: 'condition cut_width raw_material',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_0s43lgl' // Шпигорезки
    ],
    main: 'condition food_rate meat_source',
    more: 'cube brand model year'
  },
  {
    ids: [
      'cat_1191s81' // Весы для взвешивания животных
    ],
    main: 'condition lift_load livestock',
    more: 'dimensions brand model year'
  },
  {
    ids: [
      'cat_1ftnokg', // Ветеринарное оборудование
      'cat_11jlvst' // Для кормления и поения
    ],
    main: 'condition machine livestock',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_1alnvl2' // Доильное оборудование
    ],
    main: 'condition milking livestock',
    more: 'milking_count brand model year'
  },
  {
    ids: [
      'cat_11ts7p2' // Домики и загоны для телят
    ],
    main: 'condition machine places',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_03bes0m' // Клеточное оборудование
    ],
    main: 'condition livestock places',
    more: 'tiers brand model year'
  },
  {
    ids: [
      'cat_0vtvho0' // Климатическое оборудование
    ],
    main: 'condition climate',
    more: 'air brand model year'
  },
  {
    ids: [
      'cat_1k5p77u' // Машинки для стрижки животных
    ],
    main: 'condition livestock supply',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_02tyi9c' // Навозоуборочное оборудование
    ],
    main: 'condition manure',
    more: 'length brand model year'
  },
  {
    ids: [
      'cat_0c2hm81' // Стойловое оборудование
    ],
    main: 'condition machine housing',
    more: 'places brand model year'
  },
  {
    ids: [
      'cat_0e9ofo8' // Электропастухи
    ],
    main: 'condition supply impulse',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_07upmmt' // Емкости для приемки и хранения
    ],
    main: 'condition litres cooling',
    more: 'orientation brand model year'
  },
  {
    ids: [
      'cat_189rqva' // Заквасочники
    ],
    main: 'condition litres',
    more: 'sections brand model year'
  },
  {
    ids: [
      'cat_0y05s1q' // Модульные молочные заводы
    ],
    main: 'condition milk_day product_kind',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_18vyzj0' // Насосы пищевые молочные
    ],
    main: 'condition pump flow head',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_1dt8ytu', // Для производства сгущенного молока
      'cat_1uw6sz0' // Для производства сухого молока
    ],
    main: 'condition machine',
    more: 'evaporation brand model year'
  },
  {
    ids: [
      'cat_1anp28z', // Для производства сливочного масла и спредов
      'cat_11ynejx', // Для производства сыра
      'cat_0ey4jas', // Для производства творога
      'cat_0wlyeyf' // Для производства соусов, майонеза, кетчупов
    ],
    main: 'condition machine',
    more: 'litres brand model year'
  },
  {
    ids: [
      'cat_0a8y9i9' // Пастеризаторы и охладители
    ],
    main: 'condition milk_unit',
    more: 'litres liquid_rate brand model year'
  },
  {
    ids: [
      'cat_18ge3po' // Линии для предпродажной подготовки
    ],
    main: 'condition raw_material grain_rate',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_1hqghlm' // Для варки, выпаривания, бланширования
    ],
    main: 'condition operation heat',
    more: 'litres brand model year'
  },
  {
    ids: [
      'cat_1utns82', // Оборудование для консервирования
      'cat_11hr5jk' // Для консервирования продуктов
    ],
    main: 'condition operation tare',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_17g4c08' // Для мойки и подготовки
    ],
    main: 'condition raw_material food_rate',
    more: 'wash brand model year'
  },
  {
    ids: [
      'cat_0fxxpa8' // Для производства сахара
    ],
    main: 'condition operation',
    more: 'tons_day brand model year'
  },
  {
    ids: [
      'cat_034m69i' // Для разделки, нарезки, шинковки
    ],
    main: 'condition slice food_rate',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_1py0jwb' // Для сушки
    ],
    main: 'condition dryer',
    more: 'loading brand model year'
  },
  {
    ids: [
      'cat_16ltrb4' // Протирочные машины
    ],
    main: 'condition food_rate',
    more: 'sieve brand model year'
  },
  {
    ids: [
      'cat_0zu5fza' // Сортировщики и калибровщики
    ],
    main: 'condition sorting raw_material grain_rate',
    more: 'fractions brand model year'
  },
  {
    ids: [
      'cat_182p1as' // Столы переборочные
    ],
    main: 'condition table_type length',
    more: 'band brand model year'
  },
  {
    ids: [
      'cat_1ycnt1w', // Для производства кормов
      'cat_0cwgfo0' // Для производства макаронных изделий
    ],
    main: 'condition machine food_rate',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_0fs9lsp' // Варочно-жарочное оборудование
    ],
    main: 'condition machine heat',
    more: 'litres brand model year'
  },
  {
    ids: [
      'cat_0odmz9w' // Для переработки яиц
    ],
    main: 'condition operation',
    more: 'eggs_rate brand model year'
  },
  {
    ids: [
      'cat_1mp7g8x' // Для производства безалкогольных напитков
    ],
    main: 'condition operation',
    more: 'bottles brand model year'
  },
  {
    ids: [
      'cat_0kqwsxu' // Для производства готовых завтраков, чипсов, снеков
    ],
    main: 'condition product_kind food_rate',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_0du9n3i' // Для производства чая
    ],
    main: 'condition operation',
    more: 'food_rate brand model year'
  },
  {
    ids: [
      'cat_16j86si' // По переработке зерновых продуктов
    ],
    main: 'condition operation food_rate',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_0njy3v4' // По переработке орехов, семечек
    ],
    main: 'condition operation raw_material food_rate',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_0nyy37c' // Климатические шкафы
    ],
    main: 'condition litres temperature',
    more: 'humidity brand model year'
  },
  {
    ids: [
      'cat_03ktlcu' // Лабораторное оборудование
    ],
    main: 'condition device_type usage',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_02jwrte' // Машины семяочистительные
    ],
    main: 'condition cleaning seeds_rate',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_0xdrt3j' // Для гидропоники
    ],
    main: 'condition hydro',
    more: 'places brand model year'
  },
  {
    ids: [
      'cat_1184h15' // Для грибоводства
    ],
    main: 'condition machine stage_name',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_1xmfsme' // Для контроля окружающей среды
    ],
    main: 'condition indicator',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_1nbzrfh' // Для полива и орошения
    ],
    main: 'condition irrigation',
    more: 'flow pressure brand model year'
  },
  {
    ids: [
      'cat_1b636p0' // Для приготовления растворов удобрений
    ],
    main: 'condition machine',
    more: 'channels brand model year'
  },
  {
    ids: [
      'cat_0bqr2ii', // Для садоводства
      'cat_0iub1be', // Для цветоводства
      'cat_0bjuehy', // Для рыбоводства
      'cat_0x2s13e', // Прочая с/х техника
      'cat_0p7ecm8', // Техника для животноводства
      'cat_19kg2us' // Техника для садоводства
    ],
    main: 'condition machine',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_0iuv3rx' // Посадочное оборудование
    ],
    main: 'condition seedling rows',
    more: 'spacing brand model year'
  },
  {
    ids: [
      'cat_0l4y9fa', // Протравливатели семян
      'cat_1i19yje' // Техника для хранения зерна в рукавах
    ],
    main: 'condition machine grain_rate',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_1g26x1i' // Теплицы
    ],
    main: 'condition cover width length',
    more: 'building_height brand model year'
  },
  {
    ids: [
      'cat_1fh5hzy' // Глазировочные, дражировочные машины
    ],
    main: 'condition machine',
    more: 'loading band brand model year'
  },
  {
    ids: [
      'cat_0krmpy0' // Дозаторы начинок, шприцы, депозиторы
    ],
    main: 'condition dispenser dose',
    more: 'nozzles brand model year'
  },
  {
    ids: [
      'cat_1x93cct' // Миксеры, кремовзбивальные машины
    ],
    main: 'condition mixer bowl voltage',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_0agu2j9' // Мукопросеиватели
    ],
    main: 'condition food_rate voltage',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_08k2y1g' // Отсадочные машины
    ],
    main: 'condition product_kind tray',
    more: 'rows brand model year'
  },
  {
    ids: [
      'cat_179b77p' // Печи хлебопекарные
    ],
    main: 'condition oven heat levels',
    more: 'tray_format brand model year'
  },
  {
    ids: [
      'cat_1u71jrb' // Тестозакаточные, формующие машины
    ],
    main: 'condition product_kind piece_rate',
    more: 'portion brand model year'
  },
  {
    ids: [
      'cat_1x3aisl' // Тестомесильные машины
    ],
    main: 'condition kneader dough voltage',
    more: 'bowl brand model year'
  },
  {
    ids: [
      'cat_1q6vhr7' // Тестораскатывающие машины
    ],
    main: 'condition roll_width drive',
    more: 'thickness brand model year'
  },
  {
    ids: [
      'cat_1sg54nb' // Весоизмерительное
    ],
    main: 'condition scales lift_load',
    more: 'precision brand model year'
  },
  {
    ids: [
      'cat_0dgu93v' // Емкостное
    ],
    main: 'condition litres material',
    more: 'orientation brand model year'
  },
  {
    ids: [
      'cat_1878n6b' // Моечное и санитарно-гигиеническое
    ],
    main: 'condition machine object_type',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_0shylhr' // Для переработки с/х отходов
    ],
    main: 'condition waste_type operation',
    more: 'grain_rate brand model year'
  },
  {
    ids: [
      'cat_1kh028g' // Для птицеводства
    ],
    main: 'condition machine poultry_kind',
    more: 'eggs brand model year'
  },
  {
    ids: [
      'cat_1qktnpu' // Ульи и комплектующие
    ],
    main: 'condition hive frame_type',
    more: 'frames brand model'
  },
  {
    ids: [
      'cat_1h00i18' // Медогонки и оборудование для переработки мёда
    ],
    main: 'condition honey_machine',
    more: 'frames drive brand model year'
  },
  {
    ids: [
      'cat_0vq6l83' // Для складов и хранилищ
    ],
    main: 'condition machine',
    more: 'lift_load lift_height brand model year'
  },
  {
    ids: [
      'cat_1qiw8t4' // Сушильное
    ],
    main: 'condition dryer raw_material',
    more: 'loading brand model year'
  },
  {
    ids: [
      'cat_1ra8dd6' // Холодильное
    ],
    main: 'condition machine temperature',
    more: 'volume brand model year'
  },
  {
    ids: [
      'cat_1sr462l' // Маркировочное и этикетировочное оборудование
    ],
    main: 'condition machine tare',
    more: 'marking brand model year'
  },
  {
    ids: [
      'cat_1aoame0' // Оборудование для производства упаковки
    ],
    main: 'condition product_kind machine',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_1wez252' // Упаковочное и фасовочное оборудование
    ],
    main: 'condition packing raw_material',
    more: 'dose brand model year'
  },
  {
    ids: [
      'cat_0x8n8vv', // Замороженные овощи и фрукты
      'cat_1ht4nyi', // Масложировая продукция
      'cat_0bqao0g', // Кондитерские изделия
      'cat_1k63nfz', // Крахмало-паточная продукция, сиропы
      'cat_1by04ct', // Продукты быстрого приготовления
      'cat_131epti', // Прочая пищевая продукция
      'cat_1xvbkpn', // Снековая продукция
      'cat_0lqh3en' // Хлебобулочные изделия
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'product_kind minimum_order packaging_type',
    more: 'manufacturer net_weight'
  },
  {
    ids: [
      'cat_0wt0wvk', // Грибы солёные, солено-отварные, маринованные
      'cat_1dkw97f', // Консервы молочные
      'cat_0zlshpz', // Консервы мясные
      'cat_1co2low', // Консервы мясорастительные
      'cat_0brh0fo', // Консервы овощные, соления, квашения
      'cat_0of1v0n', // Консервы рыбные
      'cat_11q3g5j', // Консервы фруктово-ягодные
      'cat_1tb9kij', // Пасты, пюре
      'cat_048gjwq' // Соусы, кетчуп, майонез
    ],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'product_kind packaging_type',
    more: 'shelf_life package_weight'
  },
  {
    ids: [
      'cat_18tizcm', // Булгур, кускус
      'cat_087tdjx', // Горох сушеный (целый, колотый)
      'cat_0s0ief1', // Крупа гречневая
      'cat_0v7zcm6', // Крупа киноа
      'cat_1szm2cr', // Крупа кукурузная
      'cat_0iggkc0', // Крупа манная
      'cat_0lono8j', // Крупа овсяная
      'cat_1kv4x1v', // Крупа перловая
      'cat_1xoh8pf', // Крупа полбяная
      'cat_1tgp0pb', // Крупа пшеничная
      'cat_1hc3150', // Крупа пшенная
      'cat_0fmctmz', // Крупа рисовая
      'cat_07w3fse', // Крупа ячневая
      'cat_055rfhx', // Хлопья овсяные и зерновые
      'cat_0051qg3', // Прочие бобовые (чечевица, фасоль, нут, маш)
      'cat_14gaaqi', // Пряности, специи, приправы
      'cat_0ilnm76', // Сушёные овощи, фрукты, сухофрукты
      'cat_02ejdeq', // Чай, кофе, какао-напитки
      'cat_07ii45g', // Экстракты растительные пищевые
      'cat_1usdrs9', // Изоляты, текстураты, соевые белки
      'cat_1kzzueq', // Какао-порошок, какао-бобы, кэроб
      'cat_06yp324', // Макаронные изделия
      'cat_1adlv1e', // Мука амарантовая
      'cat_1yt9573', // Мука гороховая
      'cat_0g9wash', // Мука грецкого ореха
      'cat_1tdbef4', // Мука гречневая
      'cat_14eczyn', // Мука из зародышей пшеницы
      'cat_0szarc0', // Мука кукурузная
      'cat_0eennb1', // Мука кунжутная
      'cat_0teogk7', // Мука льняная
      'cat_1b4cf2f', // Мука нутовая
      'cat_1o32j72', // Мука овсяная
      'cat_1qmtwtp', // Мука ореховая
      'cat_1gio414', // Мука полбяная
      'cat_0d5ibu6', // Мука пшеничная
      'cat_1cxc1va', // Мука расторопши
      'cat_1bbdsio', // Мука ржаная
      'cat_0xfj7be', // Мука рисовая
      'cat_food_salt', // Пищевая соль
      'cat_09ly9uo', // Сахар
      'cat_0fg18i2', // Солод
      'cat_1c60ue9' // Яичный порошок, меланж
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'minimum_order packaging_type',
    more: 'variety package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_06foxzk', // Йогурт
      'cat_0drchyi', // Кефир
      'cat_1y1qsok', // Кумыс
      'cat_0b5yn8d', // Кисломолочные продукты
      'cat_01my04p', // Масло сливочное, пасты масляные
      'cat_1ne5hw4', // Молочные десерты
      'cat_0lrz5kh', // Молочные коктейли
      'cat_1tkrst4', // Молочные продукты для детей
      'cat_0xckxgk', // Мороженое
      'cat_1cipgrd', // Растительные заменители пищевого молока и сливок
      'cat_19wp3hc', // Ряженка
      'cat_19e3ji8', // Сгущенное молоко
      'cat_1e4irry', // Сметана
      'cat_1a45kl1' // Творог и творожные изделия
    ],
    supply: { key: 'batch_weight', units: 'кг т л' },
    main: 'fat packaging_type',
    more: 'manufacturer package_size'
  },
  {
    ids: [
      'cat_1oeu6m8', // Молоко
      'cat_1np298a', // Молочный жир
      'cat_0uqhci7', // Сливки
      'cat_0101aov' // Сыворотка
    ],
    supply: { key: 'batch_weight', units: 'кг т л' },
    main: 'fat batch_weight packaging_type',
    more: 'manufacturer package_size'
  },
  {
    ids: [
      'cat_1jg2vhr' // Молочный белок
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'protein_content batch_weight packaging_type',
    more: 'package_size'
  },
  {
    ids: [
      'cat_1hm2hlm' // Сухое молоко, сухие натуральные сливки
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'fat batch_weight packaging_type',
    more: 'manufacturer package_size',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_0ka7lyq' // Сыры
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'cheese packaging_type',
    more: 'manufacturer fat package_size'
  },
  {
    ids: [
      'cat_0bdia8v', // Баранина
      'cat_0q9u2f9', // Говядина
      'cat_0x49d8a', // Козлятина
      'cat_02e2546', // Конина
      'cat_0mqnt59', // Кролик
      'cat_11py8cf', // Птица
      'cat_1d60fe7' // Свинина
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'thermal_state cut_type batch_weight packaging_type',
    more: 'shelf_life package_weight'
  },
  {
    ids: [
      'cat_094vcd8', // Готовые мясные продукты, полуфабрикаты
      'cat_0jsk680' // Колбасные изделия и мясные деликатесы
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'animal_species product_kind packaging_type',
    more: 'batch_weight package_weight'
  },
  {
    ids: [
      'cat_0o4wq56', // Субпродукты
      'cat_171xb33', // Сырое сало (шпик), жир-сырец
      'cat_0ehvtia' // Фарш
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'animal_species thermal_state packaging_type',
    more: 'batch_weight package_weight'
  },
  {
    ids: [
      'cat_14kwtft' // Безалкогольные напитки, соки, воды
    ],
    supply: { key: 'batch_weight', units: 'кг т л' },
    main: 'product_kind minimum_order packaging_type',
    more: 'manufacturer package_size'
  },
  {
    ids: [
      'cat_060tjc4', // Готовые рыбные продукты и полуфабрикаты
      'cat_09vzt23', // Икра рыбы
      'cat_1127w0o', // Моллюски и ракообразные
      'cat_1xxlijr', // Морская капуста, водоросли
      'cat_13oki8z', // Прочие морепродукты
      'cat_0z3rjq6', // Рыба вяленая, сушеная
      'cat_00iv7u5', // Рыба копчёная
      'cat_0eoptbs', // Рыба свежемороженая
      'cat_05ta2xf', // Рыба соленая
      'cat_0gqvavb', // Рыбные субпродукты
      'cat_0j5woj7' // Фарш рыбный
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'fish_species fish_cut packaging_type',
    more: 'batch_weight package_weight'
  },
  {
    ids: [
      'cat_05cprr7' // Рыба живая, охлаждённая
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'fish_species thermal_state fish_weight packaging_type',
    more: 'batch_weight package_weight'
  },
  {
    ids: [
      'cat_0o79fu8' // Грибы пищевые
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'species physical_state packaging_type',
    more: 'minimum_order package_weight'
  },
  {
    ids: [GREEN_ASSORTMENT_ID],
    supply: { key: 'batch_weight', units: 'кг шт.' },
    main: GREEN_TYPES_KEY + ' minimum_order packaging_type',
    more: 'bunch_weight package_weight'
  },
  {
    ids: [...GREEN_TYPES.map(item => item.id), 'cat_other_greens'],
    supply: { key: 'batch_weight', units: 'кг шт.' },
    main: 'minimum_order packaging_type',
    more: 'bunch_weight package_weight'
  },
  {
    ids: [
      'cat_01smflp', // Баклажаны
      'cat_0pq66uz', // Перец болгарский
      'cat_0e3pwnl', // Помидоры
      'cat_1gz9nbz', // Редис
      'cat_0hjcwky', // Редька
      'cat_0mmm80p', // Чеснок
      'cat_01wc55w', // Абрикосы
      'cat_1ktn8ye', // Айва
      'cat_1wy16hw', // Алыча
      'cat_1jjy8kv', // Апельсины
      'cat_11n1hyr', // Вишня
      'cat_1d340an', // Голубика
      'cat_1g5jlwx', // Гранат
      'cat_0o22lqq', // Грейпфрут
      'cat_0a7lc3x', // Груши
      'cat_1tubs67', // Ежевика
      'cat_18z6b5v', // Клубника
      'cat_0mf8ojt', // Лайм
      'cat_0uyalki', // Лимоны
      'cat_13ohhf2', // Мандарины
      'cat_0s8p3fv', // Нектарины
      'cat_12puq3i', // Персики
      'cat_1iqef8k', // Помело
      'cat_162jwym', // Сливы
      'cat_0na35xk', // Черешня
      'cat_0tie794' // Яблоки
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'caliber minimum_order packaging_type',
    more: 'variety batch_weight package_weight',
    packaging: 'fresh'
  },
  {
    ids: [
      'cat_0er2qyi', // Батат
      'cat_1qxozdn', // Кабачки
      'cat_1429kfn', // Капуста белокочанная
      'cat_01ytrgz', // Капуста пекинская
      'cat_10pzif3', // Капуста цветная и брокколи
      'cat_1enxy04', // Огурцы
      'cat_1qm3omj', // Пастернак
      'cat_1i4au99', // Перец острый
      'cat_0p30ulk', // Ревень
      'cat_0mxrdqt', // Сахарная кукуруза
      'cat_0ynb6jx', // Сельдерей
      'cat_1bb388h', // Топинамбур
      'cat_1d7wlco', // Тыква
      'cat_0cq8tv3', // Фасоль стручковая
      'cat_1f4un0x', // Авокадо
      'cat_0ovomul', // Ананасы
      'cat_1ni48fx', // Арбузы
      'cat_0wlt41f', // Бананы
      'cat_1q5sz7y', // Барбарис
      'cat_1eko779', // Боярышник
      'cat_1if0qad', // Брусника
      'cat_1c33ry5', // Виноград
      'cat_1wstkzs', // Годжи
      'cat_1pdr19p', // Гуава
      'cat_0gj915n', // Дыни
      'cat_02b7j0v', // Жимолость
      'cat_12x1fms', // Земляника
      'cat_1xtfm9m', // Инжир
      'cat_1djpfn8', // Ирга
      'cat_1e10bar', // Калина
      'cat_0id5rdb', // Киви
      'cat_0xo56oe', // Клюква
      'cat_1q6gint', // Крыжовник
      'cat_1q1rjvp', // Малина
      'cat_0owq1vz', // Манго
      'cat_0ujoi0s', // Маракуйя
      'cat_1tmpvkf', // Можжевеловая ягода
      'cat_06wz08b', // Морошка
      'cat_0gtgnpg', // Облепиха
      'cat_14sbsfb', // Папайя
      'cat_0fbfqwy', // Рябина
      'cat_0ylz32v', // Смородина
      'cat_0mvfn1k', // Фейхоа
      'cat_12eamms', // Финики
      'cat_0dv6489', // Хурма
      'cat_0w7j6zo', // Черёмуха
      'cat_1gzl52q', // Черника
      'cat_0r78pv1', // Шиповник
      'cat_19q2o4r' // Экзотические фрукты
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'minimum_order packaging_type',
    more: 'variety batch_weight package_weight',
    packaging: 'fresh'
  },
  {
    ids: [
      'cat_1gs2dw7' // Картофель
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'potato_use caliber minimum_order packaging_type',
    more: 'variety batch_weight package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_1mqk3yg', // Лук репчатый
      'cat_1lcfzd9', // Морковь
      'cat_1allj51' // Свекла столовая
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'caliber minimum_order packaging_type',
    more: 'variety batch_weight package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_1x0uk0y', // Арахис
      'cat_08nn1g3', // Бразильский орех
      'cat_03z9m0h', // Грецкий орех
      'cat_1fttldi', // Каштаны
      'cat_05hgenl', // Кедровый орех
      'cat_1pluf2j', // Кешью
      'cat_10y3mbv', // Кокосовый орех
      'cat_08pv2h9', // Макадамия
      'cat_0lzm79i', // Миндаль
      'cat_1yhtjhd', // Орех кола
      'cat_0g1jdhz', // Пекан
      'cat_0zjfh26', // Семена тыквы
      'cat_1xe0vwj', // Фисташки
      'cat_0skf4n3', // Фундук
      'cat_12m32pd' // Прочие орехи
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'shell minimum_order packaging_type',
    more: 'harvest_year variety package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_1qdd6co' // Яйцо
    ],
    supply: { key: 'quantity', units: 'шт. дес.' },
    main: 'poultry_kind egg_use packaging_type',
    more: 'egg_category quantity eggs_pack',
    packaging: 'eggs'
  },
  {
    ids: [
      'cat_1gle48u', // Мёд натуральный (монофлорный, полифлорный)
      'cat_09mvioa' // Мёд в сотах
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'honey_type collection_year packaging_type',
    more: 'physical_state package_weight'
  },
  {
    ids: [
      'cat_0jp7o5w', // Перга, пыльца (обножка)
      'cat_0ebj1vf', // Прополис
      'cat_10zckab' // Маточное молочко, трутневый гомогенат
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'product_state collection_year',
    more: 'laboratory_report'
  },
  {
    ids: [
      'cat_18a1tul' // Воск пчелиный
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'wax_form grade',
    more: 'batch_weight'
  },
  {
    ids: [
      'cat_0siotdf', // Бобы
      'cat_19zmvje', // Горох
      'cat_03zxral', // Люпин
      'cat_0kgy49w', // Маш
      'cat_1csqohe', // Нут
      'cat_1cdkep0', // Фасоль
      'cat_16bh5h0', // Чечевица
      'cat_0ojrf90', // Горчица
      'cat_1cgy2zr', // Конопля техническая
      'cat_02ti52l', // Кориандр
      'cat_0ag9mof', // Косточки облепихи
      'cat_0liade7', // Кунжут
      'cat_0enceu9', // Лён
      'cat_12wbj0c', // Расторопша
      'cat_05lw8vy', // Редька масличная
      'cat_032ra3t', // Рыжик
      'cat_0q0imxw', // Сафлор
      'cat_16ndgam', // Семечки тыквенные
      'cat_1rmmd8j', // Тмин
      'cat_02ogivb', // Чиа
      'cat_19hsc6m' // Семена цветов, газонных трав, декоративных культур
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'harvest_year batch_weight moisture packaging_type',
    more: 'variety package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_paddy_rice', // Рис-сырец
      'cat_1q43jts', // Гречиха
      'cat_0wtf5fu', // Кукуруза
      'cat_0y3g1cm', // Овёс
      'cat_0ge6nyv', // Полба
      'cat_1jhb608', // Просо
      'cat_1j1qlb4', // Рожь
      'cat_099yfzw', // Сорго
      'cat_1vxpbp2', // Тритикале
      'cat_1qubdew' // Ячмень
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'grain_use harvest_year batch_weight packaging_type',
    more: 'moisture grain_nature package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_1fxba3p' // Пшеница
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'wheat_class protein_content batch_weight packaging_type',
    more: 'harvest_year moisture gluten package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_1svp874', // Соя
      'cat_04wtv4g' // Соя (соевые бобы)
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'protein_content moisture batch_weight packaging_type',
    more: 'harvest_year package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_1cuzeav', // Анис
      'cat_1dfd402', // Имбирь
      'cat_0gofn04', // Кориандр
      'cat_1ii9cyu', // Лавровый лист
      'cat_17s3uwa', // Лекарственное растительное сырьё
      'cat_0v3ovqc', // Мята
      'cat_0m2khoi', // Стевия
      'cat_0jvhtay', // Хмель
      'cat_0v59u0s', // Хрен
      'cat_1wa40zv' // Лекарственные травы, дикоросы
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'processing_state packaging_type',
    more: 'batch_weight package_weight'
  },
  {
    ids: [
      'cat_0r0f6xj', // Горчица
      'cat_147zcow', // Конопля техническая
      'cat_1b6n7zd', // Лён технический/Лён-долгунец
      'cat_1paaixj', // Мак
      'cat_0n0ueux', // Прядильные культуры
      'cat_0a19atc', // Сахарный тростник
      'cat_059n8yg' // Хлопчатник
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'batch_weight harvest_year packaging_type',
    more: 'moisture package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_1yhcqv8' // Сахарная свекла
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'sugar batch_weight packaging_type',
    more: 'harvest_year package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_0u9kbn3', // Подсолнечник
      'cat_0kefy2i' // Рапс
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'oil moisture batch_weight packaging_type',
    more: 'harvest_year package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_1yj1jmo' // Сушёные цветы для кондитерских изделий и чая
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'batch_weight',
    more: 'species_name'
  },
  {
    ids: [
      'cat_0tbcnmz' // Мицелий, грибные блоки
    ],
    supply: { key: 'quantity', units: 'шт. кг' },
    main: 'product_form species',
    more: 'substrate weight quantity'
  },
  {
    ids: [
      'cat_1rps3f4', // Семена зерновых и зернобобовых культур
      'cat_1b5c9iq', // Семена кормовых, силосных и пастбищных трав
      'cat_0he395e', // Семена масличных культур
      'cat_1fh9oor' // Семена технических культур
    ],
    supply: { key: 'batch_weight', units: 'г кг т шт.' },
    main: 'crop reproduction germination packaging_type',
    more: 'variety treated batch_weight package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_1q41av5', // Семена лекарственных растений
      'cat_16ttg4a', // Семена бахчевых культур
      'cat_0w2yt75', // Семена деревьев и кустарников
      'cat_0boimcd', // Семена медоносных растений
      'cat_1gzr2wi', // Семена овощных культур
      'cat_0a49sh6' // Семена плодово-ягодных культур
    ],
    supply: { key: 'batch_weight', units: 'г кг т шт.' },
    main: 'crop germination packaging_type',
    more: 'variety harvest_year package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_1n1tqpe' // Рассада овощных культур
    ],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'crop root_system',
    more: 'variety age quantity'
  },
  {
    ids: [
      'cat_0l8i3z5' // Семена, рассада, саженцы цветов и декоративных культур
    ],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'material_type crop packaging_type',
    more: 'variety quantity package_weight'
  },
  {
    ids: [
      'cat_0gv6igf', // Саженцы лиственных деревьев
      'cat_0vpd4k4', // Саженцы хвойных пород
      'cat_1r69b6q' // Саженцы лиственных кустарников
    ],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'crop root_system height',
    more: 'variety age quantity'
  },
  {
    ids: [
      'cat_14y5w5k' // Рассада, саженцы плодово-ягодных культур
    ],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'crop age root_system',
    more: 'variety rootstock quantity'
  },
  {
    ids: [
      'cat_172a5ce', // Двигатели и узлы в сборе (КПП, мосты)
      'cat_1dcmo42', // Для животноводческого и фермерского оборудования
      'cat_1e7ees6', // Для кормозаготовительной техники
      'cat_1jmmpvo', // Для опрыскивателей
      'cat_1ve4x6a', // Для погрузчиков
      'cat_1qqlnl7', // Для посевной техники
      'cat_0qht1fa', // Для почвообрабатывающей техники
      'cat_0srcn0p', // Для прочих с/х полевых машин
      'cat_09qkr8z', // Для с/х прицепов
      'cat_0h2r76l', // Для тракторов
      'cat_1shw3nb' // Для уборочной техники
    ],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'condition part_origin part_number',
    more: 'compatible_brand compatible_model'
  },
  {
    ids: [
      'cat_0sd5rk6', // Кормозаготовительная техника
      'cat_1t320o7', // Бульдозерные отвалы
      'cat_09omyeu', // Грунторезы (баровое оборудование)
      'cat_0f3wo5o', // Бороны
      'cat_1eynrtk', // Глубокорыхлители
      'cat_0tk72ui', // Гребнеобразователи
      'cat_0xat15o', // Камнеподборщики
      'cat_1opjg7b', // Канавокопатели
      'cat_19r8oc1', // Катки
      'cat_0nseq21', // Комбинированные агрегаты
      'cat_0etckuv', // Компакторы
      'cat_0qaykr0', // Культиваторы
      'cat_0qg2a3y', // Лущильники
      'cat_090fq69', // Машины для формирования парников
      'cat_0m7gsjb', // Мульчировщики
      'cat_114av9s', // Окучники
      'cat_0jkazjm', // Планировщики почвы
      'cat_1emhud8', // Пленкоукладчики
      'cat_0ud9fic', // Прополочные машины
      'cat_0ucklcq', // Фрезы
      'cat_0udqdxa', // Ботвоудалители
      'cat_0asbpja', // Измельчитель соломы
      'cat_0kibh0p', // Картофелекопатели
      'cat_0e8dp30' // Лукокопатели
    ],
    main: 'condition working_width required_power',
    more: 'hitch brand model year'
  },
  {
    ids: [
      'cat_1ooogwc', // Грузозахватные механизмы
      'cat_0ordji0' // Грузоподъемное оборудование
    ],
    main: 'condition lift_load',
    more: 'lift_height brand model year'
  },
  {
    ids: [
      'cat_1bqyg7h' // Загрузочные шнеки
    ],
    main: 'condition length grain_rate',
    more: 'diameter brand model year'
  },
  {
    ids: [
      'cat_061bu4i' // Опрыскиватели
    ],
    main: 'condition hitch litres working_width',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_1hsvyq7' // Посевная техника
    ],
    main: 'condition seeder working_width',
    more: 'rows spacing brand model year'
  },
  {
    ids: [
      'cat_0j04nwb' // Плуги
    ],
    main: 'condition bodies plough',
    more: 'required_power brand model year'
  },
  {
    ids: [
      'cat_06sqbm4' // Прицепы и полуприцепы
    ],
    main: 'condition body_type tons',
    more: 'volume brand model year'
  },
  {
    ids: [
      'cat_1mietyh' // Техника для внесения удобрения
    ],
    main: 'condition fertilizer_kind working_width',
    more: 'bin brand model year'
  },
  {
    ids: [
      'cat_1a5miey' // Тракторы сельскохозяйственные
    ],
    main: 'condition power tractor_drive hours',
    more: 'transmission brand model year'
  },
  {
    ids: [
      'cat_1puznjn' // Жатки
    ],
    main: 'condition crop working_width',
    more: 'compatible_model brand model year'
  },
  {
    ids: [
      'cat_1xhdsxj' // Комбайны
    ],
    main: 'condition combine hours',
    more: 'header working_width brand model year'
  },
  {
    ids: [
      'cat_0wboir6' // Агродроны
    ],
    main: 'condition usage payload',
    more: 'litres brand model year'
  },
  {
    ids: [
      'cat_0xkh2c8', // Зерновозы
      'cat_1ijqwul' // Кормовозы
    ],
    main: 'condition tons mileage',
    more: 'volume brand model year'
  },
  {
    ids: [
      'cat_09bszjm' // Молоковозы
    ],
    main: 'condition litres mileage',
    more: 'sections brand model year'
  },
  {
    ids: [
      'cat_0vvlt81' // Сельхозники
    ],
    main: 'condition tons mileage',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_03udhbs' // Скотовозы
    ],
    main: 'condition tons mileage',
    more: 'tiers brand model year'
  },
  {
    ids: [
      'cat_0rfa6jj' // Мини-техника, мотокультиваторы, мотоблоки
    ],
    main: 'condition machine power',
    more: 'brand model year'
  },
  {
    ids: [
      'cat_1dttw86' // Навигационные и контрольные системы
    ],
    main: 'condition device_type rtk',
    more: 'compatibility brand model year'
  },
  {
    ids: [
      'cat_1pkkqxu' // Погрузчики
    ],
    main: 'condition loader lift_load lift_height',
    more: 'hours brand model year'
  },
  {
    ids: [
      'cat_06fxstz' // Техника для полива и орошения
    ],
    main: 'condition irrigation flow',
    more: 'pressure brand model year'
  },
  {
    ids: [
      'cat_1ucc3cw' // Пластиковые емкости крупногабаритные
    ],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'capacity condition',
    more: 'material_type dimensions'
  },
  {
    ids: [
      'cat_0pwxnvr', // Тара, упаковка
      'cat_1bypbd1' // Упаковочные материалы и сырьё
    ],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'packaging_form material_type',
    more: 'dimensions quantity'
  },
  {
    ids: [
      'cat_187w6vh' // Натуральные оболочки
    ],
    supply: { key: 'batch_weight', units: 'кг шт.' },
    main: 'treatment_type gauge packaging_type',
    more: 'batch_weight package_weight'
  },
  {
    ids: [
      'cat_1ahqgys', // Овечьи шкуры
      'cat_0vspqr4' // Шкуры
    ],
    supply: { key: 'batch_weight', units: 'кг шт.' },
    main: 'treatment_type packaging_type',
    more: 'batch_weight package_weight'
  },
  {
    ids: [
      'cat_1oz8wnl' // Перо, пух
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'poultry_kind treatment_type packaging_type',
    more: 'down batch_weight package_weight'
  },
  {
    ids: [
      'cat_1hxlpw4' // Шерсть
    ],
    supply: { key: 'batch_weight', units: 'кг т' },
    main: 'treatment_type fineness packaging_type',
    more: 'fibre_length batch_weight package_weight'
  },
  {
    ids: [
      'cat_03y6e5a' // Ангары и каркасно-тентовые конструкции
    ],
    main: 'width length building_height',
    more: 'cover'
  },
  {
    ids: [
      'cat_0htqm0u', // Веники и травы для бани
      'cat_001g8zu', // Прочие с/х товары
      'cat_0oyyx0j', // Различные товары для пищевой промышленности
      'cat_00klv4u', // Амуниция для лошадей
      'cat_1gidzmd', // Ветеринарные и зоотехнические товары
      'cat_0mq29i4', // Расходные материалы
      'cat_1t05xk2' // Средства защиты от насекомых и грызунов
    ],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'usage',
    more: 'manufacturer'
  },
  {
    ids: [
      'cat_0abat4y' // Горюче-смазочные материалы
    ],
    supply: { key: 'batch_weight', units: 'кг т л' },
    main: 'fuel_type packaging_type',
    more: 'manufacturer package_volume'
  },
  {
    ids: [
      'cat_1rcfclg' // Пеллеты, дрова, топливные брикеты, уголь древесный
    ],
    supply: { key: 'batch_weight', units: 'кг т м³' },
    main: 'fuel_type packaging_type',
    more: 'batch_weight package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_0vhvwcn' // Программное обеспечение АПК
    ],
    main: 'usage license',
    more: 'version'
  },
  {
    ids: [
      'cat_0rh26og' // Влагомеры
    ],
    main: 'raw_material',
    more: 'manufacturer'
  },
  {
    ids: [
      'cat_1dlnmps' // Кассеты и горшки для рассады
    ],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'product_kind cell_volume',
    more: 'cells'
  },
  {
    ids: [
      'cat_0ez1mzi', // Комплектующие
      'cat_0zl07p7', // Опрыскиватели садовые ручные
      'cat_0hpazuf', // Полимерные рукава для хранения сельхозпродукции
      'cat_114ijs6', // Садовый инвентарь
      'cat_0geyn71', // Сеялки ручные
      'cat_1deh59a' // Шпагат и сетка
    ],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'usage',
    more: 'dimensions material_description'
  },
  {
    ids: [
      'cat_1glk7sd', // Органический материал для мульчирования
      'cat_11x7isb', // Подстилки для с/х животных
      'cat_0ssree4' // С/х отходы и побочные продукты производства
    ],
    supply: { key: 'batch_volume', units: 'кг т м³' },
    main: 'raw_type packaging_type',
    more: 'batch_volume package_weight',
    packaging: 'loose'
  },
  {
    ids: [
      'cat_0cgu5i4' // Спецодежда
    ],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'product_kind size season',
    more: 'material_description'
  },
  {
    ids: [
      'cat_1s0uuw0' // Укрывной материал, пленка, агроткань
    ],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'material width',
    more: 'density thickness length'
  },
  {
    ids: [
      'cat_0dvtic0' // Книги, документация, аграрные издания
    ],
    supply: { key: 'quantity', units: 'шт.' },
    main: 'author',
    more: 'book_year'
  },
  {
    ids: [
      'cat_0pypyaf' // Земли и объекты с/х недвижимости
    ],
    main: 'deal_type property_type area',
    more: 'land_use_type cadastral_number'
  },
  {
    ids: [
      'cat_02s8hvj' // Грузоперевозки
    ],
    main: 'vehicle_type capacity',
    more: 'cargo_type service_area'
  },
  {
    ids: [
      'cat_0v0e4gy', // Информационные услуги
      'cat_1rm8eoy', // Услуги дилера, дистрибьютора, агента
      'cat_0zs8ktt', // Услуги агронома
      'cat_0mjogbg', // Услуги ветеринара
      'cat_1eqnmy1', // Услуги сертификации
      'cat_010s234' // Учебные центры
    ],
    main: 'onsite',
    more: 'specialization service_area'
  },
  {
    ids: [
      'cat_1gzxue7', // Проектирование и строительство с/х объектов
      'cat_09o6sws' // Санитарная обработка
    ],
    main: 'object_type',
    more: 'service_area'
  },
  {
    ids: [
      'cat_1i6zqof', // Ремонт и сервисное обслуживание
      'cat_197t6zj' // Автоматизация и модернизация производства
    ],
    main: 'equipment_type onsite',
    more: 'service_area'
  },
  {
    ids: [
      'cat_0c4fbk3' // Складские услуги
    ],
    main: 'storage_type capacity',
    more: 'raw_material'
  },
  {
    ids: [
      'cat_1qjlvz1', // Услуги переработки с/х сырья
      'cat_0embg8u', // Услуги фасовки, упаковки, розлива
      'cat_19zuap7', // Производство продукции под ТМ заказчика
      'cat_13ubz4w' // Услуги по убою и первичной переработке
    ],
    main: 'raw_material min_batch',
    more: 'service_area'
  },
  {
    ids: [
      'cat_1ane4jb' // Услуги по уборке урожая
    ],
    main: 'crop min_area',
    more: 'equipment service_area'
  },
  {
    ids: [
      'cat_1ozkpk1' // Услуги полевых работ
    ],
    main: 'work_type min_area',
    more: 'equipment service_area'
  },
  {
    ids: [
      'cat_1byk23n' // Авиахимработы
    ],
    main: 'air_method min_area',
    more: 'service_area'
  },
  {
    ids: [
      'cat_0umoswa' // Аренда спецтехники
    ],
    main: 'equipment_type with_operator',
    more: 'min_hours service_area'
  },
  {
    ids: [
      'cat_1tbd5b4' // Инвестиции в с/х
    ],
    main: 'specialization',
    more: 'service_area'
  },
  {
    ids: [
      'cat_0jz90mp' // Сельский туризм
    ],
    main: 'format',
    more: 'guests'
  },
  {
    ids: [
      'cat_12l1fl5' // Услуги очистки, сушки и хранения зерна
    ],
    main: 'grain_service crop',
    more: 'min_batch'
  },
  {
    ids: [
      'cat_0c55oea' // Услуги по выращиванию рассады
    ],
    main: 'crop_type',
    more: 'quantity service_area'
  },
  {
    ids: [
      'cat_1jzm46b' // Услуги по подготовке семян
    ],
    main: 'prep_type',
    more: 'crop_type min_batch service_area'
  },
  {
    ids: [
      'cat_1uq7gr3' // Услуги по содержанию с/х животных
    ],
    main: 'animal_type',
    more: 'places'
  },
  {
    ids: [
      'cat_1m9uawl' // Утилизация отходов
    ],
    main: 'waste_type pickup',
    more: 'min_batch service_area'
  }
]

export const categoryProfiles = new Map(profiles.flatMap(profile => profile.ids.map(id => [id, profile] as const)))
