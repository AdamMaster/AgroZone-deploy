import { PrismaService } from '@/prisma/prisma.service'
import { BadRequestException, Inject, Injectable, InternalServerErrorException, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  HeadObjectCommand
} from '@aws-sdk/client-s3'
import 'multer'
import { contentDisposition } from './utils/content-disposition.util'
import { detectFileType } from './utils/detect-file-type.util'
import { extractS3Key } from './utils/s3-keys.util'
import {
  AVATAR_IMAGE_OPTIONS,
  PHOTO_IMAGE_OPTIONS,
  ProcessImageOptions,
  createPhotoCard,
  createPhotoVariants,
  processImage
} from './utils/image-processing.util'
import {
  PHOTO_VARIANT_CONTENT_TYPE,
  PHOTO_VARIANT_SIZES,
  type PhotoVariantSize,
  hasPhotoVariants,
  photoCardKey,
  photoVariantKey,
  photoVariantKeys
} from './utils/photo-variants.util'

const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable'
const DOWNLOAD_TIMEOUT_MS = 30_000

// Итог ensurePhotoVariants: копии уже были, сделаны сейчас или у объекта
// их не бывает (не фото объявления).
export type EnsurePhotoVariantsResult = 'exists' | 'created' | 'not-applicable'

@Injectable()
export class FileService {
  private readonly logger = new Logger(FileService.name)
  private s3Client: S3Client

  constructor(
    private readonly configService: ConfigService,
    @Inject(PrismaService) private readonly prisma: Pick<PrismaService, 'draftPhotoDeletion'>
  ) {
    this.s3Client = new S3Client({
      endpoint: this.configService.getOrThrow<string>('S3_ENDPOINT'),
      region: this.configService.get<string>('S3_REGION') || 'ru-1',
      credentials: {
        accessKeyId: this.configService.getOrThrow<string>('S3_ACCESS_KEY'),
        secretAccessKey: this.configService.getOrThrow<string>('S3_SECRET_KEY')
      },
      // forcePathStyle: без него SDK по умолчанию обращается к бакету
      // через виртуальный хост (bucket.endpoint), а не endpoint/bucket —
      // так исторически было нужно для Timeweb. Это только про адресацию
      // самих API-запросов (PutObject/DeleteObject) к S3_ENDPOINT — на
      // публичную ссылку (S3_PUBLIC_URL, см. uploadDocument) не влияет: тот
      // домен отдельный, к нему AWS SDK вообще не обращается.
      forcePathStyle: true
    })
  }

  // Фото (объявления, аватары, фиды дилеров): файл проверяется по содержимому
  // и перекодируется в чистый JPEG — см. processImage. В бакет попадает только
  // результат, а не то, что прислал клиент: расширение и ContentType берутся
  // из него, а не из имени файла и mimetype запроса. Не-картинку отклоняет
  // BadRequestException.
  async uploadImage(
    file: Express.Multer.File,
    folder: string = 'ads',
    options: Pick<ProcessImageOptions, 'maxDimension' | 'quality'> = PHOTO_IMAGE_OPTIONS
  ) {
    const processed = await processImage(file.buffer, { ...options, fileName: file.originalname })

    return this.putObject(this.generateKey(folder, processed.extension), processed.buffer, processed.mimetype)
  }

  // Фото объявления: оригинал и его уменьшенные копии (photo-variants.util).
  uploadAdPhoto(file: Express.Multer.File) {
    return this.uploadPhotoWithVariants(file, 'ads')
  }

  // Фото в сообщении чата — тот же конвейер, что и у фото объявления.
  // Всё или ничего: если хотя бы одно фото не загрузилось, остальные
  // удаляются — иначе они остались бы в S3 без ссылки из БД. Возвращает
  // ссылки в порядке файлов.
  async uploadChatPhotos(files: Express.Multer.File[]): Promise<string[]> {
    const results = await Promise.allSettled(files.map(file => this.uploadPhotoWithVariants(file, 'chat')))
    const uploaded = results.flatMap(result => (result.status === 'fulfilled' ? [result.value.url] : []))
    const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')

    if (failed) {
      await this.deleteFilesQuietly(uploaded)

      throw failed.reason
    }

    return uploaded
  }

  // Best-effort: сбой S3 при уборке не должен превращать успешную операцию в
  // ошибку для пользователя — причина пишется в лог, файл остаётся лишним
  // объектом в бакете (его найдёт scripts/find-orphaned-s3-files.ts).
  async deleteFilesQuietly(urls: string[]) {
    const results = await Promise.allSettled(urls.map(url => this.deleteFileByUrl(url)))

    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        this.logger.warn(`Не удалось удалить файл ${urls[index]} из S3: ${(result.reason as Error).message}`)
      }
    })
  }

  // Всё или ничего: без копий клиент показал бы вместо фото ошибку
  // загрузки, поэтому при сбое уже загруженное удаляется, а ошибка уходит
  // наверх, как и при сбое самого оригинала.
  private async uploadPhotoWithVariants(file: Express.Multer.File, folder: 'ads' | 'chat') {
    const processed = await processImage(file.buffer, { ...PHOTO_IMAGE_OPTIONS, fileName: file.originalname })
    const key = this.generateKey(folder, processed.extension)
    const [variants, card] = await Promise.all([
      createPhotoVariants(processed.buffer, PHOTO_VARIANT_SIZES),
      createPhotoCard(processed.buffer)
    ])

    // При аварийной остановке между загрузкой и записью объявления проверим файл позже.
    if (folder === 'ads') {
      await this.prisma.draftPhotoDeletion.create({
        data: { url: this.toUploadResult(key).url, dueAt: new Date(Date.now() + 60 * 60_000) }
      })
    }

    const uploads = [
      { key, body: processed.buffer, contentType: processed.mimetype },
      ...[...variants].map(([size, body]) => ({
        key: photoVariantKey(key, size),
        body,
        contentType: PHOTO_VARIANT_CONTENT_TYPE
      })),
      { key: photoCardKey(key), body: card, contentType: PHOTO_VARIANT_CONTENT_TYPE }
    ]

    const results = await Promise.allSettled(
      uploads.map(upload => this.putObject(upload.key, upload.body, upload.contentType))
    )
    const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')

    if (failed) {
      await this.deleteKeysQuietly(uploads.map(upload => upload.key))
      throw failed.reason
    }

    return this.toUploadResult(key)
  }

  // Делает недостающие копии фото (scripts/generate-photo-variants.ts): и для
  // загруженного до появления копий, и для того, у кого нет только новой
  // (например, квадратной). Каждая копия проверяется отдельно и дописывается
  // сама — повторный запуск безопасен и добивает прерванную работу.
  //
  // force: пересоздать все копии, даже готовые, — нужно после смены размера
  // или качества копий (PHOTO_CARD_SIZE и др.). Файл перезаписывается под тем
  // же ключом; кэш браузеров (immutable) его обновит не сразу, поэтому
  // менять копии у фото, которые уже видели посетители, стоит осознанно.
  async ensurePhotoVariants(
    url: string,
    { force = false }: { force?: boolean } = {}
  ): Promise<EnsurePhotoVariantsResult> {
    const key = this.urlToKey(url)

    if (!key || !hasPhotoVariants(key)) return 'not-applicable'

    const cardKey = photoCardKey(key)
    const [sizeExists, cardExists] = force
      ? [PHOTO_VARIANT_SIZES.map(() => false), false]
      : await Promise.all([
          Promise.all(PHOTO_VARIANT_SIZES.map(size => this.objectExists(photoVariantKey(key, size)))),
          this.objectExists(cardKey)
        ])
    const missingSizes = PHOTO_VARIANT_SIZES.filter((_size, index) => !sizeExists[index])

    if (!missingSizes.length && cardExists) return 'exists'

    const original = await this.downloadPublicFile(url)
    const [variants, card] = await Promise.all([
      missingSizes.length ? createPhotoVariants(original, missingSizes) : new Map<PhotoVariantSize, Buffer>(),
      cardExists ? undefined : createPhotoCard(original)
    ])

    for (const [size, body] of variants) {
      await this.putObject(photoVariantKey(key, size), body, PHOTO_VARIANT_CONTENT_TYPE)
    }

    if (card) await this.putObject(cardKey, card, PHOTO_VARIANT_CONTENT_TYPE)

    return 'created'
  }

  uploadAvatar(file: Express.Multer.File) {
    return this.uploadImage(file, 'avatars', AVATAR_IMAGE_OPTIONS)
  }

  // Документы (презентации) хранятся как есть, без перекодирования. Тип и
  // расширение берутся из содержимого файла, а не из того, что прислал клиент:
  // иначе валидный по сигнатуре файл можно было бы сохранить как .html с
  // Content-Type: text/html, и публичный домен хранилища показал бы его как
  // страницу (фишинг от имени площадки). PDF браузер открывает своим
  // просмотрщиком (тип application/pdf определён по содержимому, HTML-страницей
  // он не станет), документы Office скачиваются. Для картинок — uploadImage.
  async uploadDocument(file: Express.Multer.File, folder: string, allowedMimeTypes: readonly string[]) {
    const detected = await detectFileType(file.buffer)

    if (!detected || !allowedMimeTypes.includes(detected.mime)) {
      throw new BadRequestException('Недопустимый формат файла')
    }

    return this.putObject(this.generateKey(folder, detected.ext), file.buffer, detected.mime, {
      contentDisposition: contentDisposition(
        detected.mime === 'application/pdf' ? 'inline' : 'attachment',
        file.originalname,
        detected.ext
      )
    })
  }

  private get bucketName() {
    return this.configService.getOrThrow<string>('S3_BUCKET_NAME')
  }

  // Структура папок внутри бакета — через косую черту.
  private generateKey(folder: string, extension: string) {
    return `${folder}/${Date.now()}-${Math.round(Math.random() * 1e9)}.${extension}`
  }

  // ВАЖНО: ссылка строится через S3_PUBLIC_URL (публичный домен бакета,
  // «Домены» → «Основной домен» в панели Selectel), а НЕ через
  // S3_ENDPOINT + bucketName. У Selectel сам S3 API endpoint не отдаёт
  // объекты анонимным запросам вообще — только подписанные: ссылка на
  // API-эндпоинт всегда будет 403 для обычного посетителя сайта. Публичный
  // домен бакета не требует имени бакета в пути — оно уже в поддомене.
  private toUploadResult(key: string) {
    const publicUrl = this.configService.getOrThrow<string>('S3_PUBLIC_URL')

    return { url: `${publicUrl}/${key}`, fileId: key }
  }

  private urlToKey(url: string) {
    return extractS3Key(url, {
      publicUrl: this.configService.getOrThrow<string>('S3_PUBLIC_URL'),
      bucketName: this.bucketName
    })
  }

  private async putObject(
    key: string,
    body: Buffer,
    contentType: string,
    { contentDisposition }: { contentDisposition?: string } = {}
  ) {
    try {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucketName,
          Key: key,
          Body: body,
          ContentType: contentType,
          ContentDisposition: contentDisposition,
          // Ключ каждого файла уникален и не перезаписывается — браузер,
          // приложение и CDN могут хранить его сколько угодно.
          CacheControl: IMMUTABLE_CACHE_CONTROL
        })
      )
    } catch (error) {
      // Сюда попадают, в частности, ошибки доступа к S3 (неверные или
      // просроченные ключи, не настроенная bucket policy у провайдера) — без
      // лога такая ошибка доходила бы до клиента голым "Internal server
      // error" без единой зацепки.
      this.logger.error(`Не удалось загрузить файл в S3 (${key})`, error as Error)

      throw new InternalServerErrorException('Не удалось загрузить файл. Попробуйте чуть позже.')
    }

    return this.toUploadResult(key)
  }

  // Оригинал скачиваем по публичной ссылке — так же, как его видят
  // браузеры и приложение. Через S3 API (GetObject) часть старых файлов
  // хранилище Selectel отдавало с обрывом соединения на каждой попытке,
  // хотя по публичной ссылке те же файлы отдаются целиком.
  private async downloadPublicFile(url: string) {
    const response = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) })

    if (!response.ok) throw new Error(`Хранилище ответило ${response.status} на ${url}`)

    return Buffer.from(await response.arrayBuffer())
  }

  private async objectExists(key: string) {
    try {
      await this.s3Client.send(new HeadObjectCommand({ Bucket: this.bucketName, Key: key }))
      return true
    } catch (error) {
      if ((error as { name?: string }).name === 'NotFound') return false
      throw error
    }
  }

  // Откат неудачной загрузки: сбой при уборке только пишем в лог — исходная
  // ошибка загрузки важнее.
  private async deleteKeysQuietly(keys: string[]) {
    try {
      await this.deleteKeys(keys)
    } catch (error) {
      this.logger.warn(`Не удалось убрать файлы после сбоя загрузки: ${(error as Error).message}`)
    }
  }

  private async deleteKeys(keys: string[]) {
    const result = await this.s3Client.send(
      new DeleteObjectsCommand({
        Bucket: this.bucketName,
        Delete: { Objects: keys.map(Key => ({ Key })), Quiet: true }
      })
    )

    if (result.Errors?.length) {
      throw new Error(result.Errors.map(item => `${item.Key}: ${item.Message}`).join('; '))
    }
  }

  // Удаляет объект, а у фото объявления — и его уменьшенные копии.
  async deleteFile(fileId: string) {
    const variantKeys = photoVariantKeys(fileId)

    try {
      if (variantKeys.length) {
        await this.deleteKeys([fileId, ...variantKeys])
      } else {
        await this.s3Client.send(new DeleteObjectCommand({ Bucket: this.bucketName, Key: fileId }))
      }
    } catch (error) {
      this.logger.error(`Не удалось удалить файл из S3 (${fileId})`, error as Error)

      throw new InternalServerErrorException('Не удалось удалить файл. Попробуйте чуть позже.')
    }

    return { success: true }
  }

  async deleteFileByUrl(url: string) {
    const fileId = this.urlToKey(url)

    if (fileId) {
      await this.deleteFile(fileId)
    }
  }
}
