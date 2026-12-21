'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { CatalogFiltersState, FeatureFilterValue, FeatureFiltersMap } from '../types/filter.types'
import {
  EMPTY_STATE,
  FEATURES_PARAM,
  isEmptyFeatureValue,
  parseCatalogFiltersFromSearchParams
} from '../utils/parse-catalog-filters'

// Парсинг URL -> CatalogFiltersState (readStateFromParams) вынесен в
// ../utils/parse-catalog-filters.ts — тот файл без 'use client' и его же
// использует серверный компонент страницы каталога для SSR первой страницы
// выдачи (см. S1 в ROADMAP.md), чтобы резолвить фильтры из searchParams
// точно так же, как это делает этот хук после гидратации.

const writeStateToParams = (state: CatalogFiltersState, base: URLSearchParams): URLSearchParams => {
  const params = new URLSearchParams(base.toString())

  const scalarEntries: [string, string | undefined][] = [
    ['sortBy', state.sortBy],
    ['unit', state.unit],
    ['minPrice', state.minPrice],
    ['maxPrice', state.maxPrice],
    ['vat', state.vat],
    ['regionIsoCode', state.regionIsoCode],
    ['localityFiasId', state.localityFiasId],
    ['sellerType', state.sellerType],
    ['lat', state.lat],
    ['lng', state.lng],
    ['radiusKm', state.radiusKm],
    ['originLabel', state.originLabel]
  ]

  for (const [key, value] of scalarEntries) {
    if (value === undefined || value === '') {
      params.delete(key)
    } else {
      params.set(key, value)
    }
  }

  if (Object.keys(state.features).length) {
    params.set(FEATURES_PARAM, JSON.stringify(state.features))
  } else {
    params.delete(FEATURES_PARAM)
  }

  return params
}

type ScalarPatch = Partial<
  Pick<
    CatalogFiltersState,
    | 'sortBy'
    | 'unit'
    | 'minPrice'
    | 'maxPrice'
    | 'vat'
    | 'regionIsoCode'
    | 'localityFiasId'
    | 'sellerType'
    | 'lat'
    | 'lng'
    | 'radiusKm'
    | 'originLabel'
  >
>

interface UseCatalogFiltersOptions {
  // true (по умолчанию) — каждое изменение сразу летит в URL, как и раньше
  // (десктопный сайдбар, CatalogSort). false — используется мобильным
  // полноэкранным окном фильтра (FilterModal): изменения копятся локально
  // и применяются в URL одним router.push разом, по вызову apply() (кнопка
  // "Показать") — иначе выбор/ввод в любом поле сразу дёргал бы переход и
  // рефетч объявлений, что на мобилке неудобно и нелогично.
  immediate?: boolean
}

// Читает и обновляет параметры фильтра каталога прямо в URL
// (?sortBy=&unit=&minPrice=&maxPrice=&features=), тем же способом, каким
// уже работают ?search= и ?category= в AdsClient/SearchBar — так что
// отфильтрованный каталог остаётся обычной шарабельной ссылкой.
export function useCatalogFilters(options: UseCatalogFiltersOptions = {}) {
  const { immediate = true } = options

  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const urlState = useMemo(() => parseCatalogFiltersFromSearchParams(searchParams), [searchParams])

  // Состояние управляет отображением формы; ref хранит последнюю правку для
  // apply(), который может быть вызван сразу после update() в том же тике.
  const draftRef = useRef<CatalogFiltersState>(urlState)
  const pendingCategoryRef = useRef<string | undefined>(undefined)
  const [draft, setDraft] = useState({ source: urlState, state: urlState })

  useEffect(() => {
    draftRef.current = urlState
    pendingCategoryRef.current = undefined
  }, [urlState])

  const state = !immediate && draft.source === urlState ? draft.state : urlState

  const push = useCallback(
    (params: URLSearchParams) => {
      // Смена любого фильтра — это фактически новый поиск, начинаем с
      // первой страницы.
      params.delete('page')
      router.push(`${pathname}?${params.toString()}`, { scroll: false })
    },
    [router, pathname]
  )

  const update = useCallback(
    (patch: ScalarPatch) => {
      if (!immediate) {
        draftRef.current = { ...draftRef.current, ...patch }
        setDraft({ source: urlState, state: draftRef.current })
        return
      }

      push(writeStateToParams({ ...urlState, ...patch }, searchParams))
    },
    [immediate, urlState, searchParams, push]
  )

  const setFeatureValue = useCallback(
    (name: string, value: FeatureFilterValue | undefined, legacyKeys: readonly string[] = []) => {
      const nextFeatures: FeatureFiltersMap = { ...(immediate ? urlState.features : draftRef.current.features) }

      for (const alias of legacyKeys) delete nextFeatures[alias]

      if (value === undefined || isEmptyFeatureValue(value)) {
        delete nextFeatures[name]
      } else {
        nextFeatures[name] = value
      }

      if (!immediate) {
        draftRef.current = { ...draftRef.current, features: nextFeatures }
        setDraft({ source: urlState, state: draftRef.current })
        return
      }

      push(writeStateToParams({ ...urlState, features: nextFeatures }, searchParams))
    },
    [immediate, urlState, searchParams, push]
  )

  // Выбор категории в SubcategoryList — не патч query-параметров, а переход
  // на другой путь каталога, поэтому живёт отдельно от update(). В
  // immediate-режиме — обычная навигация сразу же (как и было раньше). В
  // отложенном — только запоминаем путь, реальный переход происходит в
  // apply().
  const selectCategory = useCallback(
    (fullPath: string) => {
      if (!immediate) {
        pendingCategoryRef.current = fullPath
        setDraft({ source: urlState, state: draftRef.current })
        return
      }

      router.push(`/catalog/${fullPath}`)
    },
    [immediate, router, urlState]
  )

  const reset = useCallback(() => {
    if (!immediate) {
      draftRef.current = EMPTY_STATE
      pendingCategoryRef.current = undefined
      setDraft({ source: urlState, state: draftRef.current })
      return
    }

    push(writeStateToParams(EMPTY_STATE, searchParams))
  }, [immediate, searchParams, push, urlState])

  // Разово переносит накопленный буфер в URL — вызывается кнопкой
  // "Показать" в мобильном окне фильтра. В immediate-режиме не нужна —
  // изменения там и так применяются сразу же. Читает draftRef напрямую
  // (не state/draft из рендера), поэтому корректно подхватывает и
  // изменение, сделанное синхронно прямо перед вызовом (см. FilterModal).
  const apply = useCallback(() => {
    if (immediate) return

    if (pendingCategoryRef.current) {
      // Смена категории — как и раньше в SubcategoryList — начинает с
      // чистого листа: остальные фильтры категорийно-специфичны
      // (features) и не обязаны иметь смысл в другой категории.
      router.push(`/catalog/${pendingCategoryRef.current}`)
      return
    }

    push(writeStateToParams(draftRef.current, searchParams))
  }, [immediate, searchParams, push, router])

  const hasActiveFilters = Boolean(
    state.unit ||
    state.minPrice ||
    state.maxPrice ||
    state.vat ||
    state.regionIsoCode ||
    state.localityFiasId ||
    state.sellerType ||
    (state.lat && state.lng) ||
    Object.keys(state.features).length
  )

  return { ...state, update, setFeatureValue, selectCategory, apply, reset, hasActiveFilters }
}
