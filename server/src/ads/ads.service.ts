import {
  includeGreenAssortment,
  buildSearchConditions,
  normalizeSearchWords,
  useRussianForProduct
} from '@/search/ads-search'
import { GREEN_TYPES } from '@/categories/green-types'
import { canSelectCategory } from '@/categories/category-selection'
import { escapeSearchPattern } from '@/search/search-pattern'
import { recordMeasurementUnits } from '@/categories/measurement-units'
import { normalizeFeatureKeys } from '@/categories/feature-keys'
import { categoryPriceUnits } from '@/categories/price-units'
import { filterOptions } from '@/categories/catalog-features'
import { featureRangeErrors, saleQuantityError } from '@/categories/feature-range'
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException
} from '@nestjs/common'
import { PrismaService } from '@/prisma/prisma.service'
import { FileService } from '../file/file.service'
import 'multer'
import {
  AD_DRAFT_LIMIT,
  AD_LIMITS,
  AD_LOCATIONS_CACHE_TTL_MS,
  AD_PENDING_PAYMENT_WINDOW_MS,
  AD_STATUSES_BLOCKING_OWNER_REMOVAL
} from './constants/ads.constants'
import { isPremiumActive } from '@/premium/utils/is-premium-active.util'
import { CreateAdDto } from './dto/create-ad.dto'
import { SaveDraftDto } from './dto/save-draft.dto'
import { AdStatus, FeatureType, PriceUnit, Prisma } from '@/generated/prisma/client'
import { AdBumpStatus, AdServicePurchaseStatus } from '@/generated/prisma/enums'
import { UpdateAdDto } from './dto/update-ad.dto'
import { AdStateMachineService } from './ad-state-machine.service'
import { AdsSortBy, FindAdsQueryDto, VatFilter } from './dto/find-ads-query.dto'
import { FindMyAdsQueryDto } from './dto/find-my-ads-query.dto'
import { FindUserAdsAdminQueryDto } from './dto/find-user-ads-admin-query.dto'
import { AdminSetAdExpirationDto } from './dto/admin-set-ad-expiration.dto'
import { AdminSetAdCategoryDto } from './dto/admin-set-ad-category.dto'
import { GeocodeService, GeoPoint } from './geocode.service'
import { hasCoordinates } from './utils/has-coordinates.util'
import { publicAdSql, publicAdWhere } from './utils/public-ad.util'
import { ownerAdTerm } from './utils/publication-term.util'
import { enqueuePhotoDeletion } from './workers/purge-ad-with-photos'
import { AD_PHOTO_REQUIRED } from './constants/ads.constants'
import { getMissingPublishFields } from './utils/get-missing-publish-fields.util'
import { adPricePatch, toStoredAdPrice } from './utils/ad-price.util'
import { numericFeatureFilter } from './utils/numeric-feature-filter.util'
import { reconcileCategoryFeatures } from './utils/reconcile-category-features.util'
import { CategoriesService } from '@/categories/categories.service'
import { createHash, randomBytes } from 'crypto'
import { isDeepStrictEqual } from 'node:util'
import slugify from 'slugify'
import { UserService } from '@/user/user.service'
import { type AccountPhone, adPhoneResolver, verifiedPhones } from './utils/ad-phone'
import { TtlCache } from '@/libs/common/utils/ttl-cache.util'
import { NotificationsService } from '@/notifications/notifications.service'
import { StoredSellerRating, publicRatingFields } from '@/seller-reviews/utils/public-rating.util'
import { SiteSettingsService } from '@/site-settings/site-settings.service'

// Города федерального значения — у них DaData отдаёт city == region, из-за
// чего city_fias_id/city_with_type в ответе DaData пустые (см.
// AddressInput.handleAddressChange), и Ad.localityFiasId для таких
// объявлений вообще НЕ заполняется — есть только Ad.region/regionIsoCode.
// Поэтому при выборе такого города из справочника RuCity (у него свой,
// отдельный fiasId — см. ru-cities.ts) фильтровать по locality_fias_id
// бессмысленно: сравниваем по названию региона (ILIKE) вместо этого. ISO
// 3166-2:RU коды регионов мы намеренно не хардкодим (не удалось надёжно
// подтвердить точный формат, см. обсуждение), поэтому не region_iso_code.
const FEDERAL_CITY_REGION_NAMES: Record<string, string> = {
  '0c5b2444-70a0-4932-980c-b4dc0d3f02b5': 'Москва',
  'c2deb16a-0330-4f05-821f-1d09c93331e6': 'Санкт-Петербург',
  '6fdecb78-893a-4e3f-a5ba-aa062459463b': 'Севастополь'
}

// Форматирование подписи региона из полей справочника RuCity (region +
// regionType, взятых из hflabs/city как есть — там region в именительном
// падеже без типа, "Адыгея"/"Респ", а не готовая строка вроде DaData
// region_with_type). Обрабатывает только реально встречающиеся в датасете
// значения regionType (см. ru-cities.ts).
function formatRegionLabel(regionType: string | null, region: string): string {
  switch (regionType) {
    case 'Респ':
      return `Респ. ${region}`
    case 'край':
      return `${region} край`
    case 'обл':
      return `${region} обл.`
    case 'Аобл':
      return `${region} автономная обл.`
    case 'АО':
      return /округ/i.test(region) ? region : `${region} АО`
    case 'Чувашия':
      return `${region} - Чувашия`
    default:
      return region
  }
}

function formatCityLabel(city: {
  city: string
  cityType: string | null
  region: string
  regionType: string | null
  isFederalCity: boolean
}): string {
  // Федеральный город — регион и есть город, дублировать в подписи нечего.
  if (city.isFederalCity) return city.city

  const cityLabel = city.cityType ? `${city.cityType}. ${city.city}` : city.city

  return `${cityLabel}, ${formatRegionLabel(city.regionType, city.region)}`
}

// Регион, выбранный в фильтре (query.regionIsoCode — см. FindAdsQueryDto),
// сравнивается не по ISO-коду (мы намеренно не храним и не хардкодим
// ISO 3166-2:RU — не удалось надёжно подтвердить точный формат, см.
// обсуждение), а по вхождению БАЗОВОГО названия региона (как оно записано
// в справочнике RuCity, например "Алтай" или "Кабардино-Балкарская") в
// Ad.region (человекочитаемая строка вида "Кабардино-Балкарская Респ.",
// см. AddressInput) — этот базовый кусок названия у DaData и hflabs
// совпадает буквально, а тип региона ("Респ"/"край"/"обл", у DaData может
// стоять и до, и после названия) — нет, поэтому в сравнении не участвует.
//
// Матчим ЦЕЛЫМ словом (\y...\y), а не подстрокой — иначе "Алтай" совпал бы
// и внутри "Алтайский край" (проверено на реальном Postgres). Ведущие и
// хвостовые не-буквенные символы обрезаем — у одного региона в датасете
// название вида "Саха /Якутия/", и висящий "/" на конце иначе ломает
// границу слова.
function buildRegionMatchPattern(name: string): string {
  const trimmed = name.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
  return wholeWordPattern(trimmed)
}

function wholeWordPattern(value: string): string {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return `\\y${escaped}\\y`
}

@Injectable()
export class AdsService {
  private readonly logger = new Logger(AdsService.name)

  private readonly locationsCache = new TtlCache({
    ttlMs: AD_LOCATIONS_CACHE_TTL_MS,
    load: () => this.loadAvailableLocations()
  })

  constructor(
    private readonly prisma: PrismaService,
    private readonly fileService: FileService,
    private readonly adStateMachine: AdStateMachineService,
    private readonly categoriesService: CategoriesService,
    private readonly userService: UserService,
    private readonly notificationsService: NotificationsService,
    private readonly siteSettingsService: SiteSettingsService,
    private readonly geocodeService: GeocodeService
  ) {}

  async create(
    createAdDto: CreateAdDto,
    userId: string,
    files: Express.Multer.File[],
    status: AdStatus = AdStatus.PENDING,
    creationId?: string
  ) {
    const existing = await this.findCreatedAd(userId, creationId)
    if (existing) return existing

    if (!files?.length) throw new BadRequestException(AD_PHOTO_REQUIRED)
    await this.validateFileLimits(userId, files)

    const user = await this.userService.findById(userId)

    if (!user) {
      throw new NotFoundException('Пользователь не найден')
    }

    const prepare = this.createAdPreparer(userId, user.phones)
    const data = await prepare(createAdDto)
    return this.insertAd({ ...data, status, creationId }, files)
  }

  private findCreatedAd(userId: string, creationId?: string) {
    if (!creationId) return null
    return this.prisma.ad.findUnique({ where: { userId_creationId: { userId, creationId } } })
  }

  private async insertAd(data: Prisma.AdCreateManyInput, files: Express.Multer.File[]) {
    try {
      return await this.saveWithImages([], undefined, files, images =>
        this.prisma.ad.create({ data: { ...data, images } })
      )
    } catch (error) {
      // При гонке saveWithImages уже удалил только фотографии проигравшего запроса.
      if (data.creationId && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const winner = await this.findCreatedAd(data.userId, data.creationId)
        if (winner) return winner
      }
      throw error
    }
  }

  // Кеши живут только в рамках одного запроса, включая проверку партии.
  createAdPreparer(userId: string, known?: AccountPhone[]) {
    const resolvePhone = adPhoneResolver(this.prisma, userId, known)
    const paths = new Map<string, Promise<string[]>>()
    const points = new Map<string, Promise<GeoPoint>>()
    const categories = new Map<string, ReturnType<AdsService['loadPriceCategory']>>()
    const fields = new Map<string, ReturnType<CategoriesService['getFeatures']>>()
    function once<T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>) {
      const current = cache.get(key)
      if (current) return current
      const value = load()
      cache.set(key, value)
      return value
    }

    return async (createAdDto: CreateAdDto): Promise<Prisma.AdCreateManyInput> => {
      const phone = await resolvePhone(createAdDto.phone ?? '')

      const { categoryId, address, lat, lng } = createAdDto
      const category = await once(categories, categoryId, () => this.loadPriceCategory(categoryId))
      const unit = createAdDto.unit ?? PriceUnit.ITEM
      this.checkPriceUnit(categoryId, category, unit, true)
      const normalizedFeatures = await this.assertFeatureRanges(categoryId, createAdDto.features, undefined, () =>
        once(fields, categoryId, () => this.categoriesService.getFeatures(categoryId))
      )
      const categoryPath = await once(paths, categoryId, () => this.categoriesService.getCategoryPath(categoryId))

      const slug = `${this.buildSlugBase(createAdDto.title)}-${randomBytes(3).toString('hex')}`
      const seoPath = this.categoriesService.buildSeoPath(categoryPath, slug)

      // existingImages у нового объявления игнорируем: «оставленных» фото у него
      // быть не может, а принять с клиента готовые ссылки значило бы дать вписать
      // в объявление произвольный (в том числе чужой) файл.
      const { existingImages, images, price, features: _features, ...restDto } = createAdDto
      const storedPrice = toStoredAdPrice(price)

      const point = hasCoordinates(lat, lng)
        ? { lat, lng }
        : await once(points, address, () => this.resolvePoint(address, lat, lng))
      return {
        ...restDto,
        ...point,
        phone,
        priceFrom: Boolean(storedPrice && restDto.priceFrom),
        price: storedPrice,
        unit,
        images: [],
        userId,
        status: AdStatus.PENDING,
        categoryPath,
        seoPath,
        slug,
        features: (normalizedFeatures ?? {}) as Prisma.InputJsonValue
      }
    }
  }

  async findAll(query: FindAdsQueryDto, userId?: string) {
    const page = query.page ?? 1
    const limit = Math.min(query.limit ?? 20, 50)
    const skip = (page - 1) * limit

    // Цена "за кг" и "за тонну" — разные величины, поэтому диапазон
    // minPrice/maxPrice всегда действует в рамках одной явно выбранной
    // единицы (см. обсуждение с пользователем): без unit фильтр по цене
    // запрещаем, а не пытаемся молча угадать/сконвертировать.
    if ((query.minPrice !== undefined || query.maxPrice !== undefined) && !query.unit) {
      throw new BadRequestException('Для фильтра по цене нужно указать единицу измерения')
    }

    if (query.minPrice !== undefined && query.maxPrice !== undefined && query.minPrice > query.maxPrice) {
      throw new BadRequestException('Минимальная цена не может быть больше максимальной')
    }

    // Геопоиск (F3) — lat/lng обязательны вместе: одно без другого не
    // задаёт точку. radiusKm и сортировка DISTANCE_ASC без точки тоже
    // бессмысленны — явно 400, а не молча игнорировать параметр.
    if ((query.lat !== undefined) !== (query.lng !== undefined)) {
      throw new BadRequestException('Для геопоиска нужны обе координаты — lat и lng')
    }

    const hasOrigin = query.lat !== undefined && query.lng !== undefined

    if (query.radiusKm !== undefined && !hasOrigin) {
      throw new BadRequestException('Радиус поиска работает только вместе с координатами (lat/lng)')
    }

    if (query.sortBy === AdsSortBy.DISTANCE_ASC && !hasOrigin) {
      throw new BadRequestException('Сортировка по расстоянию работает только вместе с координатами (lat/lng)')
    }

    // Формула гаверсинуса — расстояние по большому кругу между точкой
    // поиска и координатами объявления, в километрах. LEAST/GREATEST
    // зажимают аргумент acos в [-1, 1] — без этого при расстоянии,
    // близком к нулю, погрешность плавающей точки может дать
    // подкоренное/подкосинусное значение чуть больше 1 и acos вернёт NaN
    // (типичная ловушка этой формулы, а не гипотетическая). Расширение
    // PostGIS не подключено — оно избыточно ради одной формулы расстояния,
    // обычный SQL справляется без него.
    const distanceExpr = hasOrigin
      ? Prisma.sql`(6371 * acos(LEAST(1, GREATEST(-1,
          cos(radians(${query.lat})) * cos(radians(ads.lat)) * cos(radians(ads.lng) - radians(${query.lng}))
          + sin(radians(${query.lat})) * sin(radians(ads.lat))
        ))))`
      : Prisma.sql`0`

    const featureConditions = query.features ? await this.resolveFeatureFilters(query.categoryId, query.features) : []

    const conditions: Prisma.Sql[] = [publicAdSql]

    if (query.categoryId) {
      const green = GREEN_TYPES.find(item => item.id === query.categoryId)
      const tree = Prisma.sql`ads.category_id IN (SELECT id FROM category_tree)`
      conditions.push(includeGreenAssortment(tree, green))
    }

    const { normalizedQuery, words } = query.search
      ? normalizeSearchWords(query.search)
      : { normalizedQuery: '', words: [] }

    const useRussian = words.some(useRussianForProduct)

    // regionIsoCode (несмотря на название параметра — оставили для
    // совместимости с фронтом/URL) на самом деле несёт базовое название
    // региона из справочника RuCity, а не настоящий ISO-код (мы его не
    // храним — см. buildRegionMatchPattern). Сравниваем целым словом по
    // Ad.region, а не точным совпадением колонки.
    if (query.regionIsoCode) {
      conditions.push(Prisma.sql`ads.region ~* ${buildRegionMatchPattern(query.regionIsoCode)}`)
    }

    if (query.localityFiasId) {
      const federalCityRegionName = FEDERAL_CITY_REGION_NAMES[query.localityFiasId]

      // Москва/СПб/Севастополь выбраны из справочника RuCity — у таких
      // объявлений locality_fias_id не заполняется (см. AddressInput —
      // DaData не отдаёт city_fias_id, когда city == region), поэтому
      // сравниваем по названию региона вместо ФИАС-id.
      conditions.push(
        federalCityRegionName
          ? Prisma.sql`ads.region ~* ${buildRegionMatchPattern(federalCityRegionName)}`
          : Prisma.sql`ads.locality_fias_id = ${query.localityFiasId}`
      )
    }

    if (query.vat === VatFilter.SPECIFIED) {
      conditions.push(Prisma.sql`ads.vat_included IS NOT NULL`)
    } else if (query.vat === VatFilter.INCLUDED || query.vat === VatFilter.EXCLUDED) {
      conditions.push(Prisma.sql`ads.vat_included = ${query.vat === VatFilter.INCLUDED}`)
    }

    if (query.unit && (query.minPrice !== undefined || query.maxPrice !== undefined)) {
      const priceBounds: Prisma.Sql[] = [Prisma.sql`ads.unit = ${query.unit}::"PriceUnit"`]

      if (query.minPrice !== undefined) {
        priceBounds.push(Prisma.sql`ads.price >= ${BigInt(Math.round(query.minPrice))}`)
      }

      if (query.maxPrice !== undefined) {
        priceBounds.push(Prisma.sql`ads.price <= ${BigInt(Math.round(query.maxPrice))}`)
      }

      conditions.push(Prisma.join(priceBounds, ' AND '))
    }

    // Тип продавца хранится на users, а не на ads — раз уж эти запросы уже
    // построены как raw SQL с JOIN-подобными подзапросами (см.
    // category_id/locality_fias_id выше), фильтруем той же подзапросной
    // формой, а не втягиваем сюда декларативный Prisma-where.
    if (query.sellerType) {
      conditions.push(Prisma.sql`ads.user_id IN (SELECT id FROM users WHERE type = ${query.sellerType}::"UserType")`)
    }

    // Публичная страница продавца (/sellers/:id) — просто список
    // объявлений конкретного продавца, без доп. семантики (в отличие от
    // sellerType выше — это фильтр по самозаявленному ТИПУ продавца, а не
    // по конкретному id).
    if (query.sellerId) {
      conditions.push(Prisma.sql`ads.user_id = ${query.sellerId}`)
    }

    // Блок "Похожие объявления" (страница объявления) — исключаем самого
    // себя из выдачи той же категории.
    if (query.excludeAdId) {
      conditions.push(Prisma.sql`ads.id != ${query.excludeAdId}`)
    }

    if (query.radiusKm !== undefined) {
      conditions.push(Prisma.sql`${distanceExpr} <= ${query.radiusKm}`)
    }

    conditions.push(...featureConditions)

    // DATE_DESC (сортировка по умолчанию) — ads.sort_at, то есть
    // COALESCE(bumped_at, created_at) (колонку поддерживает триггер в базе,
    // под неё есть индекс — см. Ad.sortAt в schema.prisma):
    // платно поднятое объявление (см. AdBumpsService) всплывает в топ ленты
    // ровно как только что созданное и естественно "тонет" по мере
    // появления более новых/свежеподнятых объявлений. Явная сортировка по
    // цене/дате намеренно не учитывает bumped_at — поднятие влияет только
    // на дефолтную ленту, а не переупорядочивает то, что юзер явно
    // отсортировал сам.
    // Сортировка по релевантности — только когда реально ищем (words.length)
    // И пользователь сам не выбрал конкретную сортировку (sortBy не
    // передан — фронт вообще не шлёт sortBy=date_desc явно, см.
    // CatalogSort.tsx: выбор дефолтной опции "Сначала новые" тоже сбрасывает
    // sortBy в undefined). Если sortBy пришёл явно (цена/расстояние/дата) —
    // это осознанный выбор пользователя поверх поиска, релевантность его не
    // перебивает. similarity() регистрозависим — lower() с обеих сторон,
    // как и в search.service.ts. COALESCE(description, '') — similarity()
    // с NULL вернула бы NULL и сломала бы DESC-сортировку (NULLS FIRST по
    // умолчанию для DESC в Postgres — такие строки улетели бы в начало
    // выдачи, а не в конец).
    const useRelevanceSort = words.length > 0 && query.sortBy === undefined
    const titleWordMatches = words
      .filter(word => /^[\p{L}\p{N}]/u.test(word) && /[\p{L}\p{N}]$/u.test(word))
      .map(word => Prisma.sql`(lower(ads.title) ~ ${wholeWordPattern(word)})::int`)
    const phrasePattern = escapeSearchPattern(normalizedQuery)
    const searchScoreExpr = useRelevanceSort
      ? Prisma.sql`(
            similarity(lower(ads.title), ${normalizedQuery}) * 2.0
            + CASE
                WHEN lower(ads.title) LIKE ${phrasePattern + '%'} THEN 1.5
                WHEN lower(ads.title) LIKE ${'%' + phrasePattern + '%'} THEN 1.0
                ELSE 0
              END
            + similarity(lower(COALESCE(ads.description, '')), ${normalizedQuery}) * 0.5
          )`
      : Prisma.sql`0`

    const titlePriority = titleWordMatches.length
      ? Prisma.sql`(${Prisma.join(titleWordMatches, ' + ')}) DESC,`
      : Prisma.empty

    const sortMap: Record<AdsSortBy, Prisma.Sql> = {
      [AdsSortBy.DATE_DESC]: useRelevanceSort
        ? Prisma.sql`${titlePriority} ${searchScoreExpr} DESC, ads.sort_at DESC, ads.id DESC`
        : Prisma.sql`ads.sort_at DESC, ads.id DESC`,
      [AdsSortBy.DATE_ASC]: Prisma.sql`ads.created_at ASC`,
      [AdsSortBy.PRICE_ASC]: Prisma.sql`ads.price ASC NULLS LAST`,
      [AdsSortBy.PRICE_DESC]: Prisma.sql`ads.price DESC NULLS LAST`,
      // hasOrigin гарантирован проверкой выше (иначе уже 400) — ветка без
      // origin тут недостижима, но Record<AdsSortBy, ...> требует значение
      // на каждый ключ enum'а, поэтому безопасный фолбэк на дефолтную
      // сортировку, а не Prisma.sql`0 ASC` (тот сделал бы порядок
      // непредсказуемым, если сюда всё-таки когда-нибудь дойдёт).
      [AdsSortBy.DISTANCE_ASC]: hasOrigin ? Prisma.sql`${distanceExpr} ASC` : Prisma.sql`ads.sort_at DESC, ads.id DESC`
    }
    const orderBy = sortMap[query.sortBy ?? AdsSortBy.DATE_DESC]

    // Рекурсивное CTE нужно только когда фильтруем по категории (вместе с
    // её подкатегориями) — иначе просто опускаем его.
    const categoryTreeCte = query.categoryId
      ? Prisma.sql`WITH RECURSIVE category_tree AS (
          SELECT id FROM categories WHERE id = ${query.categoryId}
          UNION ALL
          SELECT c.id FROM categories c INNER JOIN category_tree ct ON c.parent_id = ct.id
        )`
      : Prisma.sql``

    const buildWhere = (indexed: boolean) =>
      Prisma.join([...conditions, ...buildSearchConditions(words, indexed)], ' AND ')

    let whereClause = buildWhere(useRussian)

    // Для страниц со смещением считаем total отдельным запросом, а не через COUNT(*) OVER() в одном
    // запросе с LIMIT/OFFSET: если запрошена страница за пределами
    // доступных данных, оконная функция просто не вернёт ни одной строки,
    // и total пришлось бы считать нулём даже когда объявления есть.
    const countMatches = async (where: Prisma.Sql) => {
      const rows = await this.prisma.$queryRaw<{ count: bigint }[]>(Prisma.sql`
        ${categoryTreeCte}
        SELECT COUNT(*) AS count FROM ads WHERE ${where}
      `)
      return Number(rows[0]?.count ?? 0)
    }

    const fetchPage = (where: Prisma.Sql, includeTotal: boolean) =>
      this.prisma.$queryRaw<{ id: string; distance_km: number | null; total?: bigint }[]>(Prisma.sql`
        ${categoryTreeCte}
        SELECT ads.id, ${hasOrigin ? distanceExpr : Prisma.sql`NULL`} AS distance_km
          ${includeTotal ? Prisma.sql`, COUNT(*) OVER() AS total` : Prisma.empty}
        FROM ads WHERE ${where}
        ORDER BY ${orderBy}
        LIMIT ${limit} OFFSET ${skip}
      `)

    const combinedPage = words.length > 0 && !useRussian && skip === 0
    let idRows = combinedPage ? await fetchPage(whereClause, true) : undefined
    let total = idRows ? Number(idRows[0]?.total ?? 0) : await countMatches(whereClause)
    if (!total && useRussian) {
      whereClause = buildWhere(false)
      // На первой странице пустой результат однозначно означает ноль.
      // Для поздних страниц нужен отдельный подсчёт даже при пустой выдаче.
      if (skip === 0) {
        idRows = await fetchPage(whereClause, true)
        total = Number(idRows[0]?.total ?? 0)
      } else {
        total = await countMatches(whereClause)
      }
    }

    if (!total || skip >= total) {
      return { items: [], total, page, limit }
    }

    idRows ??= await fetchPage(whereClause, false)
    const ids = idRows.map(row => row.id)

    // Расстояние считается в том же запросе, что и ORDER BY/LIMIT — здесь
    // просто переносим уже посчитанное значение на итоговый объект
    // объявления (см. items ниже), а не считаем его повторно.
    const distanceById = new Map(
      idRows.map(row => [row.id, row.distance_km === null ? null : Math.round(row.distance_km * 10) / 10])
    )

    const ads = await this.prisma.ad.findMany({
      where: { id: { in: ids } },
      // Телефон продавца в публичную выдачу не попадает (как и в findOne):
      // номер отдаётся только через getPhone — после входа, с лимитом и
      // записью в журнал показов. Без этого номера всех продавцов
      // выкачивались бы простым листанием каталога без входа.
      omit: { phone: true },
      include: {
        user: {
          select: {
            id: true,
            displayName: true,
            // Премиум сам поднимает объявление и выделяет цену (см.
            // PromoteAd/AdCard на фронте — оба эффекта считаются на клиенте
            // как ad.priceHighlightUntil в будущем ИЛИ владелец с активным
            // премиумом), для каталога это поле не было нужно раньше —
            // фронт нигде его тут не показывал.
            premiumUntil: true
          }
        },
        category: true,
        favorites: userId
          ? {
              where: { userId },
              select: { id: true }
            }
          : false
      }
      // Без orderBy — порядок строк из findMany({ where: { id: { in } } })
      // не гарантирован и не обязан совпадать с ORDER BY выше (сортировка
      // по релевантности поиска и по расстоянию считается прямо в SQL).
      // Правильный порядок уже
      // есть в ids — просто раскладываем найденные записи по нему ниже.
    })

    const adsById = new Map(ads.map(ad => [ad.id, ad]))
    const orderedAds = ids.map(id => adsById.get(id)).filter((ad): ad is (typeof ads)[number] => ad !== undefined)

    const items = orderedAds.map(ad => ({
      ...ad,
      isFavorite: userId ? ad.favorites?.length > 0 : false,
      isExpired: false,
      // Есть только когда в запросе была точка поиска (lat/lng) — км до
      // объявления по прямой (см. distanceExpr выше). null, если геопоиск
      // не использовался, чтобы фронт мог отличить "не считали" от "0 км".
      distanceKm: distanceById.get(ad.id) ?? null
    }))

    return { items, total, page, limit }
  }

  // Список локаций для фильтра каталога — гибрид двух источников:
  //  - регионы (респ./край/обл./АО и т.д.) И города — из статичного
  //    справочника RuCity (датасет hflabs/city, тот же источник, что и
  //    DaData), доступны для поиска ВСЕГДА, даже если по ним ещё нет ни
  //    одного объявления (иначе ввод "Красн..."/"Крас..." ничего бы не
  //    подсказывал, пока кто-то не разместит объявление именно там —
  //    ровно это и было нужно: "и города, и республики, и края, и всё
  //    всё всё", а не только то, что уже опубликовано);
  //  - сёла/деревни — по-прежнему из реальных объявлений, отдельной
  //    статичной геобазы для них нет (в датасете их нет, а хардкодить
  //    самим — и политически спорно на некоторых границах, и бесполезно
  //    показывало бы места без единого объявления).
  //
  // Отдаём уровни вперемешку одним списком — так фронт может искать
  // единым полем и по региону целиком ("Кабардино-Балкарская Респ." →
  // все объявления по всему региону), и по конкретному городу/селу
  // ("Нальчик" → только по нему, через ФИАС-id, а не сравнение строк).
  // Список локаций для фильтра запрашивается при каждом заходе в каталог, а
  // меняется медленно: справочник городов постоянный, а сёла из новых
  // объявлений не обязаны появляться в фильтре в ту же секунду. Держим его в
  // памяти 5 минут.
  getAvailableLocations() {
    return this.locationsCache.get()
  }

  private async loadAvailableLocations() {
    const baseWhere = publicAdWhere()

    const [cities, regionRows, localityRows] = await Promise.all([
      // Справочник городов (RuCity, датасет hflabs/city) — не зависит от
      // того, есть ли по городу хоть одно объявление, доступен для
      // поиска всегда (см. ru-cities.ts).
      this.prisma.ruCity.findMany({ orderBy: { city: 'asc' } }),
      // Уникальные регионы того же справочника — те же самые ~85
      // субъектов РФ, что и у городов выше, поэтому регион точно так же
      // доступен для поиска всегда, а не только там, где уже есть
      // объявление.
      this.prisma.ruCity.findMany({
        distinct: ['region'],
        select: { region: true, regionType: true, isFederalCity: true },
        orderBy: { region: 'asc' }
      }),
      this.prisma.ad.findMany({
        where: { ...baseWhere, localityFiasId: { not: null } },
        select: { region: true, regionIsoCode: true, locality: true, localityFiasId: true },
        distinct: ['localityFiasId'],
        orderBy: { locality: 'asc' }
      })
    ])

    const citiesFromReference = cities.map(city => ({
      type: 'locality' as const,
      label: formatCityLabel(city),
      regionIsoCode: undefined,
      localityFiasId: city.fiasId
    }))

    // Москва/СПб/Севастополь в RuCity одновременно "город" и "регион"
    // (region === city, см. ru-cities.ts) — как отдельный пункт "регион"
    // их не показываем, они уже есть выше в citiesFromReference, и это и
    // есть выбор "весь регион" для них (весь федеральный город).
    const regions = regionRows
      .filter(region => !region.isFederalCity)
      .map(region => ({
        type: 'region' as const,
        label: formatRegionLabel(region.regionType, region.region),
        regionIsoCode: region.region
      }))

    const cityFiasIds = new Set(cities.map(city => city.fiasId))

    // Сёла/деревни и прочие населённые пункты — их нет в справочнике
    // городов (RuCity содержит только города), поэтому как и раньше берём
    // их из реальных объявлений. Города, которые объявление указало точно
    // так же, как уже есть в справочнике, пропускаем — не дублировать.
    const localities = localityRows
      .filter((row): row is { region: string; regionIsoCode: string; locality: string; localityFiasId: string } =>
        Boolean(row.region && row.regionIsoCode && row.locality && row.localityFiasId)
      )
      .filter(row => !cityFiasIds.has(row.localityFiasId))
      .map(row => ({
        type: 'locality' as const,
        label: `${row.locality}, ${row.region}`,
        regionIsoCode: row.regionIsoCode,
        localityFiasId: row.localityFiasId
      }))

    return [...regions, ...citiesFromReference, ...localities]
  }

  // Строит SQL-условия для фильтра по динамическим характеристикам
  // категории (Ad.features, JSONB). Ключи в rawFeatures сверяются с
  // реальными CategoryFeature этой категории — неизвестные, нефильтруемые
  // или устаревшие (например, категория поменялась, а в адресной строке
  // остался старый параметр) тихо игнорируются, а не роняют весь запрос.
  private async resolveFeatureFilters(categoryId: string | undefined, rawFeatures: string): Promise<Prisma.Sql[]> {
    if (!categoryId) {
      throw new BadRequestException('Фильтрация по характеристикам доступна только внутри конкретной категории')
    }

    let parsed: unknown

    try {
      parsed = JSON.parse(rawFeatures)
    } catch {
      throw new BadRequestException('Некорректный формат параметра features')
    }

    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new BadRequestException('Некорректный формат параметра features')
    }

    const requested = parsed as Record<string, unknown>

    const definitions = await this.categoriesService.getFeatures(categoryId)

    // Сохраняем обработку старых ссылок с фильтрами, скрытыми из новой формы.
    const byName = new Map(definitions.map(definition => [definition.name, definition]))

    const conditions: Prisma.Sql[] = []

    for (const [key, value] of Object.entries(normalizeFeatureKeys(requested, definitions))) {
      const definition = byName.get(key)

      if (!definition) continue

      switch (definition.type) {
        case FeatureType.NUMBER: {
          if (typeof value !== 'object' || value === null || Array.isArray(value)) break

          const condition = numericFeatureFilter(key, definition.units, value)
          if (condition) conditions.push(condition)
          break
        }

        case FeatureType.BOOLEAN: {
          if (typeof value !== 'boolean') break
          conditions.push(Prisma.sql`ads.features->>${key} = ${String(value)}`)
          break
        }

        case FeatureType.SELECT: {
          if (!Array.isArray(value) || !value.length) break

          const allowedOptions = Array.isArray(definition.options) ? (definition.options as string[]) : []
          const values = filterOptions(key, value, allowedOptions)

          if (!values.length) break

          conditions.push(Prisma.sql`ads.features->>${key} IN (${Prisma.join(values)})`)
          break
        }

        case FeatureType.MULTI_SELECT: {
          if (!Array.isArray(value) || !value.length) break

          const allowedOptions = Array.isArray(definition.options) ? (definition.options as string[]) : []
          const values = filterOptions(key, value, allowedOptions)

          if (!values.length) break

          conditions.push(Prisma.sql`ads.features->${key}::text ?| ARRAY[${Prisma.join(values)}]::text[]`)
          break
        }

        case FeatureType.TEXT:
        default:
          // Свободный текст сознательно не фильтруем в v1 — после аудита
          // categories.ts большинство текстовых полей уже filterable:
          // false, а для оставшихся точное совпадение малополезно
          // (нужен был бы полнотекстовый поиск, это отдельная задача).
          break
      }
    }

    return conditions
  }

  async findMyAds(userId: string, query: FindMyAdsQueryDto) {
    const page = query.page ?? 1
    const limit = Math.min(query.limit ?? 20, 50)
    const skip = (page - 1) * limit

    const ads = await this.prisma.ad.findMany({
      where: {
        userId,
        ...(query.status?.length ? { status: { in: query.status } } : {})
      },
      orderBy: { createdAt: 'desc' },
      include: { category: true },
      skip,
      take: limit
    })

    const now = new Date()

    return ads.map(ad => ({
      ...ad,
      isExpired: ad.expiresAt ? ad.expiresAt <= now : false,
      publicationTerm: ownerAdTerm(ad, now)
    }))
  }

  // Число объявлений пользователя по каждому статусу — для вкладок «Моих
  // объявлений» со счётчиками. Отдельным лёгким запросом, а не подсчётом на
  // клиенте: список отдаётся постранично, и у продавца с сотнями объявлений
  // (фиды дилеров) клиент не видит их все сразу. Статусы без объявлений —
  // нулём, чтобы клиенту не гадать, отсутствие ключа это ноль или ошибка.
  async getMyAdsStatusCounts(userId: string): Promise<Record<AdStatus, number>> {
    const groups = await this.prisma.ad.groupBy({
      by: ['status'],
      where: { userId },
      _count: { _all: true }
    })

    const counts = Object.fromEntries(Object.values(AdStatus).map(status => [status, 0])) as Record<AdStatus, number>

    for (const group of groups) {
      counts[group.status] = group._count._all
    }

    return counts
  }

  // Объявления конкретного пользователя для карточки в админке
  // (/admin/users/:id, см. AdsController.findByUserForAdmin) — тот же
  // принцип, что и в findMyAds выше (все статусы сразу, включая
  // черновики/отклонённые, не только PUBLISHED), но по ЛЮБОМУ userId, а не
  // только текущему авторизованному пользователю — доступ ограничен на
  // уровне контроллера (@Roles(UserRole.ADMIN)), не здесь. С total —
  // в отличие от findMyAds, фронту тут нужно знать общее число объявлений
  // для пагинации "Показать ещё" на карточке пользователя.
  async findByUserForAdmin(userId: string, query: FindUserAdsAdminQueryDto) {
    const page = query.page ?? 1
    const limit = Math.min(query.limit ?? 20, 50)
    const skip = (page - 1) * limit

    const where = {
      userId,
      ...(query.status ? { status: query.status } : {})
    }

    const [items, total] = await Promise.all([
      this.prisma.ad.findMany({
        where,
        select: {
          id: true,
          title: true,
          slug: true,
          status: true,
          price: true,
          priceFrom: true,
          vatIncluded: true,
          unit: true,
          images: true,
          createdAt: true,
          publishedAt: true,
          expiresAt: true,
          rejectionReason: true,
          // Нужны для ручной смены категории объявления с этой же карточки —
          // см. AdminSetAdCategoryDialog/AdsService.setCategoryByAdmin.
          categoryId: true,
          features: true
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit
      }),
      this.prisma.ad.count({ where })
    ])

    // Ad.price — BigInt в базе, но в JSON-ответ уходит уже как обычное
    // число: глобальный BigInt.prototype.toJSON (см. main.ts) сериализует
    // его сам, отдельно конвертировать не нужно — так же, как и в
    // findMyAds выше.
    return { items, total, page, limit }
  }

  // userId опционален — эндпоинт публичный (доступен без авторизации), но
  // если сессия есть, нужно посчитать isFavorite именно для этого юзера.
  // Раньше userId сюда вообще не передавался, и это поле не отдавалось в
  // ответе — карточка объявления никогда не показывала, что оно уже в
  // избранном, даже у залогиненного и реально добавившего его пользователя.
  async findOne(id: string, userId?: string, viewerKey?: string, trackView = false) {
    const now = new Date()

    const ad = await this.prisma.ad.findUnique({
      where: { id },
      include: {
        category: true,
        user: { select: this.buildSellerSelect(id, now) },
        // Тот же приём, что и в findAll: тянем связь с избранным только
        // если известен userId, иначе просто не запрашиваем её.
        favorites: userId
          ? {
              where: { userId },
              select: { id: true }
            }
          : false
      }
    })

    if (!ad) {
      throw new NotFoundException('Объявление не найдено')
    }

    const isExpired = ad.expiresAt !== null && ad.expiresAt <= now

    if (ad.status !== AdStatus.PUBLISHED || isExpired) {
      throw new NotFoundException('Объявление не найдено')
    }

    // Не блокируем ответ записью статистики — посетитель должен увидеть
    // объявление в любом случае, даже если запись просмотра не удастся (см.
    // recordView). Владельца, смотрящего своё же объявление, не считаем.
    // trackView=false — SSR-вызов (см. AdsController.findOne), у него нет ни
    // реальной сессии, ни реального IP/UA посетителя, поэтому запись оттуда
    // была бы либо мимо владельца, либо схлопывала бы всех посетителей в
    // один viewerKey. Пишем статистику только по настоящему клиентскому
    // запросу.
    if (trackView && viewerKey && ad.userId !== userId) {
      void this.recordView(id, viewerKey)
    }

    // phone исключаем из публичного ответа намеренно (см. B2 в
    // ROADMAP.md) — раньше он ехал сюда вместе со всем объявлением, и
    // достаточно было перебрать id, чтобы выкачать номера всех продавцов
    // на сайте. Теперь номер отдаётся только через отдельный
    // AdsService.getPhone (см. AdsController.getPhone) — за авторизацией
    // и рейт-лимитом.
    const { user, favorites, phone: _phone, ...rest } = ad

    return {
      ...rest,
      hasPhone: Boolean(_phone),
      user: user ? await this.toPublicSeller(user) : null,
      isFavorite: userId ? (favorites?.length ?? 0) > 0 : false
    }
  }

  // Какие поля продавца нужны карточке объявления (AdDetail на фронте) —
  // общий select для публичного findOne и владельческого findOneForOwner:
  // страница просмотра владельца переиспользует тот же AdDetail, что и
  // публичная, поэтому состав user в ответах должен совпадать.
  private buildSellerSelect(adId: string, now: Date) {
    return {
      id: true,
      displayName: true,
      picture: true,
      createdAt: true,
      type: true,
      // Готовое к показу название из DaData ("ИП Иванов И.И." / "ООО РОМАШКА")
      // — заполнено только если продавец подтвердил ИП/компанию через ИНН
      // (см. UserService.verifyBusiness). Фронт показывает его вместо
      // самозаявленного типа только когда businessVerifiedAt действительно
      // есть (см. AdDetail) — тут это отдельно не проверяем, просто отдаём
      // как есть.
      businessName: true,
      businessVerifiedAt: true,
      // Для бейджа "Премиум" рядом с именем продавца (см. AdDetail) — фронт
      // сам решает, активен ли он прямо сейчас (premiumUntil > now), тут
      // просто отдаём сырое значение, без is-premium-active.util (та
      // утилита серверная, фронту нужна своя копия проверки — см.
      // isPremiumActive в client/src/shared/utils/user.util.ts).
      premiumUntil: true,
      // Рейтинг продавца — готовые денормализованные поля (см. User.ratingAverage);
      // наружу они уходят только через toPublicSeller и только при
      // включённых рейтингах.
      ratingAverage: true,
      ratingCount: true,
      // Считаем ДРУГИЕ активные объявления продавца прямо в этом же запросе
      // (filtered relation count), без отдельного round-trip к базе. Фильтр
      // совпадает с условием "объявление видно публично": опубликовано и не
      // просрочено, плюс исключаем само текущее объявление — фронту нужно
      // число "ещё объявлений", а не "всего объявлений включая это".
      _count: {
        select: {
          ads: {
            where: {
              ...publicAdWhere(now),
              id: { not: adId }
            }
          }
        }
      }
    } satisfies Prisma.UserSelect
  }

  // Prisma отдаёт счётчик вложенным `_count.ads` — фронту нужен плоский
  // `adsCount` (см. IAdUser). Сырые поля рейтинга заменяются готовым
  // `rating` (с порогом показа) либо пропадают, пока рейтинги выключены.
  private async toPublicSeller<T extends StoredSellerRating & { _count: { ads: number } }>(user: T) {
    const { _count, ratingAverage, ratingCount, ...userRest } = user
    const { sellerRatings } = await this.siteSettingsService.getFlags()

    return {
      ...userRest,
      adsCount: _count.ads,
      ...publicRatingFields({ ratingAverage, ratingCount }, sellerRatings)
    }
  }

  // B2 в ROADMAP.md: единственное место, откуда публично можно получить
  // телефон продавца — специально за AuthGuard (AdsController.getPhone) и
  // рейт-лимитом по аккаунту (AdPhoneThrottlerGuard), в отличие от
  // findOne, где номер больше не отдаётся вовсе.
  async getPhone(id: string, userId: string, viewerKey: string): Promise<{ phone: string }> {
    const now = new Date()

    const ad = await this.prisma.ad.findUnique({
      where: { id },
      select: { phone: true, status: true, expiresAt: true, userId: true }
    })

    if (!ad) {
      throw new NotFoundException('Объявление не найдено')
    }

    const isExpired = ad.expiresAt !== null && ad.expiresAt <= now

    // Тот же критерий видимости, что и в findOne. Владелец видит номер
    // своего объявления всегда (это его собственный номер) — остальным
    // номер доступен только у опубликованного, не просроченного
    // объявления.
    if (ad.userId !== userId && (ad.status !== AdStatus.PUBLISHED || isExpired)) {
      throw new NotFoundException('Объявление не найдено')
    }

    if (!ad.phone) {
      throw new NotFoundException('У объявления не указан номер телефона')
    }

    // Не блокируем ответ логированием — посетитель должен получить номер в
    // любом случае, даже если запись лога не удастся. viewerKey тут всегда
    // "user:{id}" (эндпоинт целиком за AuthGuard, анонимов не бывает) — тот
    // же приём, что и в recordView, но не для статистики, а для
    // расследования злоупотреблений: по логам видно, кто и когда раскрывал
    // номер какого объявления, сам номер в лог не пишем.
    this.logger.log(`Раскрыт телефон объявления ${id} (viewerKey=${viewerKey})`)

    // Свой номер «раскрывать» нечем — в журнал контактов попадают только
    // чужие.
    if (ad.userId !== userId) {
      await this.recordPhoneReveal(id, userId, ad.userId)
    }

    return { phone: ad.phone }
  }

  // Запись в AdPhoneReveal: контакт с продавцом, на котором строится право
  // оставить отзыв (см. модель). Как и лог выше, не блокирует ответ — сбой
  // записи не должен лишить покупателя номера. createMany + skipDuplicates,
  // как в recordView: повторный показ того же номера — штатный случай, и
  // пусть дубликат тихо не вставляется, а не ловится ошибкой.
  private async recordPhoneReveal(adId: string, viewerId: string, sellerId: string) {
    try {
      await this.prisma.adPhoneReveal.createMany({
        data: [{ userId: viewerId, sellerId, adId }],
        skipDuplicates: true
      })
    } catch (error) {
      this.logger.error(`Не удалось записать показ телефона объявления ${adId}: ${(error as Error).message}`)
    }
  }

  private async recordView(adId: string, viewerKey: string) {
    try {
      const viewDate = new Date()
      viewDate.setHours(0, 0, 0, 0)

      // createMany + skipDuplicates вместо create: повторный просмотр того
      // же посетителя в тот же день — ожидаемая, частая ситуация (не
      // ошибка, см. уникальный индекс (adId, viewerKey, viewDate) в схеме
      // AdView), а не только на бэкенде. Раньше это ловилось через try/catch
      // на код Prisma P2002 — работало корректно (пользователь не видел
      // ошибку), но сам Prisma Client логирует КАЖДУЮ ошибку движка в
      // консоль на уровне 'error' (см. PrismaService: log: ['warn',
      // 'error']) ДО того, как её долетит до нашего catch — то есть каждый
      // повторный просмотр печатал в терминал "prisma:error ... Unique
      // constraint failed", хотя по факту всё работало правильно. С
      // skipDuplicates (ON CONFLICT DO NOTHING на Postgres) дубликат просто
      // молча не вставляется — исключения вообще не возникает, значит и
      // печатать Prisma тут нечего.
      await this.prisma.adView.createMany({ data: [{ adId, viewerKey, viewDate }], skipDuplicates: true })
    } catch (error) {
      // Сюда теперь долетают только по-настоящему неожиданные сбои (БД
      // недоступна и т.п.) — они не должны ронять показ объявления
      // посетителю, оно уже отдано, статистика подождёт до следующего
      // просмотра.
      this.logger.error(`Не удалось записать просмотр объявления ${adId}`, error)
    }
  }

  // Максимум недель назад, которые можно пролистать (0 — текущая неделя) —
  // 12 недель всего вместе с текущей. Не про экономию базы (AdViewDaily и
  // так копеечная, живёт по каскаду с самим объявлением) — просто
  // объявления обычно не живут дольше пары месяцев, листать статистику на
  // полгода назад не нужно (см. обсуждение).
  private readonly MAX_WEEK_OFFSET = 11

  // Статистика просмотров — приватная (см. обсуждение и schema.prisma):
  // владелец видит через getViewStatsForOwner, админ — через
  // getViewStatsForAdmin, оба зовут один и тот же приватный getViewStats
  // после своей собственной проверки доступа.
  async getViewStatsForOwner(adId: string, userId: string, weekOffset: number) {
    const ad = await this.getUserAdOrThrow(adId, userId)

    return this.getViewStats(adId, weekOffset, ad.publishedAt)
  }

  async getViewStatsForAdmin(adId: string, weekOffset: number) {
    const ad = await this.prisma.ad.findUnique({ where: { id: adId }, select: { id: true, publishedAt: true } })

    if (!ad) {
      throw new NotFoundException('Объявление не найдено')
    }

    return this.getViewStats(adId, weekOffset, ad.publishedAt)
  }

  // Компактные счётчики для владельца — общее число просмотров за всё
  // время, просмотры за сегодня и число добавлений в избранное. Отдельно
  // от getViewStatsForOwner (та отдаёт недельный график) — это лёгкий
  // запрос для панели над фото на странице объявления (см. обсуждение с
  // пользователем), без разбивки по дням.
  async getCountersForOwner(adId: string, userId: string) {
    await this.getUserAdOrThrow(adId, userId)

    return this.getCounters(adId)
  }

  private async getCounters(adId: string) {
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    const [favoritesCount, viewsAggregate, todayRolledUp, todayRaw] = await Promise.all([
      this.prisma.favorite.count({ where: { adId } }),
      this.prisma.adViewDaily.aggregate({ where: { adId }, _sum: { views: true } }),
      // Сегодняшний день обычно ещё не свёрнут (AdViewsRollupWorker крутится
      // ночью, см. getViewStats выше) — rolledUp тут почти всегда null, но
      // на случай если воркер уже отработал (например, время на сервере
      // "перевалило" за полночь между двумя вызовами), не складываем его с
      // сырыми записями, а берём максимум — иначе задвоили бы просмотры за
      // сегодня, ровно та же защита от двойного счёта, что и в getViewStats.
      this.prisma.adViewDaily.findUnique({
        where: { adId_date: { adId, date: today } },
        select: { views: true }
      }),
      this.prisma.adView.count({ where: { adId, viewDate: today } })
    ])

    const viewsToday = Math.max(todayRolledUp?.views ?? 0, todayRaw)
    const viewsTotal = (viewsAggregate._sum.views ?? 0) + (todayRolledUp ? 0 : todayRaw)

    return { viewsTotal, viewsToday, favoritesCount }
  }

  // Неделя — понедельник-воскресенье (тот же принцип, что у большинства
  // маркетплейсов). weekOffset считаем от текущей недели: 0 — она и есть,
  // 1 — прошлая, и так далее, зажимаем в [0, maxWeekOffset], где
  // maxWeekOffset — не просто константа MAX_WEEK_OFFSET, а она же
  // дополнительно урезанная возрастом самого объявления (см.
  // computeMaxWeekOffset) — иначе можно было пролистать в недели, которые
  // существовали ДО публикации объявления (там заведомо пусто, но кнопка
  // "назад" оставалась активной — баг, замеченный пользователем).
  private async getViewStats(adId: string, weekOffset: number, publishedAt: Date | null) {
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    // getDay(): 0 — воскресенье, 1 — понедельник... приводим к "0 — понедельник".
    const daysSinceMonday = (today.getDay() + 6) % 7
    const currentWeekStart = new Date(today)
    currentWeekStart.setDate(currentWeekStart.getDate() - daysSinceMonday)

    const maxWeekOffset = this.computeMaxWeekOffset(currentWeekStart, publishedAt)
    const clampedOffset = Math.min(Math.max(weekOffset, 0), maxWeekOffset)

    const weekStart = new Date(currentWeekStart)
    weekStart.setDate(weekStart.getDate() - clampedOffset * 7)

    const weekDates = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(weekStart)
      date.setDate(date.getDate() + index)
      return date
    })

    const [rolledUp, rawViews] = await Promise.all([
      this.prisma.adViewDaily.findMany({
        where: { adId, date: { gte: weekStart, lte: weekDates[6] } },
        select: { date: true, views: true }
      }),
      // Не полагаемся на то, что AdViewsRollupWorker гарантированно
      // отработал этой ночью (кроном в 2:00) — если сервер в этот момент
      // был выключен/перезапускался (обычное дело на деве), сворачивание
      // просто не произошло, и пропущенный день навсегда выпадал бы из
      // ответа, хотя сами просмотры никуда не делись и всё ещё лежат в
      // AdView (баг, замеченный пользователем). Поэтому досчитываем сырые
      // записи не только за сегодня, а за ВСЮ запрошенную неделю — для уже
      // свёрнутых дней тут будет 0 (их raw-строки удаляются транзакционно
      // вместе со сверткой, см. AdViewsRollupWorker), так что суммирование
      // с rolledUp ниже не даёт двойного счёта. Благодаря уникальному
      // индексу (adId, viewerKey, viewDate) на AdView обычный count уже
      // равен числу уникальных посетителей за день, без distinct.
      this.prisma.adView.groupBy({
        by: ['viewDate'],
        where: { adId, viewDate: { gte: weekStart, lte: weekDates[6] } },
        _count: { _all: true }
      })
    ])

    const rolledUpByDate = new Map(rolledUp.map(row => [row.date.toISOString().slice(0, 10), row.views]))
    const rawByDate = new Map(rawViews.map(row => [row.viewDate.toISOString().slice(0, 10), row._count._all]))

    // Будущие дни текущей недели (ещё не наступили) — 0 в обеих картах,
    // ничего специально обрабатывать не нужно.
    const days = weekDates.map(date => {
      const iso = date.toISOString().slice(0, 10)
      const views = (rolledUpByDate.get(iso) ?? 0) + (rawByDate.get(iso) ?? 0)

      return { date: iso, views }
    })

    return {
      weekStart: weekDates[0].toISOString().slice(0, 10),
      weekEnd: weekDates[6].toISOString().slice(0, 10),
      weekOffset: clampedOffset,
      maxWeekOffset,
      total: days.reduce((sum, day) => sum + day.views, 0),
      days
    }
  }

  // Сколько недель назад реально можно пролистать для конкретного
  // объявления — минимум из глобального потолка (MAX_WEEK_OFFSET, см. выше)
  // и возраста самого объявления. publishedAt может быть null (объявление
  // ещё ни разу не публиковалось — например, всё ещё черновик, владелец
  // мог дёрнуть эндпоинт статистики и для такого) — тогда прошлых недель
  // просто нет, 0. currentWeekStart уже приведён к полуночи понедельника
  // текущей недели вызывающим кодом.
  private computeMaxWeekOffset(currentWeekStart: Date, publishedAt: Date | null): number {
    if (!publishedAt) return 0

    const publishedDate = new Date(publishedAt)
    publishedDate.setHours(0, 0, 0, 0)

    const publishedDaysSinceMonday = (publishedDate.getDay() + 6) % 7
    const publishedWeekStart = new Date(publishedDate)
    publishedWeekStart.setDate(publishedWeekStart.getDate() - publishedDaysSinceMonday)

    const weeksSincePublished = Math.round(
      (currentWeekStart.getTime() - publishedWeekStart.getTime()) / (7 * 24 * 60 * 60 * 1000)
    )

    return Math.min(this.MAX_WEEK_OFFSET, Math.max(weeksSincePublished, 0))
  }

  // Объявление владельца в любом статусе (черновик, архив, отклонённое и
  // т.д.) — в отличие от публичного findOne. Отдаёт ещё и user (продавца) и
  // номер телефона: этот ответ кормит и форму редактирования, и страницу
  // просмотра владельца, которая рендерится тем же AdDetail, что и публичная.
  async findOneForOwner(id: string, userId: string) {
    const ad = await this.prisma.ad.findFirst({
      where: {
        id,
        userId
      },
      include: {
        category: true,
        user: { select: this.buildSellerSelect(id, new Date()) }
      }
    })

    if (!ad) {
      throw new NotFoundException('Объявление не найдено')
    }

    const { user, ...rest } = ad

    return {
      ...rest,
      galleryVersion: this.galleryVersion(ad.images),
      isExpired: !!ad.expiresAt && ad.expiresAt <= new Date(),
      user: user ? await this.toPublicSeller(user) : null
    }
  }

  private async getUserAdOrThrow(id: string, userId: string) {
    const ad = await this.prisma.ad.findFirst({
      where: { id, userId }
    })

    if (!ad) {
      throw new NotFoundException('Объявление не найдено')
    }

    return ad
  }

  // Объявление владельца для действий, которые его меняют (правка, снятие,
  // удаление, публикация). Приостановленное по жалобам объявление трогать
  // нельзя: оно остаётся как есть до решения модератора, иначе продавец мог
  // бы убрать или переписать то, на что жалуются.
  private async getMutableUserAdOrThrow(id: string, userId: string) {
    const ad = await this.getUserAdOrThrow(id, userId)

    if (ad.status === AdStatus.SUSPENDED) {
      throw new ForbiddenException('Объявление приостановлено до проверки жалоб, изменить его сейчас нельзя')
    }

    return ad
  }

  private async assertFeatureRanges(
    categoryId: string,
    values: unknown,
    previous?: unknown,
    load = () => this.categoriesService.getFeatures(categoryId)
  ) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) return undefined
    if (!Object.keys(values).length) return {}
    const definitions = await load()
    const normalized = normalizeFeatureKeys(values as Record<string, unknown>, definitions)
    const errors = featureRangeErrors(definitions, normalized, previous)
    const saleError = saleQuantityError(categoryId, normalized, previous)
    if (saleError) errors.push(saleError)
    if (errors.length) throw new BadRequestException(errors)
    return recordMeasurementUnits(normalized, definitions, previous)
  }

  // Единица цены должна быть одной из разрешённых для выбранной категории
  // (Category.priceUnits) — иначе, например, объявление о продаже зерна можно
  // было бы случайно/специально опубликовать с ценой "за час". Категории без
  // явно заданных единиц (priceUnits пуст) трактуем как разрешающие любое
  // значение enum, чтобы не блокировать публикацию из-за неполных сид-данных.
  // Проверяется и при создании, и при сохранении черновика: из черновика
  // объявление уходит на модерацию (activate) без повторной проверки, так что
  // непроверенная единица в черновике обошла бы это правило.
  private async assertUnitAllowedForCategory(categoryId: string, unit: PriceUnit, selectingCategory = false) {
    this.checkPriceUnit(categoryId, await this.loadPriceCategory(categoryId), unit, selectingCategory)
  }

  private loadPriceCategory(categoryId: string) {
    return this.prisma.category.findUnique({
      where: { id: categoryId },
      select: { priceUnits: true, status: true, isSelectable: true }
    })
  }

  private checkPriceUnit(
    categoryId: string,
    category: Awaited<ReturnType<AdsService['loadPriceCategory']>>,
    unit: PriceUnit,
    selectingCategory: boolean
  ) {
    if (selectingCategory && !category) throw new NotFoundException('Категория не найдена')
    if (selectingCategory && category && !canSelectCategory(category)) {
      throw new BadRequestException('Категория недоступна для размещения новых объявлений')
    }

    if (
      category &&
      (category.priceUnits.length || ['PIECE', 'PACKAGE'].includes(unit)) &&
      !categoryPriceUnits(categoryId, category.priceUnits).includes(unit)
    ) {
      throw new BadRequestException('Выбранная единица измерения цены недоступна для этой категории')
    }
  }

  async photoLimit(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { premiumUntil: true }
    })

    // Раньше сверялись с role === 'PREMIUM' — устарело: премиум теперь
    // покупается через PremiumService и хранится в premiumUntil, role в
    // этом не участвует (см. schema.prisma).
    return isPremiumActive(user?.premiumUntil) ? AD_LIMITS.PREMIUM : AD_LIMITS.REGULAR
  }

  private async validateFileLimits(
    userId: string,
    files: Express.Multer.File[],
    current: string[] = [],
    keep?: string[]
  ) {
    const maxFiles = await this.photoLimit(userId)
    const total = this.keptImages(current, keep).length + (files?.length ?? 0)
    if (total > Math.max(maxFiles, current.length)) {
      throw new BadRequestException(`Вы можете загрузить не более ${maxFiles} фото`)
    }
  }

  // Файлы в S3 живут отдельно от БД, транзакции между ними нет, поэтому порядок
  // операций выбран так, чтобы любой сбой оставлял в худшем случае лишний файл
  // в хранилище, но не объявление со ссылкой на уже удалённое фото:
  //   1. загружаем новые файлы (если часть загрузок упала — откатываем уже
  //      загруженные, см. uploadImages);
  //   2. записываем объявление в БД;
  //   3. и только после успешной записи удаляем из S3 убранные фото. Если
  //      запись не удалась — наоборот, удаляем только что загруженные файлы,
  //      а старые остаются нетронутыми.
  // Ошибка удаления на шаге 3 не должна ломать уже сохранённое объявление —
  // она только логируется (см. deleteImagesQuietly).
  //
  // keepImages — список фото, которые пользователь оставил (undefined = «не
  // менять»). Учитываются только фото, которые уже принадлежат этому
  // объявлению (currentImages): список приходит с клиента, и без этой
  // проверки в объявление можно было бы вписать чужую ссылку, а потом, убрав
  // её, удалить чужой файл из S3.
  private keptImages(currentImages: string[], keepImages?: string[]) {
    return keepImages ? [...new Set(keepImages)].filter(url => currentImages.includes(url)) : currentImages
  }

  async saveWithImages<T>(
    currentImages: string[],
    keepImages: string[] | undefined,
    newFiles: Express.Multer.File[] | undefined,
    write: (images: string[], removed: string[]) => Promise<T>
  ): Promise<T> {
    const kept = this.keptImages(currentImages, keepImages)
    const removed = currentImages.filter(url => !kept.includes(url))
    const uploaded = await this.uploadImages(newFiles ?? [])

    let result: T

    try {
      result = await write([...kept, ...uploaded], removed)
    } catch (error) {
      await this.deleteImagesQuietly(uploaded)

      throw error
    }

    return result
  }

  private galleryVersion(images: string[]) {
    return createHash('sha256').update(JSON.stringify(images)).digest('hex')
  }

  private assertGalleryVersion(images: string[], version?: string) {
    if (version !== undefined && version !== this.galleryVersion(images)) {
      throw new ConflictException('Фотографии изменились. Обновите страницу и повторите сохранение')
    }
  }

  private async updateGallery(
    ad: { id: string; images: string[]; status: AdStatus; updatedAt: Date },
    data: Prisma.AdUpdateInput,
    removed: string[]
  ) {
    try {
      return await this.prisma.$transaction(async tx => {
        const saved = await tx.ad.update({
          where: { id: ad.id, status: ad.status, updatedAt: ad.updatedAt, images: { equals: ad.images } },
          data
        })
        await enqueuePhotoDeletion(tx, removed)
        return saved
      })
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new ConflictException('Объявление изменилось. Обновите страницу и повторите сохранение')
      }
      throw error
    }
  }

  // Загружает файлы всё-или-ничего: если хотя бы одна загрузка упала, уже
  // загруженные файлы удаляются, иначе они остались бы в S3 без ссылки из БД.
  private async uploadImages(files: Express.Multer.File[]): Promise<string[]> {
    const results = await Promise.allSettled(files.map(file => this.fileService.uploadAdPhoto(file)))
    const uploaded = results.flatMap(result => (result.status === 'fulfilled' ? [result.value.url] : []))
    const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')

    if (failed) {
      await this.deleteImagesQuietly(uploaded)

      throw failed.reason
    }

    return uploaded
  }

  // Best-effort: сбой S3 при очистке не должен превращать успешную операцию в
  // ошибку для пользователя. Файл, который не удалось удалить, остаётся лишним
  // объектом в бакете (FileService уже пишет причину в лог).
  async deleteImagesQuietly(urls: string[]) {
    for (let i = 0; i < urls.length; i += 8) {
      await Promise.all(
        urls.slice(i, i + 8).map(async url => {
          try {
            await this.fileService.deleteFileByUrl(url)
          } catch (error) {
            this.logger.warn(`Не удалось удалить фото ${url} из S3: ${(error as Error).message}`)
          }
        })
      )
    }
  }

  // Платёж за поднятие или пакет услуг, который пользователь ещё может
  // оплатить (создан недавно, ЮKassa его не отменила и вебхук не пришёл).
  // Платежи удаляются вместе с объявлением каскадом: оплата, прошедшая после
  // удаления, не нашла бы свою запись, и деньги ушли бы без услуги и без следа.
  // Новые платежи при этом появиться не могут: createCheckout принимает только
  // опубликованные объявления, а удаление владельцем возможно лишь после снятия
  // с публикации (админ может удалить и опубликованное, но это единичные случаи).
  private async assertNoPendingPayments(adId: string) {
    const unfinished = {
      adId,
      yookassaPaymentId: { not: null },
      createdAt: { gt: new Date(Date.now() - AD_PENDING_PAYMENT_WINDOW_MS) }
    }

    const [bumps, purchases] = await Promise.all([
      this.prisma.adBump.count({ where: { ...unfinished, status: AdBumpStatus.PENDING } }),
      this.prisma.adServicePurchase.count({ where: { ...unfinished, status: AdServicePurchaseStatus.PENDING } })
    ])

    if (bumps + purchases > 0) {
      throw new ConflictException('По объявлению идёт оплата услуги. Подождите завершения оплаты и повторите удаление.')
    }
  }

  // Общая часть remove() и removeByAdmin(): сначала удаляем запись (если БД
  // откажет — фото остаются на месте), потом файлы.
  private async deleteAdWithImages(ad: { id: string; images: string[] }) {
    await this.assertNoPendingPayments(ad.id)
    await this.prisma.$transaction(async tx => {
      const deleted = await tx.ad.delete({ where: { id: ad.id } })
      await enqueuePhotoDeletion(tx, deleted.images)
    })

    return { success: true }
  }

  async update(id: string, updateAdDto: UpdateAdDto, userId: string, files?: Express.Multer.File[]) {
    const ad = await this.getMutableUserAdOrThrow(id, userId)

    if (!ad) {
      throw new NotFoundException('Объявление не найдено')
    }

    const { galleryVersion, existingImages, features, phone, price, priceFrom, ...rest } = updateAdDto
    this.assertGalleryVersion(ad.images, galleryVersion)
    await this.validateFileLimits(userId, files ?? [], ad.images, existingImages)
    if (
      ad.status !== AdStatus.DRAFT &&
      ad.images.length &&
      !files?.length &&
      !this.keptImages(ad.images, existingImages).length
    ) {
      throw new BadRequestException(AD_PHOTO_REQUIRED)
    }
    const pricePatch = adPricePatch(ad, { price, priceFrom })
    if ((rest.unit && rest.unit !== ad.unit) || (rest.categoryId && rest.categoryId !== ad.categoryId)) {
      await this.assertUnitAllowedForCategory(
        rest.categoryId ?? ad.categoryId,
        rest.unit ?? ad.unit,
        !!rest.categoryId && rest.categoryId !== ad.categoryId
      )
    }

    const normalizedFeatures = await this.assertFeatureRanges(
      rest.categoryId ?? ad.categoryId,
      features ?? ad.features,
      rest.categoryId && rest.categoryId !== ad.categoryId ? undefined : ad.features
    )

    const normalizedPhone = phone == null ? undefined : await adPhoneResolver(this.prisma, userId)(phone, ad.phone)

    const patch = {
      ...rest,
      ...pricePatch,
      phone: normalizedPhone,
      features: features ? (normalizedFeatures as Prisma.InputJsonValue) : undefined
    }
    if (
      (ad.status === AdStatus.PUBLISHED || ad.status === AdStatus.ARCHIVED || ad.status === AdStatus.EXPIRED) &&
      !files?.length &&
      isDeepStrictEqual(this.keptImages(ad.images, existingImages), ad.images) &&
      Object.entries(patch).every(([key, value]) => {
        if (value === undefined) return true
        const current = ad[key as keyof typeof ad]
        return isDeepStrictEqual(value, key === 'features' ? (current ?? {}) : current)
      })
    ) {
      return ad
    }

    // Для отклонённого объявления сохранение означает повторную отправку на проверку.
    const nextStatus =
      ad.status === AdStatus.PUBLISHED || ad.status === AdStatus.REJECTED ? AdStatus.PENDING : ad.status

    // Точку пересчитываем только если форма прислала адрес или координаты: так
    // правка заголовка не тратит запрос к геокодеру, а объявление, сохранённое
    // раньше без координат, исправляется при первом же сохранении формы.
    // Новый адрес без новых координат не наследует старую точку: она осталась бы
    // от прежнего адреса.
    const addressChanged = rest.address !== undefined && rest.address !== ad.address
    const locationChanged = addressChanged || rest.lat !== undefined || rest.lng !== undefined
    const point = locationChanged
      ? await this.resolvePoint(
          rest.address ?? ad.address,
          rest.lat ?? (addressChanged ? 0 : ad.lat),
          rest.lng ?? (addressChanged ? 0 : ad.lng)
        )
      : undefined

    return this.saveWithImages(ad.images, existingImages, files, (images, removed) =>
      this.updateGallery(
        ad,
        {
          ...patch,
          ...point,
          status: nextStatus,
          restoreApproved: false,
          needsReviewOnRepublish: ad.status === AdStatus.EXPIRED,
          rejectionReason: null,
          images
        },
        removed
      )
    )
  }

  private getExpirationDateFrom(date: Date, days = 30) {
    const result = new Date(date)
    result.setDate(result.getDate() + days)
    return result
  }

  async publish(id: string) {
    const ad = await this.prisma.ad.findUnique({ where: { id } })

    if (!ad) {
      throw new NotFoundException('Объявление не найдено')
    }

    const now = new Date()
    const expiresAt = this.getExpirationDateFrom(now, 30)

    const status = this.adStateMachine.transition(ad.status, 'PUBLISH')
    await this.assertFeatureRanges(ad.categoryId, ad.features, ad.features)

    const updated = await this.prisma.ad.update({
      where: { id },
      data: {
        status,
        publishedAt: now,
        expiresAt,
        rejectionReason: null
      }
    })

    // Решение модератора по объявлению, ждавшему проверки: владелец должен
    // узнать о нём так же, как об отклонении (см. reject), и не гадать.
    // Смотрим на итоговый статус: из других состояний PUBLISH ведёт не в
    // PUBLISHED, и сообщать «опубликовано» было бы неправдой.
    //
    // Статус к этому моменту уже записан, поэтому сбой уведомления не должен
    // превращать успешную публикацию в 500 для модератора (он решил бы, что
    // объявление не опубликовано, и нажал бы ещё раз). В отличие от reject(),
    // где уведомление — единственный способ сообщить о решении, здесь владелец
    // увидит опубликованное объявление и в «Моих объявлениях».
    if (status === AdStatus.PUBLISHED) {
      try {
        await this.notificationsService.notifyAdPublished(ad.userId, ad.id, ad.title)
      } catch (error) {
        this.logger.error(`Не удалось уведомить владельца о публикации объявления ${ad.id}`, error)
      }
    }

    return updated
  }

  async republish(id: string, userId: string, updateDto?: UpdateAdDto) {
    const ad = await this.getMutableUserAdOrThrow(id, userId)

    if (!ad) throw new NotFoundException('Объявление не найдено')

    // Опубликовать без модерации можно только то, что уже её проходило и
    // истекло по сроку. Отклонённое, ожидающее проверки и черновик должны идти
    // через модератора (update/activate): иначе пустой запрос превращал любое
    // из них в PUBLISHED в обход очереди.
    if (ad.status !== AdStatus.EXPIRED) {
      throw new BadRequestException('Опубликовать снова можно только истёкшее объявление')
    }

    await this.assertFeatureRanges(ad.categoryId, ad.features, ad.features)
    const normalizedPhone =
      updateDto?.phone == null ? undefined : await adPhoneResolver(this.prisma, userId)(updateDto.phone, ad.phone)
    const pricePatch = adPricePatch(ad, updateDto ?? {})

    const hasChanges =
      updateDto &&
      ((updateDto.title !== undefined && updateDto.title !== ad.title) ||
        (updateDto.description !== undefined && updateDto.description !== ad.description) ||
        (pricePatch.price !== undefined && pricePatch.price !== ad.price) ||
        (pricePatch.priceFrom !== undefined && pricePatch.priceFrom !== ad.priceFrom) ||
        (updateDto.vatIncluded !== undefined && updateDto.vatIncluded !== ad.vatIncluded) ||
        (normalizedPhone !== undefined && normalizedPhone !== ad.phone))

    const now = new Date()

    const nextStatus = hasChanges || ad.needsReviewOnRepublish ? AdStatus.PENDING : AdStatus.PUBLISHED

    return this.prisma.ad.update({
      where: { id, status: AdStatus.EXPIRED, updatedAt: ad.updatedAt },
      data: {
        status: nextStatus,
        needsReviewOnRepublish: false,
        publishedAt: now,
        expiresAt: this.getExpirationDateFrom(now, 30),
        rejectionReason: null,
        ...(hasChanges && {
          title: updateDto?.title,
          description: updateDto?.description,
          ...pricePatch,
          vatIncluded: updateDto?.vatIncluded,
          ...(normalizedPhone !== undefined && {
            phone: normalizedPhone
          })
        })
      }
    })
  }

  async reject(id: string, reason?: string) {
    const ad = await this.prisma.ad.findUnique({
      where: { id }
    })

    if (!ad) {
      throw new NotFoundException('Объявление не найдено')
    }

    if (ad.status === AdStatus.REJECTED) {
      throw new BadRequestException('Объявление уже отклонено')
    }

    if (ad.status === AdStatus.PUBLISHED || ad.status === AdStatus.EXPIRED) {
      throw new BadRequestException('Нельзя отклонить опубликованное или истёкшее объявление')
    }

    const status = this.adStateMachine.transition(ad.status, 'REJECT')

    const updatedAd = await this.prisma.ad.update({
      where: { id },
      data: {
        status,
        rejectionReason: reason ?? null
      }
    })

    // Раньше об отклонении продавец узнавал, только если сам заходил в
    // "Мои объявления" и замечал иконку с причиной (см. обсуждение с
    // пользователем) — теперь дополнительно кладём уведомление. Намеренно
    // не оборачиваем в try/catch: если запись уведомления не создалась,
    // лучше явно увидеть ошибку 500 и разобраться, чем молча оставить
    // продавца без единственного способа узнать о решении модератора.
    await this.notificationsService.notifyAdRejected(ad.userId, ad.id, ad.title, reason ?? null)

    return updatedAd
  }

  async findPending(page = 1, limit = 20) {
    const take = Math.min(limit, 50)
    const skip = (page - 1) * take

    return this.prisma.ad.findMany({
      where: {
        status: AdStatus.PENDING
      },
      include: {
        category: true,
        user: {
          select: {
            id: true,
            displayName: true,
            email: true,
            phones: {
              where: {
                isPrimary: true
              },
              take: 1,
              select: {
                phone: true
              }
            }
          }
        }
      },
      orderBy: {
        createdAt: 'asc'
      },
      skip,
      take
    })
  }

  // Полная карточка объявления для предпросмотра модератором — в отличие
  // от публичного findOne, НЕ ограничена статусом PUBLISHED (модератору
  // как раз нужно смотреть PENDING, а в будущем возможно и любые другие),
  // доступ ограничивается ролью на уровне контроллера (@Roles(ADMIN) +
  // RolesGuard), а не статусом объявления. Контактные данные продавца — те
  // же самые, что и в findPending (email + основной телефон напрямую, без
  // "показать телефон" как на публичной странице): модератору нужно уметь
  // связаться с продавцом, а не защищать его от спама.
  async findOneForModeration(id: string) {
    const ad = await this.prisma.ad.findUnique({
      where: { id },
      include: {
        category: true,
        user: {
          select: {
            id: true,
            displayName: true,
            email: true,
            phones: {
              where: { isPrimary: true },
              take: 1,
              select: { phone: true }
            }
          }
        }
      }
    })

    if (!ad) {
      throw new NotFoundException('Объявление не найдено')
    }

    return ad
  }

  async archive(id: string, userId: string) {
    const ad = await this.getMutableUserAdOrThrow(id, userId)

    if (!ad) {
      throw new NotFoundException('Объявление не найдено')
    }

    const status = this.adStateMachine.transition(ad.status, 'ARCHIVE')
    const now = new Date()

    return this.prisma.ad.update({
      where: { id, status: ad.status, updatedAt: ad.updatedAt },
      // archivedAt — момент, от которого AdsArchivePurgeWorker отсчитывает
      // 30 дней хранения в архиве (см. schema.prisma, комментарий у поля).
      data: {
        status,
        archivedAt: now,
        restoreApproved: ad.status === AdStatus.PUBLISHED && (!ad.expiresAt || ad.expiresAt > now)
      }
    })
  }

  async activate(id: string, userId: string) {
    const ad = await this.getMutableUserAdOrThrow(id, userId)
    if (!ad) throw new NotFoundException('Объявление не найдено')

    // Черновик может быть неполным (см. saveDraft) — на модерацию уходит только
    // заполненное. Остальные статусы уже проходили форму целиком.
    if (ad.status === AdStatus.DRAFT) {
      const missing = getMissingPublishFields(ad)

      if (missing.length > 0) {
        throw new BadRequestException(`Чтобы опубликовать, заполните: ${missing.join(', ')}`)
      }
      if (!ad.images?.length) throw new BadRequestException(AD_PHOTO_REQUIRED)
      if (ad.phone) await adPhoneResolver(this.prisma, userId)('+' + ad.phone)
    }

    await this.assertFeatureRanges(ad.categoryId, ad.features, ad.features)

    // У черновика точки может не быть (адрес введён, а подсказка не выбрана):
    // определяем её до публикации, а не отправляем объявление «в океан».
    const needsPoint = ad.status === AdStatus.DRAFT && !hasCoordinates(ad.lat, ad.lng)
    const point = needsPoint ? await this.resolvePoint(ad.address, ad.lat, ad.lng) : undefined

    const nextStatus = this.adStateMachine.transition(ad.status, 'ACTIVATE')
    if (ad.status === AdStatus.ARCHIVED && ad.restoreApproved) {
      const now = new Date()
      return this.prisma.ad.update({
        where: { id, status: AdStatus.ARCHIVED, restoreApproved: true, updatedAt: ad.updatedAt },
        data: {
          status: AdStatus.PUBLISHED,
          archivedAt: null,
          restoreApproved: false,
          publishedAt: now,
          expiresAt: this.getExpirationDateFrom(now)
        }
      })
    }

    return this.prisma.ad.update({
      where: { id },
      // Объявление покинуло архив (если вообще было в нём) — сбрасываем
      // archivedAt, иначе на нём осталась бы старая дата и оно могло бы
      // попасть под очистку при повторной архивации раньше времени.
      data: { status: nextStatus, archivedAt: null, ...point }
    })
  }

  async draft(id: string, userId: string) {
    const ad = await this.getMutableUserAdOrThrow(id, userId)
    if (!ad) throw new NotFoundException('Объявление не найдено')

    const status = this.adStateMachine.transition(ad.status, 'DRAFT')

    await this.assertDraftLimit(userId)

    return this.prisma.ad.update({
      where: { id },
      data: {
        status,
        rejectionReason: null,
        archivedAt: null
      }
    })
  }

  // Черновик пишется целиком, как форма: поля, которых нет в запросе, очищаются
  // (клиент не присылает пустые), а не остаются прежними. Обязательны только
  // название и категория (SaveDraftDto); описание, адрес, телефон и точка
  // могут быть пустыми — их проверяет публикация (см. activate).
  async saveDraft(userId: string, dto: SaveDraftDto, files: Express.Multer.File[], id?: string, creationId?: string) {
    if (!id) {
      const created = await this.findCreatedAd(userId, creationId)
      if (created) return created
    }
    const existing = id ? await this.getMutableUserAdOrThrow(id, userId) : null
    await this.validateFileLimits(userId, files, existing?.images, dto.existingImages)
    if (existing) this.assertGalleryVersion(existing.images, dto.galleryVersion)
    const status = existing ? this.nextDraftStatus(existing.status) : AdStatus.DRAFT

    // Правка уже существующего черновика лимит не увеличивает; считаем только
    // новый черновик и объявление, уходящее в черновики из другого статуса.
    if (existing?.status !== AdStatus.DRAFT) await this.assertDraftLimit(userId)

    const previous = existing?.categoryId === dto.categoryId ? existing : null
    const unit = dto.unit ?? previous?.unit ?? PriceUnit.ITEM

    const normalizedFeatures = await this.assertFeatureRanges(dto.categoryId, dto.features, previous?.features)
    // Как при update, оставляем старую единицу только в исходной категории.
    if (!previous || unit !== previous.unit) await this.assertUnitAllowedForCategory(dto.categoryId, unit, !previous)

    const phone = await this.resolveDraftPhone(userId, dto.phone, existing?.phone)
    const categoryPath = await this.categoriesService.getCategoryPath(dto.categoryId)

    const storedPrice = toStoredAdPrice(dto.price)
    const fields = {
      title: dto.title,
      description: dto.description ?? '',
      address: dto.address ?? '',
      phone,
      lat: dto.lat ?? 0,
      lng: dto.lng ?? 0,
      priceFrom: Boolean(storedPrice && (dto.priceFrom ?? existing?.priceFrom)),
      vatIncluded: dto.vatIncluded,
      price: storedPrice,
      unit,
      region: dto.region ?? null,
      regionIsoCode: dto.regionIsoCode ?? null,
      locality: dto.locality ?? null,
      localityFiasId: dto.localityFiasId ?? null,
      features: (normalizedFeatures ?? {}) as Prisma.InputJsonValue,
      categoryId: dto.categoryId,
      categoryPath
    }

    if (existing) {
      const seoPath = this.categoriesService.buildSeoPath(categoryPath, existing.slug)

      return this.saveWithImages(existing.images, dto.existingImages, files, (images, removed) =>
        this.updateGallery(
          existing,
          { ...fields, images, seoPath, status, rejectionReason: null, archivedAt: null },
          removed
        )
      )
    }

    const slug = `${this.buildSlugBase(dto.title)}-${randomBytes(3).toString('hex')}`
    const seoPath = this.categoriesService.buildSeoPath(categoryPath, slug)

    // existingImages у нового черновика игнорируем по той же причине, что и в
    // create(): «оставленных» фото у него быть не может.
    return this.insertAd({ ...fields, seoPath, slug, userId, status, creationId }, files)
  }

  // Уже черновик — им и остаётся; остальные статусы — только по переходам
  // «В черновик» (см. draft()): опубликованное объявление этой ручкой в
  // черновик не уйдёт (оно и в машине состояний не уходит).
  private nextDraftStatus(current: AdStatus): AdStatus {
    return current === AdStatus.DRAFT ? AdStatus.DRAFT : this.adStateMachine.transition(current, 'DRAFT')
  }

  // Точка объявления: присланная форма принимается как есть, а без неё (форма
  // присылает 0, 0, когда у выбранной подсказки нет координат) определяется по
  // адресу. Не нашли — не публикуем «в океане», а просим выбрать адрес из списка.
  private async resolvePoint(address: string, lat: number, lng: number): Promise<GeoPoint> {
    if (hasCoordinates(lat, lng)) return { lat, lng }

    const point = await this.geocodeService.getCoordsFromAddress(address)

    if (!point) {
      throw new BadRequestException(
        'Не удалось определить местоположение по адресу. Выберите адрес из списка подсказок'
      )
    }

    return point
  }

  private async assertDraftLimit(userId: string): Promise<void> {
    const drafts = await this.prisma.ad.count({ where: { userId, status: AdStatus.DRAFT } })

    if (drafts >= AD_DRAFT_LIMIT) {
      throw new BadRequestException(
        `Можно хранить не более ${AD_DRAFT_LIMIT} черновиков. Опубликуйте или удалите ненужные`
      )
    }
  }

  private async resolveDraftPhone(userId: string, phone?: string, existing?: string): Promise<string> {
    if (phone != null) return adPhoneResolver(this.prisma, userId)(phone, existing)
    if (existing !== undefined) return existing
    const phones = await verifiedPhones(this.prisma, userId)
    return phones.find(item => item.isPrimary)?.phone ?? phones[0]?.phone ?? ''
  }

  private buildSlugBase(title: string): string {
    return slugify(title, { lower: true, strict: true, locale: 'ru' }) || 'ad'
  }

  async addFavorite(userId: string, adId: string) {
    try {
      await this.prisma.favorite.create({
        data: {
          userId,
          adId
        }
      })

      return { success: true }
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        switch (error.code) {
          case 'P2002':
            throw new ConflictException('Объявление уже есть в избранном')

          case 'P2003':
            throw new NotFoundException('Объявление не найдено')
        }
      }

      throw error
    }
  }

  async removeFavorite(userId: string, adId: string) {
    try {
      await this.prisma.favorite.delete({
        where: {
          userId_adId: {
            userId,
            adId
          }
        }
      })

      return { success: true }
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('Избранное не найдено')
      }

      throw error
    }
  }

  async getFavorites(userId: string, page = 1, limit = 20) {
    const favorites = await this.prisma.favorite.findMany({
      where: {
        userId
      },
      orderBy: {
        createdAt: 'desc'
      },
      skip: (page - 1) * limit,
      take: limit,
      select: {
        ad: {
          select: {
            id: true,
            title: true,
            price: true,
            priceFrom: true,
            vatIncluded: true,
            // Единица измерения цены: в избранном рендерится та же карточка,
            // что и в выдаче (AdFavoriteCard -> formatPriceWithUnit), и без
            // unit цена там осталась бы без «/т», «/кг» — то есть
            // непригодной для сравнения, ради которого объявление и
            // добавляют в избранное.
            unit: true,
            createdAt: true,
            images: true,
            address: true,
            user: {
              select: {
                id: true,
                displayName: true
              }
            }
          }
        }
      }
    })

    return favorites.map(({ ad }) => ad)
  }

  async remove(id: string, userId: string) {
    const ad = await this.getMutableUserAdOrThrow(id, userId)

    if (!ad) {
      throw new NotFoundException('Объявление не найдено')
    }

    if (AD_STATUSES_BLOCKING_OWNER_REMOVAL.includes(ad.status)) {
      throw new ConflictException('Объявление активно. Сначала снимите его с публикации, затем удалите.')
    }

    return this.deleteAdWithImages(ad)
  }

  // Удаление объявления администратором с карточки пользователя
  // (/admin/users/:id, см. AdsController.removeByAdmin) — например, если
  // объявление нарушает правила площадки, а сам продавец недоступен или не
  // реагирует на жалобы. Та же логика, что и в remove() выше (подчистить
  // картинки из S3, затем удалить саму запись — связанные избранное/
  // просмотры/жалобы/поднятия удалятся каскадом на уровне БД, см.
  // onDelete: Cascade у соответствующих моделей в schema.prisma; чат с
  // покупателем не удаляется, а теряет привязку к объявлению — Conversation.adId
  // это onDelete: SetNull), но без проверки владельца — доступ сюда уже
  // ограничен на уровне контроллера (@Roles(UserRole.ADMIN)).
  async removeByAdmin(id: string) {
    const ad = await this.prisma.ad.findUnique({ where: { id } })

    if (!ad) {
      throw new NotFoundException('Объявление не найдено')
    }

    return this.deleteAdWithImages(ad)
  }

  // Ручная правка срока жизни объявления с карточки пользователя в админке
  // (см. AdsController.setExpirationByAdmin). expiresAt задаётся напрямую
  // (не продлевается сверх текущего) — null снимает срок вовсе, объявление
  // тогда не попадёт в выборку AdsExpirationWorker (там expiresAt: { lte:
  // now }, null туда не проходит) и не истечёт само, пока админ явно не
  // выставит дату обратно.
  //
  // Единственный побочный эффект статуса, который мы допускаем здесь: если
  // объявление сейчас PUBLISHED и новая дата уже в прошлом/настоящем —
  // сразу переводим в EXPIRED, а не ждём ближайший проход воркера (тот
  // делает ровно то же самое отдельным прямым UPDATE в БД, минуя
  // AdStateMachineService — см. AdsExpirationWorker.handleExpiredAds, тут
  // повторяем тот же паттерн для мгновенного эффекта).
  //
  // Обратный переход — EXPIRED обратно в PUBLISHED просто продлением даты
  // вперёд — намеренно НЕ делаем: по стейт-машине (AdStateMachineService)
  // из EXPIRED объявление может уйти только в PENDING (через ACTIVATE) и
  // заново пройти модерацию, ни один из существующих сценариев не приводит
  // его в PUBLISHED напрямую. Молча обходить это здесь было бы тихим
  // отступлением от правила "истёкшее объявление возвращается в эфир
  // только после повторной модерации" — если понадобится и такая
  // возможность, это отдельное, осознанное решение, а не побочный эффект
  // правки даты.
  async setExpirationByAdmin(id: string, dto: AdminSetAdExpirationDto) {
    const ad = await this.prisma.ad.findUnique({ where: { id } })

    if (!ad) {
      throw new NotFoundException('Объявление не найдено')
    }

    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null
    const now = new Date()

    const shouldExpireNow = ad.status === AdStatus.PUBLISHED && expiresAt !== null && expiresAt <= now

    return this.prisma.ad.update({
      where: { id },
      data: {
        expiresAt,
        ...(shouldExpireNow && { status: AdStatus.EXPIRED, expiryEmailDueAt: now, expiryPushDueAt: now })
      }
    })
  }

  // Ручная смена категории (и, при необходимости, характеристик) ЛЮБОГО
  // объявления администратором — с той же карточки пользователя
  // (/admin/users/:id), см. AdminSetAdCategoryDialog на клиенте. Основной
  // сценарий: продавец опубликовал объявление не в той категории, админ
  // переносит его в правильную.
  //
  // В отличие от setExpirationByAdmin/setPremiumByAdmin выше, тут нельзя
  // просто проставить одно поле — категория тянет за собой ещё три вещи,
  // которые должны остаться согласованными:
  //  1. categoryPath/seoPath (хлебные крошки и SEO-урл) — кэш, который
  //     нужно пересчитать от новой категории, иначе объявление продолжит
  //     жить по старому урлу. Обычный AdsService.update() этого не делает
  //     вовсе (он не трогает categoryId на практике — форма продавца не
  //     даёт сменить категорию при редактировании, см. AdForm), так что
  //     копировать его поведение сюда было бы неправильно — пришлось
  //     считать заново явно, как в create()/saveDraft().
  //  2. features (Ad.features, JSON) — у каждой категории свой набор
  //     CategoryFeature, и значения от старой категории не должны молча
  //     оставаться в объявлении новой (см. reconcileCategoryFeatures).
  //     Если админ прислал features явно (обычный путь — клиент их и так
  //     реконсилит сам, см. AdminSetAdCategoryDialog) — фильтруем их по
  //     новой категории на сервере (defense-in-depth, тот же принцип, что
  //     explicit `select` против утечки password в setPremiumByAdmin). Если
  //     features не пришли вовсе (прямой вызов API в обход клиента) —
  //     реконсилим то, что уже было в объявлении, относительно старой и
  //     новой категории.
  //  3. unit (единица цены) — Category.priceUnits может отличаться между
  //     категориями (см. ту же проверку в create()); не переданный явно
  //     unit по умолчанию берём как первую разрешённую единицу новой
  //     категории, а не молча оставляем старую — та может быть недоступна
  //     в новой категории вовсе.
  //
  // Статус объявления НЕ трогаем и на повторную модерацию не отправляем —
  // категорию меняет сам администратор, это и есть решение модератора,
  // обсуждали с пользователем отдельно.
  async setCategoryByAdmin(id: string, dto: AdminSetAdCategoryDto) {
    const ad = await this.prisma.ad.findUnique({ where: { id } })

    if (!ad) {
      throw new NotFoundException('Объявление не найдено')
    }

    const category = await this.prisma.category.findUnique({
      where: { id: dto.categoryId },
      select: { id: true, priceUnits: true, status: true, isSelectable: true, _count: { select: { children: true } } }
    })

    if (!category) {
      throw new NotFoundException('Категория не найдена')
    }

    if (category._count.children > 0) {
      throw new BadRequestException('Нельзя выбрать промежуточную категорию — нужна конечная (листовая)')
    }

    if (dto.categoryId !== ad.categoryId && !canSelectCategory(category)) {
      throw new BadRequestException('Категория недоступна для размещения новых объявлений')
    }

    const priceUnits = categoryPriceUnits(category.id, category.priceUnits)
    const unit = dto.unit ?? priceUnits[0] ?? PriceUnit.ITEM

    if ((priceUnits.length || ['PIECE', 'PACKAGE'].includes(unit)) && !priceUnits.includes(unit)) {
      throw new BadRequestException('Выбранная единица измерения цены недоступна для этой категории')
    }

    const [oldCategoryFeatures, newCategoryFeatures] = await Promise.all([
      this.categoriesService.getFeatures(ad.categoryId),
      this.categoriesService.getFeatures(dto.categoryId)
    ])

    const features =
      dto.features !== undefined
        ? reconcileCategoryFeatures(
            normalizeFeatureKeys(dto.features, newCategoryFeatures),
            newCategoryFeatures,
            newCategoryFeatures
          )
        : reconcileCategoryFeatures(ad.features as Record<string, unknown>, oldCategoryFeatures, newCategoryFeatures)

    const errors = featureRangeErrors(newCategoryFeatures, features)
    if (errors.length) throw new BadRequestException(errors)

    const categoryPath = await this.categoriesService.getCategoryPath(dto.categoryId)
    const seoPath = this.categoriesService.buildSeoPath(categoryPath, ad.slug)

    return this.prisma.ad.update({
      where: { id },
      data: {
        categoryId: dto.categoryId,
        categoryPath,
        seoPath,
        unit,
        features: features as Prisma.InputJsonValue
      }
    })
  }
}
