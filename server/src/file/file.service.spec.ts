import { PrismaService } from '@/prisma/prisma.service'
import { BadRequestException } from '@nestjs/common'
import sharp from 'sharp'
import { FileService } from './file.service'
import { detectFileType } from './utils/detect-file-type.util'

jest.mock('./utils/detect-file-type.util', () => ({ detectFileType: jest.fn() }))
const mockedDetectFileType = detectFileType as jest.MockedFunction<typeof detectFileType>

const mockSend = jest.fn()

jest.mock('@aws-sdk/client-s3', () => ({
  S3Client: jest.fn().mockImplementation(() => ({ send: mockSend })),
  PutObjectCommand: jest.fn().mockImplementation(input => ({ type: 'put', input })),
  DeleteObjectCommand: jest.fn().mockImplementation(input => ({ type: 'delete', input })),
  DeleteObjectsCommand: jest.fn().mockImplementation(input => ({ type: 'delete-many', input })),
  HeadObjectCommand: jest.fn().mockImplementation(input => ({ type: 'head', input }))
}))

const config: Record<string, string> = {
  S3_ENDPOINT: 'https://s3.example.com',
  S3_ACCESS_KEY: 'key',
  S3_SECRET_KEY: 'secret',
  S3_BUCKET_NAME: 'bucket',
  S3_PUBLIC_URL: 'https://cdn.example.com'
}

const multerFile = (buffer: Buffer, originalname: string, mimetype: string) =>
  ({ buffer, originalname, mimetype, size: buffer.length }) as Express.Multer.File

describe('FileService', () => {
  let service: FileService
  const schedule = jest.fn()

  beforeEach(() => {
    mockSend.mockReset()
    mockSend.mockResolvedValue({})

    service = new FileService(
      {
        get: (key: string) => config[key],
        getOrThrow: (key: string) => config[key]
      } as any,
      { draftPhotoDeletion: { create: schedule } } as unknown as PrismaService
    )
  })

  const sentCommand = () => mockSend.mock.calls[0][0].input

  describe('uploadImage', () => {
    it('кладёт в бакет перекодированный JPEG, а не присланные байты', async () => {
      const png = await sharp({ create: { width: 50, height: 50, channels: 3, background: '#2a8a3c' } })
        .png()
        .toBuffer()

      const result = await service.uploadImage(multerFile(png, 'photo.PNG', 'image/png'), 'ads')
      const command = sentCommand()

      expect(command.ContentType).toBe('image/jpeg')
      expect(command.Key).toMatch(/^ads\/\d+-\d+\.jpg$/)
      expect((await sharp(command.Body).metadata()).format).toBe('jpeg')
      expect(result.url).toBe(`https://cdn.example.com/${command.Key}`)
      expect(result.fileId).toBe(command.Key)
    })

    it('не доверяет расширению и mimetype от клиента: HTML под видом jpg отклоняется и не уходит в S3', async () => {
      const html = Buffer.from('<html><script>alert(1)</script></html>')

      await expect(service.uploadImage(multerFile(html, 'photo.jpg', 'image/jpeg'), 'ads')).rejects.toThrow(
        BadRequestException
      )
      expect(mockSend).not.toHaveBeenCalled()
    })

    it('аватар уменьшается до 1024 px', async () => {
      const big = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#2a8a3c' } })
        .jpeg()
        .toBuffer()

      await service.uploadAvatar(multerFile(big, 'me.jpg', 'image/jpeg'))
      const command = sentCommand()

      expect(command.Key).toMatch(/^avatars\//)
      expect((await sharp(command.Body).metadata()).width).toBe(1024)
    })
  })

  describe('uploadDocument (презентации)', () => {
    const PDF = 'application/pdf'
    const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    const ALLOWED = [PDF]

    it('тип и расширение — по содержимому, а не по имени и типу от клиента; PDF открывается просмотрщиком', async () => {
      mockedDetectFileType.mockResolvedValue({ ext: 'pdf', mime: PDF })
      const buffer = Buffer.from('%PDF-1.4')

      await service.uploadDocument(multerFile(buffer, 'Прайс "2026".html', 'text/html'), 'presentations', ALLOWED)
      const command = sentCommand()

      expect(command.Key).toMatch(/^presentations\/\d+-\d+\.pdf$/)
      expect(command.ContentType).toBe(PDF)
      expect(command.ContentDisposition).toMatch(/^inline; /)
      expect(command.ContentDisposition).toContain(`filename*=UTF-8''${encodeURIComponent('Прайс 2026.pdf')}`)
      expect(command.Body).toBe(buffer)
    })

    it('документ Office скачивается, а не открывается', async () => {
      mockedDetectFileType.mockResolvedValue({ ext: 'docx', mime: DOCX })

      await service.uploadDocument(multerFile(Buffer.from('PK'), 'about.docx', DOCX), 'presentations', [DOCX])

      expect(sentCommand().ContentDisposition).toMatch(/^attachment; /)
    })

    it.each([
      ['тип не из списка', { ext: 'zip', mime: 'application/zip' }],
      ['тип не распознан', undefined]
    ])('%s — 400, в хранилище ничего не попадает', async (_name, detected) => {
      mockedDetectFileType.mockResolvedValue(detected)

      await expect(
        service.uploadDocument(multerFile(Buffer.from('x'), 'a.pdf', PDF), 'presentations', ALLOWED)
      ).rejects.toBeInstanceOf(BadRequestException)
      expect(mockSend).not.toHaveBeenCalled()
    })
  })

  describe('фото объявлений с уменьшенными копиями', () => {
    const photo = () =>
      sharp({ create: { width: 2400, height: 1800, channels: 3, background: '#2a8a3c' } })
        .jpeg()
        .toBuffer()

    const commands = (type: string) =>
      mockSend.mock.calls.map(([command]) => command).filter(command => command.type === type)

    it('не начинает загрузку без задания на проверку фото', async () => {
      schedule.mockRejectedValueOnce(new Error('queue unavailable'))
      await expect(service.uploadAdPhoto(multerFile(await photo(), 'field.jpg', 'image/jpeg'))).rejects.toThrow(
        'queue unavailable'
      )
      expect(mockSend).not.toHaveBeenCalled()
    })

    it('uploadAdPhoto кладёт оригинал JPEG и WebP-копии рядом с ним', async () => {
      const result = await service.uploadAdPhoto(multerFile(await photo(), 'field.jpg', 'image/jpeg'))
      const puts = commands('put').map(command => command.input)
      const original = puts.find(input => input.Key === result.fileId)!

      expect(result.fileId).toMatch(/^ads\/\d+-\d+\.jpg$/)
      expect(original.ContentType).toBe('image/jpeg')
      expect((await sharp(original.Body).metadata()).width).toBe(2000)

      const base = result.fileId.replace(/\.jpg$/, '')
      const variants = puts.filter(input => input !== original)

      expect(variants.map(input => input.Key).sort()).toEqual(
        [`${base}_1280.webp`, `${base}_400.webp`, `${base}_800.webp`, `${base}_card.webp`].sort()
      )
      for (const input of variants) {
        expect(input.ContentType).toBe('image/webp')
        expect((await sharp(input.Body).metadata()).format).toBe('webp')
      }

      // Квадратная копия для карточек ленты.
      const card = variants.find(input => input.Key === `${base}_card.webp`)!

      expect(await sharp(card.Body).metadata()).toMatchObject({ width: 520, height: 520 })
    })

    it('если одна из загрузок упала — уже загруженное удаляется, ошибка уходит наверх', async () => {
      mockSend.mockImplementation(command =>
        command.type === 'put' && command.input.Key.endsWith('_800.webp')
          ? Promise.reject(new Error('S3 down'))
          : Promise.resolve({})
      )

      await expect(service.uploadAdPhoto(multerFile(await photo(), 'field.jpg', 'image/jpeg'))).rejects.toThrow()

      const [cleanup] = commands('delete-many')
      expect(cleanup.input.Delete.Objects).toHaveLength(5)
    })

    describe('фото чата', () => {
      it('uploadChatPhotos кладёт фото в папку chat вместе с копиями и возвращает ссылки по порядку', async () => {
        const urls = await service.uploadChatPhotos([
          multerFile(await photo(), 'a.jpg', 'image/jpeg'),
          multerFile(await photo(), 'b.jpg', 'image/jpeg')
        ])
        const keys = commands('put').map(command => command.input.Key as string)

        expect(urls).toHaveLength(2)
        for (const url of urls) expect(url).toMatch(/\/chat\/\d+-\d+\.jpg$/)
        expect(keys).toHaveLength(10)
        expect(keys.every(key => key.startsWith('chat/'))).toBe(true)
      })

      it('если одно фото не загрузилось — остальные удаляются, ошибка уходит наверх', async () => {
        let attempt = 0

        mockSend.mockImplementation(command => {
          if (command.type === 'put' && command.input.Key.endsWith('_400.webp') && ++attempt === 2) {
            return Promise.reject(new Error('S3 down'))
          }

          return Promise.resolve({})
        })

        await expect(
          service.uploadChatPhotos([
            multerFile(await photo(), 'a.jpg', 'image/jpeg'),
            multerFile(await photo(), 'b.jpg', 'image/jpeg')
          ])
        ).rejects.toThrow()

        const deleted = commands('delete-many').flatMap(command =>
          command.input.Delete.Objects.map((item: { Key: string }) => item.Key)
        )

        expect(deleted.length).toBeGreaterThanOrEqual(4)
        expect(deleted.every((key: string) => key.startsWith('chat/'))).toBe(true)
      })

      it('сбой удаления при уборке не бросает — только лог', async () => {
        mockSend.mockRejectedValue(new Error('S3 down'))

        await expect(
          service.deleteFilesQuietly(['https://cdn.example.com/chat/1712345678901-1.jpg'])
        ).resolves.toBeUndefined()
      })
    })

    it('удаление фото объявления убирает и копии', async () => {
      await service.deleteFileByUrl('https://cdn.example.com/ads/1712345678901-1.jpg')

      const [command] = commands('delete-many')
      expect(command.input.Delete.Objects.map((item: { Key: string }) => item.Key)).toEqual([
        'ads/1712345678901-1.jpg',
        'ads/1712345678901-1_400.webp',
        'ads/1712345678901-1_800.webp',
        'ads/1712345678901-1_1280.webp',
        'ads/1712345678901-1_card.webp'
      ])
    })

    it('удаление аватара — как раньше, одним объектом', async () => {
      await service.deleteFileByUrl('https://cdn.example.com/avatars/1712345678901-1.jpg')

      expect(commands('delete')).toHaveLength(1)
      expect(commands('delete-many')).toHaveLength(0)
    })

    describe('ensurePhotoVariants', () => {
      const url = 'https://cdn.example.com/ads/1712345678901-1.jpg'

      it('копии уже есть — ничего не скачивает', async () => {
        const fetchSpy = jest.spyOn(global, 'fetch')

        await expect(service.ensurePhotoVariants(url)).resolves.toBe('exists')
        expect(fetchSpy).not.toHaveBeenCalled()
        fetchSpy.mockRestore()
      })

      it('копий нет — делает все из оригинала', async () => {
        const original = await photo()
        const fetchSpy = jest
          .spyOn(global, 'fetch')
          .mockResolvedValue(new Response(new Uint8Array(original), { status: 200 }))
        mockSend.mockImplementation(command =>
          command.type === 'head'
            ? Promise.reject(Object.assign(new Error('nf'), { name: 'NotFound' }))
            : Promise.resolve({})
        )

        await expect(service.ensurePhotoVariants(url)).resolves.toBe('created')
        // Оригинал — по публичной ссылке, а не через S3 API.
        expect(fetchSpy).toHaveBeenCalledWith(url, expect.anything())
        fetchSpy.mockRestore()

        expect(commands('put').map(command => command.input.Key)).toEqual([
          'ads/1712345678901-1_400.webp',
          'ads/1712345678901-1_800.webp',
          'ads/1712345678901-1_1280.webp',
          'ads/1712345678901-1_card.webp'
        ])
      })

      it('нет только квадратной копии — делает её одну, остальные не трогает', async () => {
        const original = await photo()
        const fetchSpy = jest
          .spyOn(global, 'fetch')
          .mockResolvedValue(new Response(new Uint8Array(original), { status: 200 }))
        mockSend.mockImplementation(command =>
          command.type === 'head' && command.input.Key.endsWith('_card.webp')
            ? Promise.reject(Object.assign(new Error('nf'), { name: 'NotFound' }))
            : Promise.resolve({})
        )

        await expect(service.ensurePhotoVariants(url)).resolves.toBe('created')
        fetchSpy.mockRestore()

        expect(commands('put').map(command => command.input.Key)).toEqual(['ads/1712345678901-1_card.webp'])
      })

      it('нет одной из копий по размеру — делает только её, квадратная уже есть', async () => {
        const original = await photo()
        const fetchSpy = jest
          .spyOn(global, 'fetch')
          .mockResolvedValue(new Response(new Uint8Array(original), { status: 200 }))
        mockSend.mockImplementation(command =>
          command.type === 'head' && command.input.Key.endsWith('_800.webp')
            ? Promise.reject(Object.assign(new Error('nf'), { name: 'NotFound' }))
            : Promise.resolve({})
        )

        await expect(service.ensurePhotoVariants(url)).resolves.toBe('created')
        fetchSpy.mockRestore()

        expect(commands('put').map(command => command.input.Key)).toEqual(['ads/1712345678901-1_800.webp'])
      })

      it('force — пересоздаёт все копии, не проверяя, есть ли они', async () => {
        const original = await photo()
        const fetchSpy = jest
          .spyOn(global, 'fetch')
          .mockResolvedValue(new Response(new Uint8Array(original), { status: 200 }))

        await expect(service.ensurePhotoVariants(url, { force: true })).resolves.toBe('created')
        fetchSpy.mockRestore()

        expect(commands('head')).toHaveLength(0)
        expect(commands('put').map(command => command.input.Key)).toEqual([
          'ads/1712345678901-1_400.webp',
          'ads/1712345678901-1_800.webp',
          'ads/1712345678901-1_1280.webp',
          'ads/1712345678901-1_card.webp'
        ])
      })

      it('оригинал не скачался — ошибка, копии не пишутся', async () => {
        const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 404 }))
        mockSend.mockImplementation(command =>
          command.type === 'head'
            ? Promise.reject(Object.assign(new Error('nf'), { name: 'NotFound' }))
            : Promise.resolve({})
        )

        await expect(service.ensurePhotoVariants(url)).rejects.toThrow('404')
        expect(commands('put')).toHaveLength(0)
        fetchSpy.mockRestore()
      })

      it('не фото объявления — пропускает', async () => {
        await expect(service.ensurePhotoVariants('https://cdn.example.com/avatars/1-2.jpg')).resolves.toBe(
          'not-applicable'
        )
        expect(mockSend).not.toHaveBeenCalled()
      })
    })
  })
})
