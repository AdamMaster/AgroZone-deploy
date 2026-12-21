'use client'

import { useAdStore, useAppModal } from '@/store'
import { zodResolver } from '@hookform/resolvers/zod'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'

import { useCategoryFeatures } from '@/components/features/categories/hooks/use-category-features'
import {
  AddressInput,
  Button,
  ButtonBack,
  Field,
  FieldButton,
  FieldError,
  FieldGroup,
  Heading,
  Input,
  InputGroup,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui'
import { Checkbox } from '@/components/ui/checkbox'
import { Textarea } from '@/components/ui/textarea'

import { PRICE_UNITS } from '@/shared/constants/units'
import { useProfile } from '@/shared/hooks'
import { findCategoryById, formatPhoneNumber, getPathToCategory } from '@/shared/utils'

import { CreateAdSchema, DRAFT_REQUIRED_FIELDS, DraftAdFieldsSchema, TypeCreateAdSchema } from '../schemes'
import { ICategory, ICategoryFeature } from '../types/ad.types'
import { validateFeatureBounds } from '../utils/feature-bounds'
import { normalizeFeatureUnits, restoreSellerUnits } from '../utils/normalize-feature-units'
import { isLooseSupply, packageLabel } from '../utils/packaging'
import { reconcileCategoryFeatures } from '../utils/reconcile-category-features'
import { CategoryBreadcrumbs } from './category-breadcrumbs'
import { CategoryCascader } from './category-cascader'
import { DynamicField } from './dynamic-field'
import { PhotoUploader } from './photo-uploader'
import { RejectionReason } from './rejection-reason'

interface AdFormProps {
  categories: ICategory[]
  initialData?: TypeCreateAdSchema
  isSubmitting?: boolean
  isSaveDrafting?: boolean
  rejectionReason?: string
  // Сохранение правок отправляет объявление на повторную проверку (оно
  // было опубликовано или отклонено) — подпись кнопки должна об этом сказать.
  sendsToReviewOnSave?: boolean
  // Редактируемое объявление всё ещё черновик (см. AdEdit) — тогда, как и
  // при создании, есть смысл в "сохранить и выйти" вместо обычного
  // "Сохранить": черновик и так не опубликован, продолжать его дозаполнять
  // потом — нормальный сценарий. Для уже опубликованного/отклонённого
  // объявления не используется — там только обычный сабмит.
  isDraft?: boolean
  onSubmit: (values: TypeCreateAdSchema) => void
  // «Сохранить и опубликовать» — только когда сохранение само объявление не
  // публикует (черновик, архив, истёкшее).
  onSubmitAndPublish?: (values: TypeCreateAdSchema) => void
  onSaveDraft?: (values: Partial<TypeCreateAdSchema>) => void
}

export const AdForm = ({
  categories,
  initialData,
  isSubmitting,
  isSaveDrafting,
  rejectionReason,
  sendsToReviewOnSave,
  isDraft,
  onSubmit,
  onSubmitAndPublish,
  onSaveDraft
}: AdFormProps) => {
  const isEdit = !!initialData
  const [chosenFeatures, setFeatures] = useState<ICategoryFeature[]>([])
  const [chosenUnits, setPriceUnits] = useState<string[]>(['ITEM'])
  const { features: editFeatures } = useCategoryFeatures(initialData?.categoryId)
  const features = isEdit ? editFeatures : chosenFeatures
  const editUnits = initialData?.categoryId
    ? findCategoryById(categories, initialData.categoryId)?.priceUnits
    : undefined
  const units = editUnits?.length ? editUnits : chosenUnits
  const priceUnits = initialData?.unit && !units.includes(initialData.unit) ? [...units, initialData.unit] : units
  const [step, setStep] = useState(isEdit ? 2 : 1)
  // Идёт сжатие выбранных фото (см. PhotoUploader) — отправлять форму или
  // сохранять черновик рано, иначе новые снимки в запрос не попадут.
  const [isPhotosProcessing, setIsPhotosProcessing] = useState(false)
  const { user } = useProfile()
  const categoryPath = useAdStore(state => state.categoryPath)
  const setCategoryPath = useAdStore(state => state.setCategoryPath)
  const router = useRouter()
  const title = isEdit ? 'Редактирование' : 'Новое объявление'
  const submitButtonText = sendsToReviewOnSave
    ? 'Сохранить и отправить на проверку'
    : isEdit
      ? 'Сохранить'
      : 'Опубликовать'
  const isPremium = user?.role === 'PREMIUM'
  const { onOpen } = useAppModal()

  const form = useForm<TypeCreateAdSchema>({
    resolver: zodResolver(CreateAdSchema),
    defaultValues: {
      title: '',
      images: [],
      price: undefined,
      priceFrom: false,
      address: '',
      lat: 0,
      lng: 0,
      phone: '',
      description: '',
      categoryId: '',
      ...initialData,
      categoryFeatures: restoreSellerUnits(initialData?.categoryFeatures ?? {})
    }
  })

  useEffect(() => {
    if (!initialData && user?.primaryPhone && !form.getValues('phone')) {
      form.setValue('phone', formatPhoneNumber(user.primaryPhone))
    }
  }, [user, initialData, form])

  const categoryId = useWatch({ control: form.control, name: 'categoryId' })
  const pack = features.find(f => f.aliases)
  const packaging = useWatch({
    control: form.control,
    name: `categoryFeatures.${pack?.name ?? 'packaging_type'}` as const
  })
  const loose = isLooseSupply(packaging, pack?.aliases)
  const visible = features.filter(f => {
    if (f.perPack && loose) return false
    if (!f.additional && !f.legacy) return true
    if (f.perPack && (!pack || (Array.isArray(packaging) ? packaging.length > 0 : !!packaging))) return true
    const saved = form.getValues('categoryFeatures')?.[f.name]
    return saved != null && saved !== '' && (!Array.isArray(saved) || saved.length > 0)
  })
  const mainFields = visible.map(f => packageLabel(f, packaging, pack?.aliases))

  const handleBack = () => {
    setStep(1)
    form.setValue('categoryId', '')
    form.setValue('categoryFeatures', {})
  }

  const withNormalizedUnits = <T extends { categoryFeatures?: Record<string, unknown> }>(values: T): T => ({
    ...values,
    categoryFeatures: normalizeFeatureUnits(values.categoryFeatures, features, initialData?.categoryFeatures)
  })

  const canSaveDraft = (!isEdit || isDraft) && !!onSaveDraft
  // Черновик не проходит полную проверку формы — только название и категорию;
  // trigger показывает ошибку у этих полей, остальные не трогает.
  const handleSaveDraft =
    onSaveDraft &&
    (async () => {
      const values = form.getValues()

      if (!DraftAdFieldsSchema.safeParse(values).success) {
        await form.trigger(DRAFT_REQUIRED_FIELDS)
        return
      }

      form.clearErrors('categoryFeatures')
      if (!validateFeatureBounds(values.categoryFeatures, features, form.setError)) return
      onSaveDraft(withNormalizedUnits(values))
    })
  const handleSubmitForm = form.handleSubmit(values => {
    if (!validateFeatureBounds(values.categoryFeatures, features, form.setError)) return
    return onSubmit(withNormalizedUnits(values))
  })
  const handleSubmitAndPublish =
    onSubmitAndPublish &&
    form.handleSubmit(values => {
      if (!validateFeatureBounds(values.categoryFeatures, features, form.setError)) return
      return onSubmitAndPublish(withNormalizedUnits(values))
    })

  const handleTopBarBack = () => {
    if (isEdit) return router.push('/profile/settings/ads')
    if (step > 1) return handleBack()
    return router.back()
  }

  useEffect(() => {
    if (isEdit && initialData?.categoryId) {
      const path = getPathToCategory(categories, initialData.categoryId)

      const pathNames = path.map(id => findCategoryById(categories, id)?.name).filter(Boolean) as string[]

      setCategoryPath(pathNames)
    }
  }, [isEdit, initialData, categories, setCategoryPath])

  return (
    <div className='relative'>
      <div className='sticky top-0 z-10 -mx-4 mb-4 flex items-center justify-between bg-white px-4 md:hidden dark:bg-neutral-800'>
        <ButtonBack onClick={handleTopBarBack} className='-translate-x-4' />
        {step === 2 &&
          (canSaveDraft ? (
            <button
              type='button'
              className='text-sm font-medium text-gray-500 disabled:opacity-50'
              disabled={isSaveDrafting || isPhotosProcessing}
              onClick={handleSaveDraft}
            >
              Сохранить и выйти
            </button>
          ) : (
            <button
              type='button'
              className='text-sm font-medium text-gray-500 disabled:opacity-50'
              disabled={isSubmitting || isPhotosProcessing}
              onClick={handleSubmitForm}
            >
              {submitButtonText}
            </button>
          ))}
      </div>

      {step > 1 && (
        <div className='absolute top-0 -left-18 hidden h-full md:block'>
          <ButtonBack
            className='sticky top-4'
            onClick={() => {
              if (isEdit) {
                return router.push('/profile/settings/ads')
              }
              return handleBack()
            }}
          />
        </div>
      )}

      <div className='mb-6 flex flex-col gap-2 md:mb-8'>
        <Heading level={1}>{title}</Heading>
        {step > 1 && (
          <CategoryBreadcrumbs items={categoryPath.map(name => ({ name }))} className='hidden py-0! sm:flex' />
        )}
        {rejectionReason && <RejectionReason className='mt-2' text={rejectionReason} />}
      </div>

      <form className='space-y-5'>
        {step === 1 && (
          <CategoryCascader
            categories={categories}
            form={form}
            onCategorySelect={(selectedFeatures, selectedPriceUnits) => {
              // Реконсилируем ДО setFeatures — features (state) тут ещё
              // старая категория, ровно то, что нужно для сравнения "что
              // осталось в обеих категориях" (см. reconcileCategoryFeatures).
              const reconciled = reconcileCategoryFeatures(
                form.getValues('categoryFeatures'),
                features,
                selectedFeatures
              )
              form.setValue('categoryFeatures', reconciled)
              setFeatures(selectedFeatures)
              setPriceUnits(selectedPriceUnits)
              form.setValue('unit', selectedPriceUnits[0] ?? 'ITEM')
            }}
          />
        )}
        {step === 2 && (
          <div>
            <FieldGroup className='space-y-4'>
              <Controller
                name='title'
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid} isInvalid={fieldState.invalid}>
                    <InputGroup>
                      <Label>Название объявления</Label>
                      <Input className='h-11 sm:h-12' {...field} />
                    </InputGroup>
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <div className='grid grid-cols-[1fr_auto] gap-3'>
                <Controller
                  name='price'
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid} isInvalid={fieldState.invalid}>
                      <InputGroup>
                        <div className='mb-2.5 flex h-3.5 items-center gap-3 sm:mb-3'>
                          <Label className='mb-0 sm:mb-0'>Цена</Label>
                          <Controller
                            name='priceFrom'
                            control={form.control}
                            render={({ field: from }) => (
                              <label className='inline-flex cursor-pointer items-center gap-2 text-sm leading-none'>
                                <Checkbox checked={!!from.value} onCheckedChange={from.onChange} />
                                <span>От</span>
                              </label>
                            )}
                          />
                        </div>
                        <Input
                          className='h-11 sm:h-12'
                          {...field}
                          value={field.value ?? ''}
                          type='number'
                          placeholder='₽'
                        />
                      </InputGroup>
                      {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                    </Field>
                  )}
                />
                <Controller
                  name='unit'
                  control={form.control}
                  render={({ field }) => (
                    <Field>
                      <InputGroup>
                        <Label>Единица</Label>
                        <Select
                          value={field.value ?? priceUnits[0] ?? 'ITEM'}
                          onValueChange={(val: string | null) => field.onChange(val ?? 'ITEM')}
                        >
                          <SelectTrigger className='! h-11! px-4 sm:h-12!'>
                            <SelectValue placeholder='Единица цены'>
                              {(value: string | null) => (value ? (PRICE_UNITS[value] ?? value) : 'Единица цены')}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent alignItemWithTrigger={false} align='start'>
                            {priceUnits.map(unit => (
                              <SelectItem key={unit} value={unit} className='rounded-none px-4'>
                                {PRICE_UNITS[unit] ?? unit}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </InputGroup>
                    </Field>
                  )}
                />
              </div>
              <Controller
                name='vatIncluded'
                control={form.control}
                render={({ field }) => (
                  <fieldset>
                    <legend className='mb-2 text-sm font-medium'>НДС</legend>
                    <div className='flex gap-2'>
                      {[true, false].map(value => {
                        const selected = field.value === value
                        return (
                          <button
                            key={String(value)}
                            type='button'
                            aria-pressed={selected}
                            onClick={() => field.onChange(selected ? null : value)}
                            className='border-border bg-background hover:bg-muted aria-pressed:border-secondary aria-pressed:bg-secondary min-h-11 rounded-full border px-4 py-2 text-sm aria-pressed:text-white'
                          >
                            {value ? 'С НДС' : 'Без НДС'}
                          </button>
                        )
                      })}
                    </div>
                  </fieldset>
                )}
              />
              <Controller
                name='description'
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid} isInvalid={fieldState.invalid}>
                    <InputGroup>
                      <Label>Описание</Label>
                      <Textarea {...field} className='w-full border p-4' />
                    </InputGroup>
                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              <PhotoUploader
                control={form.control}
                name='images'
                maxFiles={user?.maxUploadLimit ?? 5}
                isPremium={isPremium}
                onProcessingChange={setIsPhotosProcessing}
              />
              <Controller
                name='address'
                control={form.control}
                render={({ field, fieldState }) => (
                  // <MapAd
                  //   value={{
                  //     address: field.value,
                  //     lat: form.watch('lat'),
                  //     lng: form.watch('lng')
                  //   }}
                  //   onChange={v => {
                  //     form.setValue('lat', v.lat ?? 0)
                  //     form.setValue('lng', v.lng ?? 0)
                  //     field.onChange(v.address)
                  //   }}
                  //   error={fieldState.error?.message}
                  // />
                  <AddressInput
                    value={field.value}
                    error={fieldState.error?.message}
                    onChange={geoData => {
                      field.onChange(geoData.address)
                      form.setValue('lat', geoData.lat)
                      form.setValue('lng', geoData.lng)
                      form.setValue('region', geoData.region)
                      form.setValue('regionIsoCode', geoData.regionIsoCode)
                      form.setValue('locality', geoData.locality)
                      form.setValue('localityFiasId', geoData.localityFiasId)
                    }}
                  />
                )}
              />
              <Controller
                name='phone'
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid} isInvalid={fieldState.invalid}>
                    <InputGroup>
                      <Label>Номер телефона</Label>

                      <div className='relative w-full'>
                        <Input
                          className='h-11 sm:h-12'
                          {...field}
                          value={field.value ?? ''}
                          type='tel'
                          readOnly
                          placeholder='+7 (999) 999-99-99'
                        />
                        <FieldButton
                          onClick={() =>
                            onOpen('add-phone', {
                              phones: user?.phones ?? [],
                              onSuccessComplete: (phone: string) => {
                                form.setValue('phone', formatPhoneNumber(phone))
                              }
                            })
                          }
                        >
                          {user?.primaryPhone ? 'Использовать другой номер' : 'Добавить номер'}
                        </FieldButton>
                      </div>
                    </InputGroup>

                    {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                  </Field>
                )}
              />
              {mainFields.map(f => (
                <DynamicField key={f.name} feature={f} control={form.control} />
              ))}
            </FieldGroup>
          </div>
        )}

        <div className='flex gap-1'>
          {step > 1 && !isEdit && (
            <Button
              className='hidden h-11 px-5 sm:flex sm:h-12'
              variant='outline'
              size='lg'
              type='button'
              onClick={() => handleBack()}
            >
              Назад
            </Button>
          )}
          {step === 1 && (
            <Button
              className='h-11 px-5 sm:h-12'
              variant='secondary'
              size='lg'
              type='button'
              onClick={() => {
                if (!form.getValues('categoryId')) {
                  form.setValue('categoryId', 'cat_001g8zu')
                  form.setValue('unit', 'ITEM')
                  setPriceUnits(['ITEM'])
                  setFeatures([])
                }
                setStep(2)
              }}
            >
              {categoryId ? 'Продолжить' : 'Продолжить в разделе «Прочее»'}
            </Button>
          )}
          {step === 2 && (
            <div className='flex gap-1'>
              {isEdit && (
                <Button className='h-11 px-5 sm:h-12' variant='outline'>
                  <Link className='flex h-full items-center justify-center' href='/profile/settings/ads'>
                    Отмена
                  </Link>
                </Button>
              )}
              {/* У черновика обычное «Сохранить» ничего бы не меняло (он остался бы
                  черновиком) — вместо него «Сохранить и опубликовать». */}
              {!(isDraft && handleSubmitAndPublish) && (
                <Button
                  className='h-11 px-5 sm:h-12'
                  variant='secondary'
                  size='lg'
                  type='button'
                  disabled={isSubmitting || isPhotosProcessing}
                  onClick={handleSubmitForm}
                >
                  {submitButtonText}
                </Button>
              )}
              {canSaveDraft && (
                <Button
                  className='h-11 px-5 sm:h-12'
                  variant={isEdit ? 'secondary' : 'outline'}
                  size='lg'
                  type='button'
                  disabled={isSaveDrafting || isPhotosProcessing}
                  onClick={handleSaveDraft}
                >
                  {isEdit ? 'Сохранить' : 'Сохранить как черновик'}
                </Button>
              )}
              {handleSubmitAndPublish && (
                <Button
                  className='h-11 px-5 sm:h-12'
                  variant='secondary'
                  size='lg'
                  type='button'
                  disabled={isSubmitting || isPhotosProcessing}
                  onClick={handleSubmitAndPublish}
                >
                  Сохранить и опубликовать
                </Button>
              )}
            </div>
          )}
        </div>
      </form>
    </div>
  )
}
