import { apiClient } from '@/lib/api/api-client'
import { uploadTimeoutMs } from '@/lib/api/upload-file'

import type { EditableAd } from '../types/ad-form.types'

export const adFormApi = {
  fetchForEdit: (id: string, signal?: AbortSignal) =>
    apiClient.get<EditableAd>(`/ads/my/${encodeURIComponent(id)}`, { signal }),

  // Новое объявление уходит на модерацию.
  create: (body: FormData, creationId: string) =>
    apiClient.post<{ id: string }>('/ads', body, { params: { creationId }, timeoutMs: uploadTimeoutMs(body) }),

  // Черновик: id — обновить уже сохранённый, без него — создать новый.
  saveDraft: (body: FormData, params: { id: string } | { creationId: string }) =>
    apiClient.post<{ id: string }>('/ads/draft', body, {
      params,
      timeoutMs: uploadTimeoutMs(body)
    }),

  update: (id: string, body: FormData) =>
    apiClient.patch<{ id: string; status: string }>(`/ads/${encodeURIComponent(id)}`, body, { timeoutMs: uploadTimeoutMs(body) })
}
