import { api } from '@/shared/api'
import { RequestOptions } from '@/shared/fetch'

import {
  IAd,
  IAdCounters,
  IAdViewStats,
  IAdminUserAd,
  IAdminUserAdsResponse,
  IAdsListResponse,
  ICreateAdReportDto,
  ILocationOption,
  IModerationAd,
  IPendingAd,
  IUpdateAdDto
} from '../types/ad.types'

class AdsService {
  private URL = 'ads'

  async create(data: FormData, creationId: string) {
    const response = await api.post(`${this.URL}?creationId=${creationId}`, data)
    return response
  }

  async publish(id: string) {
    const response = await api.patch(`${this.URL}/${id}/publish`)

    return response
  }

  async archive(id: string) {
    const response = await api.patch(`${this.URL}/${id}/archive`)

    return response
  }

  async activate(id: string) {
    const response = await api.patch<IAd>(`${this.URL}/${id}/activate`)

    return response
  }

  async republish(id: string, data?: IUpdateAdDto) {
    const response = await api.patch<IAd>(`${this.URL}/${id}/republish`, data || {})
    return response
  }

  async saveDraft(data: FormData, params: { id: string } | { creationId: string }) {
    const url = `${this.URL}/draft?${new URLSearchParams(params)}`
    const response = await api.post(url, data)
    return response
  }

  async draft(id: string) {
    const response = await api.patch(`${this.URL}/${id}/draft`)

    return response
  }

  // requestOptions — например { next: { revalidate: 120 } } для SSR-фетча
  // первой страницы каталога (см. page.tsx и S1 в ROADMAP.md). Обычные
  // клиентские вызовы (useAds/useAdsInfinite) его не передают — тогда
  // применяется дефолтное поведение fetch в Next 16 (без кэша).
  async findAll(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    params?: Record<string, any>,
    requestOptions?: Omit<RequestOptions, 'params'>
  ): Promise<IAdsListResponse> {
    const response = await api.get<IAdsListResponse>(this.URL, { params, ...requestOptions })
    return response
  }

  async getTotalCount(): Promise<{ total: number }> {
    return api.get<{ total: number }>(`${this.URL}?page=1&limit=1`)
  }

  async findLocations(): Promise<ILocationOption[]> {
    const response = await api.get<ILocationOption[]>(`${this.URL}/locations`)
    return response
  }

  // Реверс-геокодинг координат в человекочитаемый адрес (Yandex Maps,
  // см. AdsService.getAddressFromCoords на бэкенде) — используется только
  // для подписи в радиус-фильтре каталога (F3), когда точка задана
  // геолокацией браузера, а не ручным адресом через AddressInput (тот уже
  // отдаёт готовый адрес сам). Параметр на бэкенде называется `lon`, а не
  // `lng` (см. GET /ads/geocode) — специально приводим тут, чтобы
  // остальной фронт везде мог называть его `lng`, как и в AddressValue.
  async getAddressFromCoords(lat: number, lng: number): Promise<string> {
    const response = await api.get<string>(`${this.URL}/geocode`, { params: { lat, lon: lng } })
    return response
  }

  async findMyAds(page = 1, limit = 20, status?: string): Promise<IAd[]> {
    const response = await api.get<IAd[]>(`${this.URL}/my`, {
      params: { page, limit, status }
    })

    return response
  }

  async findOneForOwner(id: string): Promise<IAd> {
    const response = await api.get<IAd>(`${this.URL}/my/${id}`)
    return response
  }

  // Публичная карточка объявления — доступна без авторизации, сервер сам
  // отдаёт 404, если объявление не опубликовано/просрочено/не существует.
  // trackView: true — только для настоящего клиентского запроса (см.
  // useAd), у него есть реальные кука сессии и IP/UA браузера, которые
  // нужны бэкенду для записи статистики просмотров (см.
  // AdsController.findOne/AdsService.findOne). SSR-вызов этого же метода
  // в client/src/app/(main)/ads/[id]/page.tsx передавать trackView не
  // должен — там нет ни того, ни другого.
  async findOne(id: string, options?: { trackView?: boolean }): Promise<IAd> {
    const response = await api.get<IAd>(`${this.URL}/${id}`, {
      params: { trackView: options?.trackView }
    })
    return response
  }

  // Телефон продавца — отдельно от findOne (см. B2 в ROADMAP.md): за
  // авторизацией и рейт-лимитом на бэкенде (AdsController.getPhone),
  // запрашивается по клику "Показать телефон" (см. use-ad-phone.ts), а не
  // приезжает вместе со всем объявлением.
  async getPhone(id: string): Promise<{ phone: string }> {
    return api.get<{ phone: string }>(`${this.URL}/${id}/phone`)
  }

  async update(id: string, data: FormData): Promise<IAd> {
    const response = await api.patch<IAd>(`${this.URL}/${id}`, data)
    return response
  }

  async addFavorite(id: string): Promise<void> {
    await api.post(`${this.URL}/${id}/favorite`)
  }

  async removeFavorite(id: string): Promise<void> {
    await api.delete(`${this.URL}/${id}/favorite`)
  }

  async getFavorites(params?: { page?: number; limit?: number }): Promise<IAd[]> {
    const response = await api.get<IAd[]>(`${this.URL}/me/favorites`, {
      params
    })

    return response
  }

  async remove(id: string) {
    const response = await api.delete(`${this.URL}/${id}`)
    return response
  }

  async reject(id: string, reason: string) {
    const response = await api.patch(`${this.URL}/${id}/reject`, { reason })

    return response
  }

  async report(id: string, dto: ICreateAdReportDto): Promise<void> {
    await api.post(`${this.URL}/${id}/reports`, { ...dto })
  }

  // Очередь модерации — только для админа (см. AdsController.findPending).
  async findPending(): Promise<IPendingAd[]> {
    return api.get<IPendingAd[]>(`${this.URL}/pending`)
  }

  // Объявления конкретного пользователя для его карточки в админке
  // (/admin/users/:id) — только для админа, см.
  // AdsController.findByUserForAdmin/AdsService.findByUserForAdmin.
  async findByUserForAdmin(userId: string, params?: { page?: number; limit?: number }): Promise<IAdminUserAdsResponse> {
    return api.get<IAdminUserAdsResponse>(`${this.URL}/admin/by-user/${userId}`, { params })
  }

  // Удаление ЛЮБОГО объявления администратором — с карточки пользователя
  // (/admin/users/:id), см. AdsController.removeByAdmin. Отдельно от
  // обычного remove() (тот удаляет только своё объявление, см.
  // use-remove-ad.ts).
  async removeByAdmin(id: string): Promise<{ success: boolean }> {
    return api.delete<{ success: boolean }>(`${this.URL}/admin/${id}`)
  }

  // Ручная правка срока жизни ЛЮБОГО объявления администратором — с той же
  // карточки пользователя (/admin/users/:id), см.
  // AdsController.setExpirationByAdmin/AdsService.setExpirationByAdmin.
  // expiresAt: null снимает срок — объявление не истечёт само.
  async setExpirationByAdmin(id: string, expiresAt: string | null): Promise<IAdminUserAd> {
    return api.patch<IAdminUserAd>(`${this.URL}/admin/${id}/expiration`, { expiresAt })
  }

  // Ручная смена категории (и характеристик) ЛЮБОГО объявления
  // администратором — с той же карточки пользователя (/admin/users/:id),
  // см. AdsController.setCategoryByAdmin/AdsService.setCategoryByAdmin.
  async setCategoryByAdmin(
    id: string,
    categoryId: string,
    features: Record<string, unknown>,
    unit: string
  ): Promise<IAdminUserAd> {
    return api.patch<IAdminUserAd>(`${this.URL}/admin/${id}/category`, { categoryId, features, unit })
  }

  // Полная карточка для предпросмотра модератором — только для админа (см.
  // AdsController.findOneForModeration), в отличие от findOne не
  // ограничена статусом PUBLISHED.
  async findOneForModeration(id: string): Promise<IModerationAd> {
    return api.get<IModerationAd>(`${this.URL}/${id}/moderation`)
  }

  // Статистика просмотров объявления — приватная, только для владельца
  // (см. AdsController.getMyAdViewStats). weekOffset — 0 текущая неделя, 1
  // прошлая и так далее.
  async getViewStats(id: string, weekOffset: number): Promise<IAdViewStats> {
    return api.get<IAdViewStats>(`${this.URL}/my/${id}/views`, { params: { weekOffset } })
  }

  // Компактные счётчики (просмотры всего/сегодня, избранное) — для панели
  // над фото, отдельно от getViewStats (см. AdsController.getMyAdCounters).
  async getCounters(id: string): Promise<IAdCounters> {
    return api.get<IAdCounters>(`${this.URL}/my/${id}/counters`)
  }

  async getMyAdsStatusCounts(): Promise<Record<string, number>> {
    return api.get<Record<string, number>>(`${this.URL}/my/status-counts`)
  }
}

export const adsService = new AdsService()
