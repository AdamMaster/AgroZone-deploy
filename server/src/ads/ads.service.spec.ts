/// <reference types="jest" />
import { Test, TestingModule } from '@nestjs/testing'
import { BadRequestException, ConflictException, ForbiddenException, Logger, NotFoundException } from '@nestjs/common'

import { AdsService } from './ads.service'
import { synonymsFor } from '../search/synonyms'
import { VatFilter } from './dto/find-ads-query.dto'
import { PrismaService } from '@/prisma/prisma.service'
import { FileService } from '../file/file.service'
import { ConfigService } from '@nestjs/config'
import { AdStateMachineService } from './ad-state-machine.service'
import { CategoriesService } from '@/categories/categories.service'
import { UserService } from '@/user/user.service'
import { NotificationsService } from '@/notifications/notifications.service'
import { SiteSettingsService } from '@/site-settings/site-settings.service'
import { GeocodeService } from './geocode.service'
import { Prisma } from '@/generated/prisma/client'

// AdsService — большой сервис с семью зависимостями (см. конструктор), но
// на момент написания этого файла у него не было ни одного теста вообще.
// Не берём на себя переписывание/покрытие всего файла — тестируем только
// то, что реально добавили: setExpirationByAdmin и setCategoryByAdmin (см.
// ниже). Остальные зависимости — заглушки; categoriesService и
// prisma.category замоканы по-настоящему, потому что setCategoryByAdmin
// реально их использует (getFeatures/getCategoryPath/buildSeoPath,
// проверка листовой категории), а setExpirationByAdmin — только
// this.prisma, но TestingModule должен собрать граф целиком, поэтому
// остальным зависимостям достаточно пустых jest.fn()-объектов.
describe('AdsService', () => {
  let service: AdsService
  const createPrismaMock = () => ({
    userPhone: { findMany: jest.fn().mockResolvedValue([{ phone: '79991234567', isPrimary: true }]) },
    $transaction: jest.fn(),
    draftPhotoDeletion: { createMany: jest.fn() },
    $queryRaw: jest.fn(),
    ad: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      findMany: jest.fn(),
      groupBy: jest.fn(),
      count: jest.fn().mockResolvedValue(0)
    },
    category: {
      findUnique: jest.fn().mockResolvedValue({ priceUnits: [], status: 'ACTIVE', isSelectable: true })
    },
    user: {
      findUnique: jest.fn().mockResolvedValue({ premiumUntil: null })
    },
    adPhoneReveal: {
      createMany: jest.fn().mockResolvedValue({ count: 1 })
    },
    adBump: { count: jest.fn().mockResolvedValue(0) },
    adServicePurchase: { count: jest.fn().mockResolvedValue(0) }
  })
  let prisma: ReturnType<typeof createPrismaMock>
  let categoriesService: any
  let fileService: any
  let userService: { findById: jest.Mock }
  let siteSettingsService: any
  let notificationsService: any
  let geocodeService: any

  beforeEach(async () => {
    prisma = createPrismaMock()
    prisma.$transaction.mockImplementation((fn: (tx: typeof prisma) => Promise<unknown>) => fn(prisma))

    fileService = {
      uploadAdPhoto: jest.fn(),
      deleteFileByUrl: jest.fn().mockResolvedValue(undefined)
    }
    userService = { findById: jest.fn() }
    // Рейтинги по умолчанию выключены — как у владельца до включения в админке.
    siteSettingsService = { getFlags: jest.fn().mockResolvedValue({ sellerRatings: false }) }

    // Геокодер по умолчанию находит точку; тесты «не нашёл» переопределяют.
    geocodeService = { getCoordsFromAddress: jest.fn().mockResolvedValue({ lat: 45.04, lng: 41.97 }) }

    notificationsService = { notifyAdPublished: jest.fn().mockResolvedValue(undefined) }

    categoriesService = {
      getFeatures: jest.fn().mockResolvedValue([]),
      getCategoryPath: jest.fn().mockResolvedValue(['tehnika', 'traktory']),
      buildSeoPath: jest.fn((path: string[], slug: string) => [...path, slug].join('/'))
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdsService,
        { provide: PrismaService, useValue: prisma },
        { provide: FileService, useValue: fileService },
        { provide: ConfigService, useValue: { get: jest.fn(), getOrThrow: jest.fn() } },
        { provide: AdStateMachineService, useValue: new AdStateMachineService() },
        { provide: CategoriesService, useValue: categoriesService },
        { provide: UserService, useValue: userService },
        { provide: NotificationsService, useValue: notificationsService },
        { provide: SiteSettingsService, useValue: siteSettingsService },
        { provide: GeocodeService, useValue: geocodeService }
      ]
    }).compile()

    service = module.get(AdsService)
  })

  describe('публикация модератором (publish)', () => {
    it('публикует объявление из очереди и сообщает владельцу', async () => {
      prisma.ad.findUnique.mockResolvedValue({ id: 'ad-1', userId: 'u-1', title: 'Трактор МТЗ', status: 'PENDING' })
      prisma.ad.update.mockResolvedValue({ id: 'ad-1', status: 'PUBLISHED' })

      await service.publish('ad-1')

      expect(prisma.ad.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'ad-1' }, data: expect.objectContaining({ status: 'PUBLISHED' }) })
      )
      expect(notificationsService.notifyAdPublished).toHaveBeenCalledWith('u-1', 'ad-1', 'Трактор МТЗ')
    })

    it('сбой уведомления не превращает успешную публикацию в ошибку', async () => {
      prisma.ad.findUnique.mockResolvedValue({ id: 'ad-1', userId: 'u-1', title: 'Трактор МТЗ', status: 'PENDING' })
      prisma.ad.update.mockResolvedValue({ id: 'ad-1', status: 'PUBLISHED' })
      notificationsService.notifyAdPublished.mockRejectedValue(new Error('invalid input value for enum'))

      await expect(service.publish('ad-1')).resolves.toEqual({ id: 'ad-1', status: 'PUBLISHED' })
    })

    it('не сообщает «опубликовано», если объявление ушло не в PUBLISHED', async () => {
      prisma.ad.findUnique.mockResolvedValue({ id: 'ad-1', userId: 'u-1', title: 'Трактор МТЗ', status: 'DRAFT' })
      prisma.ad.update.mockResolvedValue({ id: 'ad-1', status: 'PENDING' })

      await service.publish('ad-1')

      expect(notificationsService.notifyAdPublished).not.toHaveBeenCalled()
    })

    it('выбрасывает NotFoundException, если объявления нет', async () => {
      prisma.ad.findUnique.mockResolvedValue(null)

      await expect(service.publish('missing')).rejects.toThrow(NotFoundException)
      expect(notificationsService.notifyAdPublished).not.toHaveBeenCalled()
    })
  })

  describe('setExpirationByAdmin', () => {
    it('выбрасывает NotFoundException, если объявление не найдено', async () => {
      prisma.ad.findUnique.mockResolvedValue(null)

      await expect(service.setExpirationByAdmin('missing-ad', { expiresAt: '2099-01-01' })).rejects.toThrow(
        NotFoundException
      )
      expect(prisma.ad.update).not.toHaveBeenCalled()
    })

    it('задаёт expiresAt конкретной датой, не трогая статус, если объявление не PUBLISHED', async () => {
      prisma.ad.findUnique.mockResolvedValue({ id: 'ad-1', status: 'ARCHIVED' })

      await service.setExpirationByAdmin('ad-1', { expiresAt: '2099-01-01T00:00:00.000Z' })

      expect(prisma.ad.update).toHaveBeenCalledWith({
        where: { id: 'ad-1' },
        data: { expiresAt: new Date('2099-01-01T00:00:00.000Z') }
      })
    })

    it('expiresAt: null снимает срок жизни (объявление больше не истекает само)', async () => {
      prisma.ad.findUnique.mockResolvedValue({ id: 'ad-1', status: 'PUBLISHED' })

      await service.setExpirationByAdmin('ad-1', { expiresAt: null })

      expect(prisma.ad.update).toHaveBeenCalledWith({ where: { id: 'ad-1' }, data: { expiresAt: null } })
    })

    it('PUBLISHED + дата в прошлом сразу переводит в EXPIRED, не дожидаясь воркера', async () => {
      prisma.ad.findUnique.mockResolvedValue({ id: 'ad-1', status: 'PUBLISHED' })

      await service.setExpirationByAdmin('ad-1', { expiresAt: '2020-01-01T00:00:00.000Z' })

      expect(prisma.ad.update).toHaveBeenCalledWith({
        where: { id: 'ad-1' },
        data: { expiresAt: new Date('2020-01-01T00:00:00.000Z'), status: 'EXPIRED', expiryEmailDueAt: expect.any(Date), expiryPushDueAt: expect.any(Date) }
      })
    })

    it('PUBLISHED + дата в будущем остаётся PUBLISHED, статус в data не передаётся', async () => {
      prisma.ad.findUnique.mockResolvedValue({ id: 'ad-1', status: 'PUBLISHED' })

      await service.setExpirationByAdmin('ad-1', { expiresAt: '2099-01-01T00:00:00.000Z' })

      expect(prisma.ad.update).toHaveBeenCalledWith({
        where: { id: 'ad-1' },
        data: { expiresAt: new Date('2099-01-01T00:00:00.000Z') }
      })
    })

    it('EXPIRED + дата в будущем НЕ возвращает статус в PUBLISHED (нужна повторная модерация)', async () => {
      prisma.ad.findUnique.mockResolvedValue({ id: 'ad-1', status: 'EXPIRED' })

      await service.setExpirationByAdmin('ad-1', { expiresAt: '2099-01-01T00:00:00.000Z' })

      expect(prisma.ad.update).toHaveBeenCalledWith({
        where: { id: 'ad-1' },
        data: { expiresAt: new Date('2099-01-01T00:00:00.000Z') }
      })
    })
  })

  describe('setCategoryByAdmin', () => {
    const oldAd = {
      id: 'ad-1',
      categoryId: 'cat-old',
      slug: 'traktor-abc123',
      features: { power: 95, power__unit: 'кВт', old_only_field: 'мусор от старой категории' }
    }

    // Листовая категория (children: 0) с явно заданными priceUnits — базовый
    // "счастливый путь" для большинства тестов ниже.
    const leafCategory = {
      id: 'cat-new',
      priceUnits: ['ITEM', 'TON'],
      status: 'ACTIVE',
      isSelectable: true,
      _count: { children: 0 }
    }

    it('выбрасывает NotFoundException, если объявление не найдено', async () => {
      prisma.ad.findUnique.mockResolvedValue(null)

      await expect(service.setCategoryByAdmin('missing-ad', { categoryId: 'cat-new' })).rejects.toThrow(
        NotFoundException
      )
      expect(prisma.ad.update).not.toHaveBeenCalled()
    })

    it('выбрасывает NotFoundException, если категория не найдена', async () => {
      prisma.ad.findUnique.mockResolvedValue(oldAd)
      prisma.category.findUnique.mockResolvedValue(null)

      await expect(service.setCategoryByAdmin('ad-1', { categoryId: 'missing-cat' })).rejects.toThrow(NotFoundException)
      expect(prisma.ad.update).not.toHaveBeenCalled()
    })

    it('выбрасывает BadRequestException для промежуточной (не листовой) категории', async () => {
      prisma.ad.findUnique.mockResolvedValue(oldAd)
      prisma.category.findUnique.mockResolvedValue({ ...leafCategory, _count: { children: 3 } })

      await expect(service.setCategoryByAdmin('ad-1', { categoryId: 'cat-new' })).rejects.toThrow(BadRequestException)
      expect(prisma.ad.update).not.toHaveBeenCalled()
    })

    it('выбрасывает BadRequestException, если явно переданная unit недоступна для новой категории', async () => {
      prisma.ad.findUnique.mockResolvedValue(oldAd)
      prisma.category.findUnique.mockResolvedValue(leafCategory)

      await expect(service.setCategoryByAdmin('ad-1', { categoryId: 'cat-new', unit: 'KG' as any })).rejects.toThrow(
        BadRequestException
      )
      expect(prisma.ad.update).not.toHaveBeenCalled()
    })

    it('без явной unit по умолчанию берёт первую разрешённую единицу новой категории', async () => {
      prisma.ad.findUnique.mockResolvedValue(oldAd)
      prisma.category.findUnique.mockResolvedValue(leafCategory)

      await service.setCategoryByAdmin('ad-1', { categoryId: 'cat-new' })

      expect(prisma.ad.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'ad-1' }, data: expect.objectContaining({ unit: 'ITEM' }) })
      )
    })

    it('пересчитывает categoryPath/seoPath от новой категории, а не оставляет старые', async () => {
      prisma.ad.findUnique.mockResolvedValue(oldAd)
      prisma.category.findUnique.mockResolvedValue(leafCategory)
      categoriesService.getCategoryPath.mockResolvedValue(['oborudovanie', 'holodilnoe'])

      await service.setCategoryByAdmin('ad-1', { categoryId: 'cat-new' })

      expect(categoriesService.getCategoryPath).toHaveBeenCalledWith('cat-new')
      expect(categoriesService.buildSeoPath).toHaveBeenCalledWith(['oborudovanie', 'holodilnoe'], oldAd.slug)
      expect(prisma.ad.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            categoryId: 'cat-new',
            categoryPath: ['oborudovanie', 'holodilnoe'],
            seoPath: 'oborudovanie/holodilnoe/traktor-abc123'
          })
        })
      )
    })

    it('не трогает статус объявления — категорию меняет сам админ, повторная модерация не нужна', async () => {
      prisma.ad.findUnique.mockResolvedValue({ ...oldAd, status: 'PUBLISHED' })
      prisma.category.findUnique.mockResolvedValue(leafCategory)

      await service.setCategoryByAdmin('ad-1', { categoryId: 'cat-new' })

      const callArg = prisma.ad.update.mock.calls[0][0]
      expect(callArg.data).not.toHaveProperty('status')
    })

    it('если features переданы явно — оставляет только поля, реально принадлежащие новой категории', async () => {
      prisma.ad.findUnique.mockResolvedValue(oldAd)
      prisma.category.findUnique.mockResolvedValue(leafCategory)
      categoriesService.getFeatures.mockResolvedValue([{ name: 'capacity', type: 'NUMBER' }])

      await service.setCategoryByAdmin('ad-1', {
        categoryId: 'cat-new',
        features: { capacity: 500, capacity__unit: 'л', ghost_field_from_ui_bug: 'не должно попасть в базу' }
      })

      expect(prisma.ad.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ features: { capacity: 500, capacity__unit: 'л' } })
        })
      )
    })

    it('если features не переданы — реконсилит то, что уже было у объявления, между старой и новой категорией', async () => {
      prisma.ad.findUnique.mockResolvedValue(oldAd)
      prisma.category.findUnique.mockResolvedValue(leafCategory)
      categoriesService.getFeatures.mockImplementation((categoryId: string) =>
        Promise.resolve(
          categoryId === 'cat-old'
            ? [{ name: 'power', type: 'NUMBER' }]
            : [
                { name: 'power', type: 'NUMBER' },
                { name: 'depth', type: 'NUMBER' }
              ]
        )
      )

      await service.setCategoryByAdmin('ad-1', { categoryId: 'cat-new' })

      // "power"/"power__unit" совпадают по имени и типу в обеих категориях —
      // остаются; "old_only_field" (см. oldAd.features) — его нет в новой
      // категории вовсе, отбрасывается.
      expect(prisma.ad.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ features: { power: 95, power__unit: 'кВт' } })
        })
      )
    })
  })

  // ---------------------------------------------------------------------
  // Работа с файлами в S3: порядок «сначала БД — потом удаление файлов»,
  // откат загруженных файлов при сбое записи и защита от чужих ссылок в
  // existingImages (см. AdsService.saveWithImages).
  // ---------------------------------------------------------------------
  describe('фото в S3', () => {
    const OLD_A = 'https://cdn.example/ads/a.jpg'
    const OLD_B = 'https://cdn.example/ads/b.jpg'
    const NEW_URL = 'https://cdn.example/ads/new.jpg'
    const file = { originalname: 'new.jpg', buffer: Buffer.from('x'), mimetype: 'image/jpeg' } as Express.Multer.File

    const existingAd = {
      id: 'ad-1',
      userId: 'user-1',
      status: 'DRAFT',
      images: [OLD_A, OLD_B],
      slug: 'ad-abc',
      categoryPath: ['tehnika']
    }

    beforeEach(() => {
      prisma.ad.delete.mockResolvedValue(existingAd)
      prisma.ad.findFirst.mockResolvedValue(existingAd)
      prisma.ad.update.mockImplementation(({ data }: any) => Promise.resolve({ id: 'ad-1', ...data }))
      prisma.ad.create.mockImplementation(({ data }: any) => Promise.resolve({ id: 'ad-new', ...data }))
      fileService.uploadAdPhoto.mockResolvedValue({ url: NEW_URL, fileId: 'ads/new.jpg' })
    })

    describe('update', () => {
      it('проверяет итоговое число снимков и защищает последний снимок', async () => {
        prisma.ad.findFirst.mockResolvedValue({ ...existingAd, status: 'PUBLISHED' })
        await expect(service.update('ad-1', {}, 'user-1', Array(5).fill(file))).rejects.toThrow(BadRequestException)
        await expect(service.update('ad-1', { existingImages: [] }, 'user-1')).rejects.toThrow('Добавьте хотя бы одно фото')
        expect(fileService.uploadAdPhoto).not.toHaveBeenCalled()
      })

      it('после правки завершённого объявления требует модерацию при повторной публикации', async () => {
        const ad = { ...existingAd, status: 'EXPIRED', title: 'Морковь' }
        prisma.ad.findFirst.mockResolvedValue(ad)
        const saved = await service.update('ad-1', { title: 'Морковь крупная' }, 'user-1')
        prisma.ad.findFirst.mockResolvedValue({ ...ad, ...saved })
        const result = await service.republish('ad-1', 'user-1')
        expect(result.status).toBe('PENDING')
      })
      it('оставляет прежний отвязанный номер при правке текста, но не разрешает заменить его чужим', async () => {
        prisma.ad.findFirst.mockResolvedValue({ ...existingAd, phone: '79000000000' })
        await service.update('ad-1', { title: 'Новое название', phone: '+7 (900) 000-00-00' }, 'user-1')
        expect(prisma.userPhone.findMany).not.toHaveBeenCalled()
        await expect(service.update('ad-1', { phone: '+7 (900) 000-00-01' }, 'user-1')).rejects.toThrow(
          'подтверждённый номер'
        )
        expect(prisma.ad.update).toHaveBeenCalledTimes(1)
      })

      it('явно очищает цену и признак «от», но сохраняет их при отсутствии полей в PATCH', async () => {
        prisma.ad.findFirst.mockResolvedValue({ ...existingAd, price: 100n, priceFrom: true })
        await service.update('ad-1', { title: 'Новое название' }, 'user-1')
        expect(prisma.ad.update.mock.calls[0][0].data).not.toHaveProperty('price')
        expect(prisma.ad.update.mock.calls[0][0].data).not.toHaveProperty('priceFrom')

        await service.update('ad-1', { price: null, priceFrom: true }, 'user-1')
        expect(prisma.ad.update).toHaveBeenLastCalledWith(
          expect.objectContaining({ data: expect.objectContaining({ price: null, priceFrom: false }) })
        )
        await service.update('ad-1', { price: 100.6 }, 'user-1')
        expect(prisma.ad.update).toHaveBeenLastCalledWith(
          expect.objectContaining({ data: expect.objectContaining({ price: 101n, priceFrom: true }) })
        )
      })

      it('удаляет из S3 только убранные фото и только после записи в БД', async () => {
        const order: string[] = []
        prisma.ad.update.mockImplementation(() => {
          order.push('db')
          return Promise.resolve({ id: 'ad-1' })
        })
        prisma.draftPhotoDeletion.createMany.mockImplementation(() => {
          order.push('queue')
          return Promise.resolve()
        })

        await service.update('ad-1', { existingImages: [OLD_A] } as any, 'user-1')

        expect(prisma.ad.update).toHaveBeenCalledWith(
          expect.objectContaining({ data: expect.objectContaining({ images: [OLD_A] }) })
        )
        expect(fileService.deleteFileByUrl).not.toHaveBeenCalled()
        expect(prisma.draftPhotoDeletion.createMany).toHaveBeenCalledWith({ data: [{ url: OLD_B }] })
        expect(order).toEqual(['db', 'queue'])
      })

      describe('точка на карте', () => {
        beforeEach(() => {
          prisma.ad.findFirst.mockResolvedValue({
            ...existingAd,
            address: 'г Москва',
            lat: 55.75,
            lng: 37.61
          })
        })

        it('правка без адреса и координат геокодер не трогает и точку не меняет', async () => {
          await service.update('ad-1', { title: 'Новое название' } as any, 'user-1')

          expect(geocodeService.getCoordsFromAddress).not.toHaveBeenCalled()
          expect(prisma.ad.update.mock.calls[0][0].data).not.toHaveProperty('lat')
        })

        it('новый адрес без координат не наследует старую точку — определяется заново', async () => {
          await service.update('ad-1', { address: 'г Ставрополь' } as any, 'user-1')

          expect(geocodeService.getCoordsFromAddress).toHaveBeenCalledWith('г Ставрополь')
          expect(prisma.ad.update).toHaveBeenCalledWith(
            expect.objectContaining({ data: expect.objectContaining({ lat: 45.04, lng: 41.97 }) })
          )
        })

        it('сохранение формы с 0, 0 исправляет объявление, опубликованное без точки', async () => {
          await service.update('ad-1', { address: 'г Москва', lat: 0, lng: 0 } as any, 'user-1')

          expect(geocodeService.getCoordsFromAddress).toHaveBeenCalledWith('г Москва')
          expect(prisma.ad.update).toHaveBeenCalledWith(
            expect.objectContaining({ data: expect.objectContaining({ lat: 45.04, lng: 41.97 }) })
          )
        })

        it('новый адрес не определился — 400, ничего не пишется', async () => {
          geocodeService.getCoordsFromAddress.mockResolvedValue(null)

          await expect(service.update('ad-1', { address: 'абвгд' } as any, 'user-1')).rejects.toThrow(
            BadRequestException
          )

          expect(prisma.ad.update).not.toHaveBeenCalled()
        })
      })

      it('не трогает фото, если existingImages не передан', async () => {
        await service.update('ad-1', { title: 'Новое название' } as any, 'user-1')

        expect(prisma.ad.update).toHaveBeenCalledWith(
          expect.objectContaining({ data: expect.objectContaining({ images: [OLD_A, OLD_B] }) })
        )
        expect(fileService.deleteFileByUrl).not.toHaveBeenCalled()
      })

      it('при сбое записи в БД оставляет старые фото в S3 и удаляет только что загруженные', async () => {
        prisma.ad.update.mockRejectedValue(new Error('db down'))

        await expect(service.update('ad-1', { existingImages: [OLD_A] } as any, 'user-1', [file])).rejects.toThrow(
          'db down'
        )

        expect(fileService.deleteFileByUrl).toHaveBeenCalledTimes(1)
        expect(fileService.deleteFileByUrl).toHaveBeenCalledWith(NEW_URL)
      })

      it('не загружает файлы и не трогает S3, если телефон некорректен', async () => {
        await expect(
          service.update('ad-1', { phone: 'abc', existingImages: [] } as any, 'user-1', [file])
        ).rejects.toThrow(BadRequestException)

        expect(fileService.uploadAdPhoto).not.toHaveBeenCalled()
        expect(fileService.deleteFileByUrl).not.toHaveBeenCalled()
        expect(prisma.ad.update).not.toHaveBeenCalled()
      })

      it('игнорирует в existingImages ссылки, которые не принадлежат объявлению (чужой файл не удаляется)', async () => {
        const foreign = 'https://cdn.example/ads/someone-elses.jpg'

        await service.update('ad-1', { existingImages: [OLD_A, foreign] } as any, 'user-1')

        expect(prisma.ad.update).toHaveBeenCalledWith(
          expect.objectContaining({ data: expect.objectContaining({ images: [OLD_A] }) })
        )
        expect(fileService.deleteFileByUrl).not.toHaveBeenCalled()
        expect(prisma.draftPhotoDeletion.createMany).toHaveBeenCalledWith({ data: [{ url: OLD_B }] })
        expect(fileService.deleteFileByUrl).not.toHaveBeenCalledWith(foreign)
      })

      it('при конфликте галерей удаляет только новую загрузку и не ставит старые фото в очередь', async () => {
        prisma.ad.update.mockRejectedValueOnce(
          new Prisma.PrismaClientKnownRequestError('Conflict', { code: 'P2025', clientVersion: 'test' })
        )
        await expect(service.update('ad-1', { existingImages: [] }, 'user-1', [file])).rejects.toThrow(ConflictException)
        expect(prisma.draftPhotoDeletion.createMany).not.toHaveBeenCalled()
        expect(fileService.deleteFileByUrl).toHaveBeenCalledWith(NEW_URL)
      })

      it('сбой удаления из S3 не ломает уже сохранённое объявление', async () => {
        fileService.deleteFileByUrl.mockRejectedValue(new Error('s3 down'))

        await expect(service.update('ad-1', { existingImages: [OLD_A] } as any, 'user-1')).resolves.toBeDefined()
      })

      it('если одна из загрузок упала — удаляет уже загруженные файлы и не пишет в БД', async () => {
        fileService.uploadAdPhoto
          .mockResolvedValueOnce({ url: NEW_URL, fileId: 'ads/new.jpg' })
          .mockRejectedValueOnce(new Error('upload failed'))

        await expect(service.update('ad-1', {} as any, 'user-1', [file, file])).rejects.toThrow('upload failed')

        expect(fileService.deleteFileByUrl).toHaveBeenCalledWith(NEW_URL)
        expect(prisma.ad.update).not.toHaveBeenCalled()
      })
    })

    describe('сохранение опубликованного объявления', () => {
      const published = { ...existingAd, status: 'PUBLISHED', price: 100n, priceFrom: false, features: null }

      beforeEach(() => {
        prisma.ad.findFirst.mockResolvedValue(published)
      })

      it('оставляет публикацию без записи в БД при совпадении нормализованных полей', async () => {
        const result = await service.update(
          'ad-1',
          { price: 100.1, priceFrom: false, features: {}, existingImages: [OLD_A, OLD_B] },
          'user-1'
        )
        expect(result).toBe(published)
        expect(prisma.ad.update).not.toHaveBeenCalled()
      })

      it.each([
        { price: 101 },
        { existingImages: [OLD_B, OLD_A] },
        { existingImages: [OLD_A] },
        { title: 'Новое название' }
      ])('отправляет на проверку при изменении %o', async patch => {
        const result = await service.update('ad-1', patch, 'user-1')
        expect(result.status).toBe('PENDING')
      })

      it('отправляет на проверку при загрузке новой фотографии', async () => {
        const result = await service.update('ad-1', {}, 'user-1', [file])
        expect(result.status).toBe('PENDING')
      })
    })

    describe('saveDraft', () => {
      beforeEach(() => {
        categoriesService.getCategoryPath.mockResolvedValue(['tehnika'])
      })

      describe('повтор первого сохранения', () => {
        const key = '8b963244-eebd-4c8b-9d0a-5f026807a375'
        const dto = { categoryId: 'cat-1', title: 'Морковь' }
        const winner = { id: 'ad-1', images: [OLD_A] }

        it('возвращает запись владельца до проверки лимита и загрузки фото', async () => {
          prisma.ad.findUnique.mockResolvedValueOnce(winner)
          await expect(service.saveDraft('user-1', dto, [file], undefined, key)).resolves.toEqual(winner)
          expect(prisma.ad.findUnique).toHaveBeenCalledWith({
            where: { userId_creationId: { userId: 'user-1', creationId: key } }
          })
          expect(prisma.ad.count).not.toHaveBeenCalled()
          expect(fileService.uploadAdPhoto).not.toHaveBeenCalled()
          expect(prisma.ad.create).not.toHaveBeenCalled()
        })

        it('при гонке возвращает победившую запись и удаляет только лишнее фото', async () => {
          prisma.ad.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(winner)
          prisma.ad.create.mockRejectedValueOnce(
            new Prisma.PrismaClientKnownRequestError('Duplicate', { code: 'P2002', clientVersion: 'test' })
          )
          await expect(service.saveDraft('user-1', dto, [file], undefined, key)).resolves.toEqual(winner)
          expect(fileService.deleteFileByUrl).toHaveBeenCalledTimes(1)
          expect(fileService.deleteFileByUrl).toHaveBeenCalledWith(NEW_URL)
        })
      })

      describe('лимит и чужие черновики', () => {
        const dto = { categoryId: 'cat-1', title: 'Т' } as any

        it('новый черновик сверх лимита — 400, фото не загружаются, ничего не создаётся', async () => {
          prisma.ad.count.mockResolvedValue(20)

          await expect(service.saveDraft('user-1', dto, [file])).rejects.toThrow('не более 20 черновиков')

          expect(prisma.ad.count).toHaveBeenCalledWith({ where: { userId: 'user-1', status: 'DRAFT' } })
          expect(fileService.uploadAdPhoto).not.toHaveBeenCalled()
          expect(prisma.ad.create).not.toHaveBeenCalled()
        })

        it('19 черновиков — двадцатый ещё сохраняется', async () => {
          prisma.ad.count.mockResolvedValue(19)

          await service.saveDraft('user-1', dto, [])

          expect(prisma.ad.create).toHaveBeenCalledTimes(1)
        })

        it('правка уже существующего черновика лимит не проверяет: при полном лимите его всё равно можно сохранить', async () => {
          prisma.ad.count.mockResolvedValue(20)
          prisma.ad.findFirst.mockResolvedValue({ ...existingAd, status: 'DRAFT' })

          await service.saveDraft('user-1', dto, [], 'ad-1')

          expect(prisma.ad.count).not.toHaveBeenCalled()
          expect(prisma.ad.update).toHaveBeenCalledTimes(1)
        })

        it('объявление, уходящее в черновики из другого статуса, лимит учитывает', async () => {
          prisma.ad.count.mockResolvedValue(20)
          prisma.ad.findFirst.mockResolvedValue({ ...existingAd, status: 'REJECTED' })

          await expect(service.saveDraft('user-1', dto, [], 'ad-1')).rejects.toThrow('не более 20 черновиков')

          expect(prisma.ad.update).not.toHaveBeenCalled()
        })

        it('«В черновик» (draft) тоже упирается в лимит', async () => {
          prisma.ad.count.mockResolvedValue(20)
          prisma.ad.findFirst.mockResolvedValue({ ...existingAd, status: 'PENDING' })

          await expect(service.draft('ad-1', 'user-1')).rejects.toThrow('не более 20 черновиков')

          expect(prisma.ad.update).not.toHaveBeenCalled()
        })

        it('чужой черновик по id — 404: искать и менять можно только свои', async () => {
          prisma.ad.findFirst.mockResolvedValue(null)

          await expect(service.saveDraft('user-2', dto, [file], 'ad-1')).rejects.toThrow(NotFoundException)

          expect(prisma.ad.findFirst).toHaveBeenCalledWith(
            expect.objectContaining({ where: expect.objectContaining({ id: 'ad-1', userId: 'user-2' }) })
          )
          expect(fileService.uploadAdPhoto).not.toHaveBeenCalled()
          expect(prisma.ad.update).not.toHaveBeenCalled()
        })
      })

      it('при обновлении черновика удаляет убранные фото из S3 после записи в БД', async () => {
        await service.saveDraft('user-1', { existingImages: [OLD_B], categoryId: 'cat-1' } as any, [], 'ad-1')

        expect(prisma.ad.update).toHaveBeenCalledWith(
          expect.objectContaining({ data: expect.objectContaining({ images: [OLD_B] }) })
        )
        expect(prisma.draftPhotoDeletion.createMany).toHaveBeenCalledWith({ data: [{ url: OLD_A }] })
      })

      it('при сбое создания черновика удаляет загруженные файлы', async () => {
        prisma.ad.create.mockRejectedValue(new Error('db down'))

        await expect(service.saveDraft('user-1', { categoryId: 'cat-1', title: 'Т' } as any, [file])).rejects.toThrow(
          'db down'
        )

        expect(fileService.deleteFileByUrl).toHaveBeenCalledWith(NEW_URL)
      })

      it.each([['PUBLISHED'], ['SUSPENDED_OR_UNKNOWN']])(
        'объявление в статусе %s в черновик через сохранение не уходит: 400, ничего не пишется и не загружается',
        async status => {
          prisma.ad.findFirst.mockResolvedValue({ ...existingAd, status })

          await expect(
            service.saveDraft('user-1', { categoryId: 'cat-1', title: 'Т' } as any, [file], 'ad-1')
          ).rejects.toThrow()

          expect(prisma.ad.update).not.toHaveBeenCalled()
          expect(fileService.uploadAdPhoto).not.toHaveBeenCalled()
        }
      )

      it.each([['REJECTED'], ['ARCHIVED'], ['EXPIRED'], ['PENDING'], ['DRAFT']])(
        'из статуса %s черновик сохраняется, архивная дата сбрасывается',
        async status => {
          prisma.ad.findFirst.mockResolvedValue({ ...existingAd, status })

          await service.saveDraft('user-1', { categoryId: 'cat-1', title: 'Т' } as any, [], 'ad-1')

          expect(prisma.ad.update).toHaveBeenCalledWith(
            expect.objectContaining({
              data: expect.objectContaining({ status: 'DRAFT', archivedAt: null, rejectionReason: null })
            })
          )
        }
      )

      it('единица цены не из списка категории: новый черновик не создаётся и фото не грузятся', async () => {
        prisma.category.findUnique.mockResolvedValue({ priceUnits: ['KG'], status: 'ACTIVE', isSelectable: true })

        await expect(
          service.saveDraft('user-1', { categoryId: 'cat-1', title: 'Т', unit: 'HOUR' } as any, [file])
        ).rejects.toThrow(BadRequestException)

        expect(prisma.ad.create).not.toHaveBeenCalled()
        expect(fileService.uploadAdPhoto).not.toHaveBeenCalled()
      })

      it('то же при обновлении черновика: запись не меняется', async () => {
        prisma.category.findUnique.mockResolvedValue({ priceUnits: ['KG'], status: 'ACTIVE', isSelectable: true })

        await expect(
          service.saveDraft('user-1', { categoryId: 'cat-1', title: 'Т', unit: 'HOUR' } as any, [file], 'ad-1')
        ).rejects.toThrow(BadRequestException)

        expect(prisma.ad.update).not.toHaveBeenCalled()
        expect(fileService.uploadAdPhoto).not.toHaveBeenCalled()
      })

      it('сохраняет прежнюю единицу черновика только в исходной категории', async () => {
        prisma.ad.findFirst.mockResolvedValue({ ...existingAd, categoryId: 'cat-1', unit: 'LITER' })
        prisma.category.findUnique.mockResolvedValue({ priceUnits: ['KG'], status: 'ARCHIVED', isSelectable: false })
        const dto = { categoryId: 'cat-1', title: 'Молоко', unit: 'LITER' } as const

        await service.saveDraft('user-1', dto, [], 'ad-1')
        await service.saveDraft('user-1', { ...dto, unit: undefined }, [], 'ad-1')
        expect(prisma.ad.update).toHaveBeenCalledTimes(2)
        expect(prisma.ad.update).toHaveBeenLastCalledWith(
          expect.objectContaining({ data: expect.objectContaining({ unit: 'LITER' }) })
        )
        await expect(service.saveDraft('user-1', { ...dto, categoryId: 'cat-2' }, [], 'ad-1')).rejects.toThrow(
          BadRequestException
        )
        expect(prisma.ad.update).toHaveBeenCalledTimes(2)
      })

      it('без прежней и явной единицы проверяется единица по умолчанию', async () => {
        prisma.category.findUnique.mockResolvedValue({ priceUnits: ['KG'], status: 'ACTIVE', isSelectable: true })

        await expect(
          service.saveDraft('user-1', { categoryId: 'cat-1', title: 'Т' } as any, [], 'ad-1')
        ).rejects.toThrow(BadRequestException)

        expect(prisma.ad.update).not.toHaveBeenCalled()
      })

      describe('неполный черновик', () => {
        const minimal = { categoryId: 'cat-1', title: 'Морковь' } as any

        it('создаётся только с названием и категорией: пустые поля, номер из профиля', async () => {
          await service.saveDraft('user-1', minimal, [])

          expect(prisma.ad.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
              title: 'Морковь',
              description: '',
              address: '',
              phone: '79991234567',
              lat: 0,
              lng: 0,
              price: null,
              unit: 'ITEM',
              region: null,
              features: {},
              status: 'DRAFT',
              userId: 'user-1'
            })
          })
        })

        it('без номера в запросе и в профиле черновик всё равно сохраняется', async () => {
          prisma.userPhone.findMany.mockResolvedValue([])

          await service.saveDraft('user-1', minimal, [])

          expect(prisma.ad.create).toHaveBeenCalledWith({ data: expect.objectContaining({ phone: '' }) })
        })

        it('проверяет номер черновика без загрузки всего профиля', async () => {
          await service.saveDraft('user-1', { ...minimal, phone: '+7 (999) 123-45-67' }, [])

          expect(userService.findById).not.toHaveBeenCalled()
          expect(prisma.userPhone.findMany).toHaveBeenCalledWith(
            expect.objectContaining({ where: { userId: 'user-1', isVerified: true } })
          )
          expect(prisma.ad.create).toHaveBeenCalledWith({ data: expect.objectContaining({ phone: '79991234567' }) })

          await expect(service.saveDraft('user-1', { ...minimal, phone: '+7' }, [])).rejects.toThrow(
            BadRequestException
          )
        })

        it('сохранение пишет черновик целиком: стёртые клиентом поля очищаются, а не остаются прежними', async () => {
          await service.saveDraft('user-1', { ...minimal, price: 20, region: 'Ставрополь' }, [], 'ad-1')
          await service.saveDraft('user-1', minimal, [], 'ad-1')

          expect(prisma.ad.update).toHaveBeenLastCalledWith({
            where: { id: 'ad-1', status: 'DRAFT', updatedAt: undefined, images: { equals: existingAd.images } },
            data: expect.objectContaining({ price: null, region: null, description: '', address: '' })
          })
        })

        it('цена и точка, если присланы, сохраняются', async () => {
          await service.saveDraft('user-1', { ...minimal, price: 20.4, lat: 45.04, lng: 41.97 }, [])

          expect(prisma.ad.create).toHaveBeenCalledWith({
            data: expect.objectContaining({ price: 20n, lat: 45.04, lng: 41.97 })
          })
        })
      })

      it('подходящая единица принимается', async () => {
        prisma.category.findUnique.mockResolvedValue({
          priceUnits: ['KG', 'TON'],
          status: 'ACTIVE',
          isSelectable: true
        })

        await service.saveDraft('user-1', { categoryId: 'cat-1', title: 'Т', unit: 'TON' } as any, [])

        expect(prisma.ad.create).toHaveBeenCalledTimes(1)
      })
    })

    describe('create', () => {
      beforeEach(() => {
        userService.findById.mockResolvedValue({
          phones: [{ phone: '79991234567', isPrimary: true, isVerified: true }]
        })
        prisma.category.findUnique.mockResolvedValue({ priceUnits: [], status: 'ACTIVE', isSelectable: true })
      })

      const dto = {
        title: 'Трактор',
        categoryId: 'cat-1',
        phone: '79991234567',
        description: 'Трактор с навесным оборудованием',
        address: 'Москва',
        lat: 0,
        lng: 0
      }

      it('не создаёт объявление без загруженных фото', async () => {
        await expect(service.create(dto, 'user-1', [])).rejects.toThrow('Добавьте хотя бы одно фото')
        expect(prisma.ad.create).not.toHaveBeenCalled()
      })

      it('повтор публикации возвращает первое объявление, новый ключ создаёт другое', async () => {
        const key = '8b963244-eebd-4c8b-9d0a-5f026807a375'
        const nextKey = '1c42667a-b60c-4c5c-937e-38a3a2eefbaf'
        prisma.ad.findUnique.mockResolvedValueOnce(null)
        const first = await service.create(dto, 'user-1', [file], undefined, key)
        prisma.ad.findUnique.mockResolvedValueOnce(first).mockResolvedValueOnce(null)
        await expect(service.create(dto, 'user-1', [file], undefined, key)).resolves.toEqual(first)
        await service.create(dto, 'user-1', [file], undefined, nextKey)
        expect(prisma.ad.create).toHaveBeenCalledTimes(2)
        expect(prisma.ad.create).toHaveBeenNthCalledWith(1, { data: expect.objectContaining({ creationId: key }) })
        expect(prisma.ad.create).toHaveBeenNthCalledWith(2, { data: expect.objectContaining({ creationId: nextKey }) })
      })

      it('не принимает неподтверждённый или чужой номер', async () => {
        userService.findById.mockResolvedValue({ phones: [{ phone: dto.phone, isVerified: false }] })
        await expect(service.create(dto, 'user-1', [file])).rejects.toThrow('подтверждённый номер')
        await expect(service.create({ ...dto, phone: '79000000000' }, 'user-1', [file])).rejects.toThrow(
          'подтверждённый номер'
        )
        expect(prisma.ad.create).not.toHaveBeenCalled()
      })

      it('один запрос номеров на партию, новая проверка при отправке', async () => {
        const prepare = service.createAdPreparer('user-1')
        const foreign = { ...dto, phone: '79000000000' }
        const results = await Promise.allSettled(Array.from({ length: 20 }, () => prepare(foreign)))
        expect(
          results.every(result => result.status === 'rejected' && result.reason instanceof BadRequestException)
        ).toBe(true)
        expect(prisma.userPhone.findMany).toHaveBeenCalledTimes(1)
        await expect(service.createAdPreparer('user-1')(foreign)).rejects.toThrow('подтверждённый номер')
        expect(prisma.userPhone.findMany).toHaveBeenCalledTimes(2)
      })

      it('не создаёт объявление в скрытой или недоступной категории', async () => {
        prisma.category.findUnique.mockResolvedValue({ priceUnits: ['ITEM'], status: 'HIDDEN', isSelectable: false })
        await expect(
          service.create(
            {
              title: 'Трактор',
              description: 'Описание',
              address: 'Москва',
              lat: 55.75,
              lng: 37.61,
              categoryId: 'cat-1'
            },
            'user-1',
            [file]
          )
        ).rejects.toThrow(BadRequestException)
        expect(prisma.ad.create).not.toHaveBeenCalled()
        expect(fileService.uploadAdPhoto).not.toHaveBeenCalled()
      })

      it('не принимает готовые ссылки из existingImages — у нового объявления только загруженные файлы', async () => {
        await service.create({ ...dto, existingImages: ['https://cdn.example/ads/foreign.jpg'] }, 'user-1', [file])

        expect(prisma.ad.create).toHaveBeenCalledWith(
          expect.objectContaining({ data: expect.objectContaining({ images: [NEW_URL] }) })
        )
      })

      describe('точка на карте', () => {
        const withAddress = { ...dto, address: 'г Ставрополь, ул Ленина, 1' }

        it('координаты из формы принимаются как есть, геокодер не нужен', async () => {
          await service.create({ ...withAddress, lat: 55.75, lng: 37.61 }, 'user-1', [file])

          expect(geocodeService.getCoordsFromAddress).not.toHaveBeenCalled()
          expect(prisma.ad.create).toHaveBeenCalledWith(
            expect.objectContaining({ data: expect.objectContaining({ lat: 55.75, lng: 37.61 }) })
          )
        })

        it('форма прислала 0, 0 — координаты определяются по адресу', async () => {
          await service.create({ ...withAddress, lat: 0, lng: 0 }, 'user-1', [file])

          expect(geocodeService.getCoordsFromAddress).toHaveBeenCalledWith('г Ставрополь, ул Ленина, 1')
          expect(prisma.ad.create).toHaveBeenCalledWith(
            expect.objectContaining({ data: expect.objectContaining({ lat: 45.04, lng: 41.97 }) })
          )
        })

        it('адрес не определился — 400, фото не загружаются и объявление не создаётся', async () => {
          geocodeService.getCoordsFromAddress.mockResolvedValue(null)

          await expect(service.create({ ...withAddress, lat: 0, lng: 0 }, 'user-1', [file])).rejects.toThrow(
            'Выберите адрес из списка подсказок'
          )

          expect(fileService.uploadAdPhoto).not.toHaveBeenCalled()
          expect(prisma.ad.create).not.toHaveBeenCalled()
        })
      })

      it('при сбое записи в БД удаляет загруженные файлы', async () => {
        prisma.ad.create.mockRejectedValue(new Error('db down'))

        await expect(service.create(dto, 'user-1', [file])).rejects.toThrow('db down')

        expect(fileService.deleteFileByUrl).toHaveBeenCalledWith(NEW_URL)
      })

      it('не загружает файлы, если единица цены не подходит категории', async () => {
        prisma.category.findUnique.mockResolvedValue({ priceUnits: ['KG'], status: 'ACTIVE', isSelectable: true })

        await expect(service.create({ ...dto, unit: 'HOUR' }, 'user-1', [file])).rejects.toThrow(BadRequestException)

        expect(fileService.uploadAdPhoto).not.toHaveBeenCalled()
      })
    })

    describe('remove / removeByAdmin', () => {
      it.each(['PUBLISHED', 'PENDING'])(
        'remove: объявление в статусе %s нельзя удалить напрямую — ничего не удаляется',
        async status => {
          prisma.ad.findFirst.mockResolvedValue({ ...existingAd, status })

          await expect(service.remove('ad-1', 'user-1')).rejects.toThrow(ConflictException)

          expect(prisma.ad.delete).not.toHaveBeenCalled()
          expect(fileService.deleteFileByUrl).not.toHaveBeenCalled()
        }
      )

      it.each(['DRAFT', 'REJECTED', 'ARCHIVED', 'EXPIRED'])(
        'remove: объявление в статусе %s удаляется',
        async status => {
          prisma.ad.findFirst.mockResolvedValue({ ...existingAd, status })

          await expect(service.remove('ad-1', 'user-1')).resolves.toEqual({ success: true })

          expect(prisma.ad.delete).toHaveBeenCalledWith({ where: { id: 'ad-1' } })
        }
      )

      it('removeByAdmin: админ может удалить и опубликованное объявление', async () => {
        prisma.ad.findUnique.mockResolvedValue({ ...existingAd, status: 'PUBLISHED' })

        await expect(service.removeByAdmin('ad-1')).resolves.toEqual({ success: true })

        expect(prisma.ad.delete).toHaveBeenCalledWith({ where: { id: 'ad-1' } })
      })

      it('remove: сначала удаляет запись, затем все фото объявления из S3', async () => {
        const order: string[] = []
        prisma.ad.delete.mockImplementation(() => {
          order.push('db')
          return Promise.resolve(existingAd)
        })
        prisma.draftPhotoDeletion.createMany.mockImplementation(({ data }: { data: { url: string }[] }) => {
          order.push(...data.map(item => item.url))
          return Promise.resolve()
        })

        await expect(service.remove('ad-1', 'user-1')).resolves.toEqual({ success: true })

        expect(order).toEqual(['db', OLD_A, OLD_B])
      })

      it('remove: если БД отказала — фото остаются в S3', async () => {
        prisma.ad.delete.mockRejectedValue(new Error('db down'))

        await expect(service.remove('ad-1', 'user-1')).rejects.toThrow('db down')

        expect(fileService.deleteFileByUrl).not.toHaveBeenCalled()
      })

      it('remove: сбой удаления файла не мешает успешному удалению объявления', async () => {
        fileService.deleteFileByUrl.mockRejectedValue(new Error('s3 down'))

        await expect(service.remove('ad-1', 'user-1')).resolves.toEqual({ success: true })
      })

      it('removeByAdmin: удаляет запись и все фото', async () => {
        prisma.ad.findUnique.mockResolvedValue(existingAd)

        await expect(service.removeByAdmin('ad-1')).resolves.toEqual({ success: true })

        expect(prisma.ad.delete).toHaveBeenCalledWith({ where: { id: 'ad-1' } })
        expect(prisma.draftPhotoDeletion.createMany).toHaveBeenCalledWith({ data: [{ url: OLD_A }, { url: OLD_B }] })
      })

      it.each([['adBump'], ['adServicePurchase']])(
        'remove: пока можно оплатить платёж (%s), объявление не удаляется и фото остаются',
        async model => {
          prisma[model].count.mockResolvedValue(1)

          await expect(service.remove('ad-1', 'user-1')).rejects.toThrow(ConflictException)

          expect(prisma.ad.delete).not.toHaveBeenCalled()
          expect(fileService.deleteFileByUrl).not.toHaveBeenCalled()
        }
      )

      it('removeByAdmin: незавершённая оплата блокирует и удаление админом', async () => {
        prisma.ad.findUnique.mockResolvedValue({ ...existingAd, status: 'PUBLISHED' })
        prisma.adBump.count.mockResolvedValue(1)

        await expect(service.removeByAdmin('ad-1')).rejects.toThrow(ConflictException)

        expect(prisma.ad.delete).not.toHaveBeenCalled()
      })

      it('remove: учитывает только недавние неоплаченные платежи с id в ЮKassa', async () => {
        await service.remove('ad-1', 'user-1')

        const expected = {
          adId: 'ad-1',
          status: 'PENDING',
          yookassaPaymentId: { not: null },
          createdAt: { gt: expect.any(Date) }
        }
        expect(prisma.adBump.count).toHaveBeenCalledWith({ where: expected })
        expect(prisma.adServicePurchase.count).toHaveBeenCalledWith({ where: expected })
      })

      it('removeByAdmin: несуществующее объявление — 404 и никаких удалений', async () => {
        prisma.ad.findUnique.mockResolvedValue(null)

        await expect(service.removeByAdmin('ad-x')).rejects.toThrow(NotFoundException)

        expect(prisma.ad.delete).not.toHaveBeenCalled()
        expect(fileService.deleteFileByUrl).not.toHaveBeenCalled()
      })
    })
  })

  describe('findAll (публичный каталог)', () => {
    beforeEach(() => {
      prisma.$queryRaw = jest
        .fn()
        .mockResolvedValueOnce([{ count: BigInt(1) }])
        .mockResolvedValueOnce([{ id: 'ad-1', distance_km: null }])
      prisma.ad.findMany.mockResolvedValue([{ id: 'ad-1', title: 'Трактор', favorites: [] }])
    })

    it('повторяет поиск по опечаткам только при пустой выдаче и сохраняет ограничение категории', async () => {
      prisma.$queryRaw = jest
        .fn()
        .mockResolvedValueOnce([{ count: 0n }])
        .mockResolvedValueOnce([{ id: 'ad-1', distance_km: null, total: 1n }])
      await service.findAll({ search: 'картофль', categoryId: 'cat_1gs2dw7' })
      const queries = prisma.$queryRaw.mock.calls.map(call => call[0] as { sql: string; values: unknown[] })
      expect(queries).toHaveLength(2)
      expect(queries[0].sql).toContain('plainto_tsquery')
      expect(queries[1].sql).not.toContain('plainto_tsquery')
      expect(queries[1].sql).toContain('ads.title ~*')
      expect(queries[1].sql).toContain('COUNT(*) OVER() AS total')
      for (const query of queries) expect(query.values).toContain('cat_1gs2dw7')
    })

    it('сохраняет количество при пустой странице резервного поиска', async () => {
      prisma.$queryRaw
        .mockReset()
        .mockResolvedValueOnce([{ count: 0n }])
        .mockResolvedValueOnce([{ count: 3n }])
      const result = await service.findAll({ search: 'картофль', page: 2 })
      expect(result.total).toBe(3)
      expect(result.items).toEqual([])
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(2)
    })

    it('не меняет поиск при переходе за последнюю страницу', async () => {
      const result = await service.findAll({ search: 'удобрениями', page: 2 })
      expect(result.total).toBe(1)
      expect(result.items).toEqual([])
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1)
    })

    it('для поиска с условием продажи проверяет товар в заголовке или категории', async () => {
      prisma.$queryRaw.mockReset().mockResolvedValueOnce([{ id: 'ad-1', distance_km: null, total: 1n }])
      await service.findAll({ search: 'оптом картофель' })
      for (const call of prisma.$queryRaw.mock.calls) {
        const query = call[0] as { sql: string; values: unknown[] }
        expect(query.sql).toContain('c.id = ads.category_id AND c.name ~*')
        expect(query.sql).not.toContain('lower(ads.description) %')
        const productPatterns = query.values.filter(value => value === synonymsFor('картофель')?.pattern)
        expect(productPatterns.length).toBeGreaterThanOrEqual(3)
        expect(query.values.filter(value => value === '%оптом%')).toHaveLength(2)
      }
    })

    it('ищет проценты и подчёркивания буквально', async () => {
      await service.findAll({ search: '20% а_б' })
      const query = prisma.$queryRaw.mock.calls[0][0] as { values: unknown[] }
      expect(query.values).toEqual(expect.arrayContaining(['%20\\%%', '%а\\_б%']))
    })

    it('при поиске сначала учитывает целые слова заголовка и экранирует спецсимволы', async () => {
      prisma.$queryRaw.mockReset().mockResolvedValueOnce([{ id: 'ad-1', distance_km: null, total: 1n }])
      await service.findAll({ search: 'Картофель МТЗ.82' })
      const query = prisma.$queryRaw.mock.calls[0][0] as { sql: string; values: unknown[] }
      expect(query.values).toEqual(expect.arrayContaining(['\\yкартофель\\y', '\\yмтз\\.82\\y']))
      expect(query.sql.indexOf('lower(ads.title) ~')).toBeGreaterThan(query.sql.indexOf('ORDER BY'))
      expect(query.sql.indexOf('lower(ads.title) ~')).toBeLessThan(query.sql.indexOf('similarity(lower(ads.title)'))
    })

    it('лента по умолчанию сортируется по индексируемой колонке sort_at, при равенстве — по id', async () => {
      await service.findAll({} as never)

      const idsQuery = prisma.$queryRaw.mock.calls[1][0] as { sql: string }
      expect(idsQuery.sql).toContain('ORDER BY ads.sort_at DESC, ads.id DESC')
    })

    it.each([
      [VatFilter.INCLUDED, true],
      [VatFilter.EXCLUDED, false]
    ])('фильтрует НДС %s в подсчёте и выдаче', async (vat, included) => {
      await service.findAll({ vat })

      for (const call of prisma.$queryRaw.mock.calls) {
        const query = call[0] as { sql: string; values: unknown[] }
        expect(query.sql).toContain('ads.vat_included = ?')
        expect(query.values).toContain(included)
      }
    })

    it('при выборе обоих вариантов НДС показывает только явно указанный НДС', async () => {
      await service.findAll({ vat: VatFilter.SPECIFIED })

      for (const call of prisma.$queryRaw.mock.calls) {
        expect((call[0] as { sql: string }).sql).toContain('ads.vat_included IS NOT NULL')
      }
    })

    it('без фильтра НДС не исключает старые объявления', async () => {
      await service.findAll({})

      for (const call of prisma.$queryRaw.mock.calls) {
        expect((call[0] as { sql: string }).sql).not.toContain('ads.vat_included')
      }
    })

    it('телефон продавца не запрашивается из базы и не попадает в выдачу', async () => {
      const result = await service.findAll({} as never)

      expect(prisma.ad.findMany).toHaveBeenCalledWith(expect.objectContaining({ omit: { phone: true } }))
      expect(result.items).toHaveLength(1)
      expect(result.items[0]).not.toHaveProperty('phone')
    })
  })

  describe('findOne', () => {
    const now = Date.now()

    it('отдаёт публичное объявление без телефона и с плоским adsCount продавца', async () => {
      prisma.ad.findUnique.mockResolvedValue({
        id: 'ad-1',
        userId: 'user-1',
        status: 'PUBLISHED',
        expiresAt: new Date(now + 86_400_000),
        phone: '79990001122',
        user: { id: 'user-1', displayName: 'Адам', _count: { ads: 2 } }
      })

      const result = await service.findOne('ad-1')

      expect(result).not.toHaveProperty('phone')
      expect(result.user).toEqual({ id: 'user-1', displayName: 'Адам', adsCount: 2 })
    })

    describe('рейтинг продавца', () => {
      const publishedAd = (seller: object) => ({
        id: 'ad-1',
        userId: 'user-1',
        status: 'PUBLISHED',
        expiresAt: new Date(now + 86_400_000),
        phone: '79990001122',
        user: { id: 'user-1', displayName: 'Адам', _count: { ads: 2 }, ...seller }
      })

      it('пока рейтинги выключены, в ответе нет ни rating, ни сырых полей', async () => {
        prisma.ad.findUnique.mockResolvedValue(publishedAd({ ratingAverage: 4.5, ratingCount: 7 }))

        const { user } = await service.findOne('ad-1')

        expect(user).toEqual({ id: 'user-1', displayName: 'Адам', adsCount: 2 })
      })

      it('при включённых рейтингах отдаёт rating с порогом показа вместо сырых полей', async () => {
        siteSettingsService.getFlags.mockResolvedValue({ sellerRatings: true })
        prisma.ad.findUnique.mockResolvedValue(publishedAd({ ratingAverage: 4.5, ratingCount: 7 }))

        const { user } = await service.findOne('ad-1')

        expect(user).toEqual({ id: 'user-1', displayName: 'Адам', adsCount: 2, rating: { average: 4.5, count: 7 } })
      })

      it('без отзывов среднего нет — «Пока нет оценок»', async () => {
        siteSettingsService.getFlags.mockResolvedValue({ sellerRatings: true })
        prisma.ad.findUnique.mockResolvedValue(publishedAd({ ratingAverage: null, ratingCount: 0 }))

        const { user } = await service.findOne('ad-1')

        expect(user.rating).toEqual({ average: null, count: 0 })
      })
    })

    it.each(['DRAFT', 'PENDING', 'REJECTED', 'ARCHIVED', 'EXPIRED'])(
      'объявление в статусе %s публично недоступно — 404',
      async status => {
        prisma.ad.findUnique.mockResolvedValue({
          id: 'ad-1',
          userId: 'user-1',
          status,
          expiresAt: new Date(now + 86_400_000),
          user: { id: 'user-1', _count: { ads: 0 } }
        })

        await expect(service.findOne('ad-1')).rejects.toThrow(NotFoundException)
      }
    )
  })

  describe('getPhone', () => {
    const publishedAd = (overrides: Record<string, unknown> = {}) => ({
      phone: '79990001122',
      status: 'PUBLISHED',
      expiresAt: new Date(Date.now() + 86_400_000),
      userId: 'seller-1',
      ...overrides
    })

    it('отдаёт номер и записывает контакт: кто, чей номер и по какому объявлению', async () => {
      prisma.ad.findUnique.mockResolvedValue(publishedAd())

      await expect(service.getPhone('ad-1', 'buyer-1', 'user:buyer-1')).resolves.toEqual({ phone: '79990001122' })

      expect(prisma.adPhoneReveal.createMany).toHaveBeenCalledWith({
        data: [{ userId: 'buyer-1', sellerId: 'seller-1', adId: 'ad-1' }],
        skipDuplicates: true
      })
    })

    it('свой номер владелец видит всегда, но в журнал контактов он не попадает', async () => {
      prisma.ad.findUnique.mockResolvedValue(publishedAd({ status: 'ARCHIVED' }))

      await expect(service.getPhone('ad-1', 'seller-1', 'user:seller-1')).resolves.toEqual({ phone: '79990001122' })

      expect(prisma.adPhoneReveal.createMany).not.toHaveBeenCalled()
    })

    it('сбой записи контакта не лишает покупателя номера', async () => {
      prisma.ad.findUnique.mockResolvedValue(publishedAd())
      prisma.adPhoneReveal.createMany.mockRejectedValue(new Error('db down'))
      const loggerError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)

      await expect(service.getPhone('ad-1', 'buyer-1', 'user:buyer-1')).resolves.toEqual({ phone: '79990001122' })
      expect(loggerError).toHaveBeenCalledTimes(1)

      loggerError.mockRestore()
    })

    it.each([
      ['объявления нет', null],
      ['объявление не опубликовано', publishedAd({ status: 'ARCHIVED' })],
      ['срок объявления истёк', publishedAd({ expiresAt: new Date(Date.now() - 1000) })]
    ])('%s — 404, контакт не пишется', async (_name, ad) => {
      prisma.ad.findUnique.mockResolvedValue(ad)

      await expect(service.getPhone('ad-1', 'buyer-1', 'user:buyer-1')).rejects.toThrow(NotFoundException)
      expect(prisma.adPhoneReveal.createMany).not.toHaveBeenCalled()
    })

    it('у объявления без телефона — 404, контакт не пишется', async () => {
      prisma.ad.findUnique.mockResolvedValue(publishedAd({ phone: null }))

      await expect(service.getPhone('ad-1', 'buyer-1', 'user:buyer-1')).rejects.toThrow(NotFoundException)
      expect(prisma.adPhoneReveal.createMany).not.toHaveBeenCalled()
    })
  })

  describe('findOneForOwner', () => {
    const rawAd = {
      images: ['a.jpg', 'b.jpg'],
      id: 'ad-1',
      userId: 'user-1',
      status: 'ARCHIVED',
      phone: '79990001122',
      category: { id: 'cat-1' },
      user: { id: 'user-1', displayName: 'Адам', premiumUntil: null, _count: { ads: 3 } }
    }

    it('блокирует сохранение из старой вкладки после изменения порядка фото', async () => {
      prisma.ad.findFirst.mockResolvedValue(rawAd)
      const { galleryVersion } = await service.findOneForOwner('ad-1', 'user-1')
      prisma.ad.findFirst.mockResolvedValue({ ...rawAd, images: ['b.jpg', 'a.jpg'] })
      await expect(service.update('ad-1', { galleryVersion, price: 99 }, 'user-1')).rejects.toThrow(ConflictException)
      await expect(
        service.saveDraft('user-1', { title: 'Тест', categoryId: 'cat-1', galleryVersion }, [], 'ad-1')
      ).rejects.toThrow(ConflictException)
      expect(prisma.ad.update).not.toHaveBeenCalled()
      expect(prisma.draftPhotoDeletion.createMany).not.toHaveBeenCalled()
    })

    it('отдаёт объявление владельца в любом статусе вместе с продавцом и плоским adsCount', async () => {
      prisma.ad.findFirst.mockResolvedValue(rawAd)

      const result = await service.findOneForOwner('ad-1', 'user-1')

      expect(prisma.ad.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'ad-1', userId: 'user-1' } })
      )
      expect(result.status).toBe('ARCHIVED')
      expect(result.phone).toBe('79990001122')
      expect(result.user).toEqual({ id: 'user-1', displayName: 'Адам', premiumUntil: null, adsCount: 3 })
      expect(result.user).not.toHaveProperty('_count')
    })

    it('считает adsCount только по другим опубликованным непросроченным объявлениям', async () => {
      prisma.ad.findFirst.mockResolvedValue(rawAd)

      await service.findOneForOwner('ad-1', 'user-1')

      const { include } = prisma.ad.findFirst.mock.calls[0][0]

      expect(include.user.select._count.select.ads.where).toEqual({
        status: 'PUBLISHED',
        OR: [{ expiresAt: null }, { expiresAt: { gt: expect.any(Date) } }],
        id: { not: 'ad-1' }
      })
    })

    it('чужое или несуществующее объявление — 404', async () => {
      prisma.ad.findFirst.mockResolvedValue(null)

      await expect(service.findOneForOwner('ad-1', 'someone-else')).rejects.toThrow(NotFoundException)
    })
  })

  describe('findMyAds', () => {
    it('фильтрует по нескольким статусам сразу', async () => {
      prisma.ad.findMany.mockResolvedValue([])

      await service.findMyAds('user-1', { page: 2, limit: 10, status: ['PUBLISHED', 'PENDING'] } as any)

      expect(prisma.ad.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'user-1', status: { in: ['PUBLISHED', 'PENDING'] } },
          skip: 10,
          take: 10
        })
      )
    })

    it('без статуса отдаёт объявления во всех статусах', async () => {
      prisma.ad.findMany.mockResolvedValue([])

      await service.findMyAds('user-1', {} as any)

      expect(prisma.ad.findMany.mock.calls[0][0].where).toEqual({ userId: 'user-1' })
    })
  })

  describe('getMyAdsStatusCounts', () => {
    it('считает объявления по статусам, отсутствующие статусы — нулём', async () => {
      prisma.ad.groupBy.mockResolvedValue([
        { status: 'PUBLISHED', _count: { _all: 3 } },
        { status: 'DRAFT', _count: { _all: 1 } }
      ])

      const counts = await service.getMyAdsStatusCounts('user-1')

      expect(prisma.ad.groupBy).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'user-1' } }))
      expect(counts).toEqual({
        DRAFT: 1,
        PENDING: 0,
        PUBLISHED: 3,
        REJECTED: 0,
        ARCHIVED: 0,
        EXPIRED: 0,
        SUSPENDED: 0
      })
    })
  })

  // Приостановленное по жалобам объявление остаётся как есть до решения
  // модератора: владелец не может ни переписать, ни снять, ни удалить его.
  describe('отправка черновика на модерацию (activate)', () => {
    const complete = {
      images: ['photo.jpg'],
      id: 'ad1',
      userId: 'owner',
      status: 'DRAFT',
      title: 'Морковь',
      description: 'Морковь урожай 2026 года',
      address: 'г Ставрополь, ул Ленина, 1',
      lat: 45.04,
      lng: 41.97,
      phone: '79991234567'
    }

    beforeEach(() => {
      prisma.ad.update.mockResolvedValue({ id: 'ad1' })
    })

    it.each([
      ['PUBLISHED', 'PUBLISHED'],
      ['PENDING', 'PENDING']
    ])('после архивации %s возвращает объявление в %s', async (status, expected) => {
      prisma.ad.findFirst.mockResolvedValue({ ...complete, status })
      await service.archive('ad1', 'owner')
      const archived = prisma.ad.update.mock.calls[0][0].data
      expect(archived.restoreApproved).toBe(status === 'PUBLISHED')
      prisma.ad.findFirst.mockResolvedValue({ ...complete, ...archived })
      await service.activate('ad1', 'owner')
      expect(prisma.ad.update.mock.calls[1][0].data).toMatchObject({ status: expected, archivedAt: null })
    })

    it('правка в архиве отменяет возврат без проверки', async () => {
      prisma.ad.findFirst.mockResolvedValue({ ...complete, status: 'ARCHIVED', restoreApproved: true, images: [] })
      await service.update('ad1', { title: 'Новый заголовок' }, 'owner')
      expect(prisma.ad.update.mock.calls[0][0].data.restoreApproved).toBe(false)
    })

    it('не отправляет черновик с отвязанным номером', async () => {
      prisma.ad.findFirst.mockResolvedValue(complete)
      prisma.userPhone.findMany.mockResolvedValue([])
      await expect(service.activate('ad1', 'owner')).rejects.toThrow('подтверждённый номер')
      expect(prisma.ad.update).not.toHaveBeenCalled()
    })

    it('не публикует черновик без фотографий', async () => {
      prisma.ad.findFirst.mockResolvedValue({ ...complete, images: [] })
      await expect(service.activate('ad1', 'owner')).rejects.toThrow('Добавьте хотя бы одно фото')
      expect(prisma.ad.update).not.toHaveBeenCalled()
    })

    it('заполненный черновик уходит на модерацию', async () => {
      prisma.ad.findFirst.mockResolvedValue(complete)

      await service.activate('ad1', 'owner')

      expect(prisma.ad.update).toHaveBeenCalledWith({
        where: { id: 'ad1' },
        data: { status: 'PENDING', archivedAt: null }
      })
    })

    it('у черновика нет точки — определяется по адресу до отправки на модерацию', async () => {
      prisma.ad.findFirst.mockResolvedValue({ ...complete, lat: 0, lng: 0 })

      await service.activate('ad1', 'owner')

      expect(geocodeService.getCoordsFromAddress).toHaveBeenCalledWith('г Ставрополь, ул Ленина, 1')
      expect(prisma.ad.update).toHaveBeenCalledWith({
        where: { id: 'ad1' },
        data: { status: 'PENDING', archivedAt: null, lat: 45.04, lng: 41.97 }
      })
    })

    it('адрес черновика не определился — 400, статус не меняется', async () => {
      geocodeService.getCoordsFromAddress.mockResolvedValue(null)
      prisma.ad.findFirst.mockResolvedValue({ ...complete, lat: 0, lng: 0 })

      await expect(service.activate('ad1', 'owner')).rejects.toThrow('Выберите адрес из списка подсказок')

      expect(prisma.ad.update).not.toHaveBeenCalled()
    })

    it('у черновика есть точка — геокодер не нужен', async () => {
      prisma.ad.findFirst.mockResolvedValue(complete)

      await service.activate('ad1', 'owner')

      expect(geocodeService.getCoordsFromAddress).not.toHaveBeenCalled()
    })

    it('неполный черновик — 400 со списком недостающего, статус не меняется', async () => {
      prisma.ad.findFirst.mockResolvedValue({ ...complete, description: 'коротко', address: '', phone: '' })

      await expect(service.activate('ad1', 'owner')).rejects.toThrow('Чтобы опубликовать, заполните: описание, адрес')

      expect(prisma.ad.update).not.toHaveBeenCalled()
    })

    it('архивное объявление проверке полноты не подвергается — оно уже проходило форму целиком', async () => {
      prisma.ad.findFirst.mockResolvedValue({ ...complete, status: 'ARCHIVED', description: '' })

      await service.activate('ad1', 'owner')

      expect(prisma.ad.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: 'PENDING' }) })
      )
    })
  })

  describe('повторная публикация (republish)', () => {
    beforeEach(() => {
      prisma.ad.update.mockResolvedValue({ id: 'ad1' })
    })

    it('истёкшее объявление без правок публикуется сразу', async () => {
      prisma.ad.findFirst.mockResolvedValue({ id: 'ad1', userId: 'owner', status: 'EXPIRED', title: 'Морковь' })

      await service.republish('ad1', 'owner')

      expect(prisma.ad.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: 'PUBLISHED' }) })
      )
    })

    it('очистка цены, НДС и телефона при повторной публикации сохраняется и отправляет на модерацию', async () => {
      prisma.ad.findFirst.mockResolvedValue({
        id: 'ad1',
        userId: 'owner',
        status: 'EXPIRED',
        price: 100n,
        priceFrom: true,
        vatIncluded: true,
        phone: '79990001122'
      })

      await service.republish('ad1', 'owner', { price: null, priceFrom: true, vatIncluded: null, phone: '' })
      expect(prisma.ad.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: 'PENDING',
            price: null,
            priceFrom: false,
            vatIncluded: null,
            phone: ''
          })
        })
      )
    })

    it('истёкшее объявление с изменённым названием уходит на модерацию', async () => {
      prisma.ad.findFirst.mockResolvedValue({ id: 'ad1', userId: 'owner', status: 'EXPIRED', title: 'Морковь' })

      await service.republish('ad1', 'owner', { title: 'Морковь крупная' } as never)

      expect(prisma.ad.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: 'PENDING' }) })
      )
    })

    it.each(['DRAFT', 'PENDING', 'REJECTED', 'PUBLISHED', 'ARCHIVED'])(
      'объявление в статусе %s публиковать в обход модерации нельзя — 400, ничего не пишется',
      async status => {
        prisma.ad.findFirst.mockResolvedValue({ id: 'ad1', userId: 'owner', status, title: 'Морковь' })

        await expect(service.republish('ad1', 'owner')).rejects.toBeInstanceOf(BadRequestException)

        expect(prisma.ad.update).not.toHaveBeenCalled()
      }
    )
  })

  describe('приостановленное объявление (SUSPENDED)', () => {
    beforeEach(() => {
      prisma.ad.findFirst.mockResolvedValue({ id: 'ad1', userId: 'owner', status: 'SUSPENDED', images: [] })
    })

    it.each([
      ['правка', () => service.update('ad1', {} as never, 'owner')],
      ['повторная публикация', () => service.republish('ad1', 'owner')],
      ['снятие с публикации', () => service.archive('ad1', 'owner')],
      ['активация', () => service.activate('ad1', 'owner')],
      ['перевод в черновик', () => service.draft('ad1', 'owner')],
      ['удаление', () => service.remove('ad1', 'owner')]
    ])('%s запрещена — 403, ничего не пишется', async (_name, action) => {
      await expect(action()).rejects.toBeInstanceOf(ForbiddenException)

      expect(prisma.ad.update).not.toHaveBeenCalled()
      expect(prisma.ad.delete).not.toHaveBeenCalled()
    })

    it('чужое или несуществующее объявление по-прежнему 404, а не 403', async () => {
      prisma.ad.findFirst.mockResolvedValue(null)

      await expect(service.archive('ad1', 'stranger')).rejects.toBeInstanceOf(NotFoundException)
    })
  })
})
