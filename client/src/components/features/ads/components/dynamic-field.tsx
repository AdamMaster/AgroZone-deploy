import { useState } from 'react'
import { Control, Controller, ControllerRenderProps } from 'react-hook-form'

import {
  Checkbox,
  Field,
  FieldError,
  Input,
  InputGroup,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui'

import { normalizeUnit } from '@/shared/utils/unit-conversion'

import { TypeCreateAdSchema } from '../schemes'
import { ICategoryFeature } from '../types/ad.types'
import { NUMERIC_FEATURE_INPUT_CLASS } from '../utils/numeric-field-styles'
import { selectedOptions } from '../utils/packaging'
import { PackageValuesInput } from './package-values-input'

interface DynamicFieldProps {
  feature: ICategoryFeature
  control: Control<TypeCreateAdSchema>
}

export const DynamicField = ({ feature, control }: DynamicFieldProps) => {
  return (
    <Controller
      name={`categoryFeatures.${feature.name}`}
      control={control}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid} className='group mb-4' isInvalid={fieldState.invalid}>
          <InputGroup>
            {feature.type !== 'BOOLEAN' && <Label>{feature.label}</Label>}

            {feature.type === 'SELECT' ? (
              <Select
                onValueChange={(val: string | null) => {
                  field.onChange(val === 'none' ? null : val)
                }}
                value={selectedOptions(feature, field.value).selected[0] ?? null}
              >
                <SelectTrigger className='h-11! px-4 sm:h-12!'>
                  <SelectValue placeholder='Не выбрано' />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false} align='start'>
                  <SelectItem value='none' className='rounded-none px-4'>
                    Не выбрано
                  </SelectItem>
                  {selectedOptions(feature, field.value).options.map((opt: string) => (
                    <SelectItem key={opt} value={String(opt)} className='rounded-none px-4'>
                      {opt}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : feature.type === 'MULTI_SELECT' ? (
              <div className='flex flex-wrap gap-1'>
                {selectedOptions(feature, field.value).options.map(option => {
                  const values = selectedOptions(feature, field.value).selected
                  const checked = values.includes(option)

                  return (
                    <button
                      key={option}
                      type='button'
                      onClick={() => {
                        if (checked) {
                          field.onChange(values.filter(v => v !== option))
                        } else {
                          field.onChange([...values, option])
                        }
                      }}
                      className={`rounded-full border px-4 py-2 text-sm transition-colors ${
                        checked
                          ? 'border-secondary bg-secondary text-white'
                          : 'border-border bg-background hover:bg-muted'
                      }`}
                    >
                      {option}
                    </button>
                  )
                })}
              </div>
            ) : feature.type === 'BOOLEAN' ? (
              <label className='flex items-center gap-2'>
                <Checkbox checked={!!field.value} onCheckedChange={field.onChange} className='size-5' />
                <span className='text-sm'>{feature.label}</span>
              </label>
            ) : feature.type === 'NUMBER' ? (
              // Калибр допускает значения с «+», варианты фасовки — положительные числа.
              feature.name === 'caliber' ? (
                <CaliberInput field={field} unit={feature.units?.[0]} />
              ) : (
                <div
                  className={
                    feature.perPack
                      ? 'flex flex-col items-start gap-2 sm:flex-row sm:flex-wrap'
                      : 'flex flex-wrap items-center gap-2'
                  }
                >
                  {feature.perPack ? (
                    <PackageValuesInput value={field.value} onChange={field.onChange} label={feature.label} />
                  ) : (
                    <Input
                      className={NUMERIC_FEATURE_INPUT_CLASS}
                      {...field}
                      type='number'
                      step='any'
                      value={field.value === null || field.value === undefined ? '' : String(field.value)}
                      onChange={e => {
                        const val = e.target.value
                        field.onChange(val === '' ? null : Number(val))
                      }}
                    />
                  )}
                  {!!feature.units?.length &&
                    (feature.units.length === 1 ? (
                      <span className='shrink-0 text-sm text-gray-500'>{feature.units[0]}</span>
                    ) : (
                      <Controller
                        name={`categoryFeatures.${feature.name}__unit`}
                        control={control}
                        render={({ field: unitField }) => (
                          <div className='flex min-h-11 max-w-full flex-wrap items-center gap-1 sm:min-h-12'>
                            {feature.units!.map(u => {
                              const selected =
                                normalizeUnit(String(unitField.value ?? feature.units![0]), feature.unitAliases) === u

                              return (
                                <button
                                  key={u}
                                  type='button'
                                  onClick={() => unitField.onChange(u)}
                                  className={`h-10 min-w-10 rounded-[100px] border px-3 py-2 text-sm whitespace-nowrap transition-colors ${
                                    selected
                                      ? 'border-secondary bg-secondary text-white'
                                      : 'border-border bg-background hover:bg-muted'
                                  }`}
                                >
                                  {u}
                                </button>
                              )
                            })}
                          </div>
                        )}
                      />
                    ))}
                </div>
              )
            ) : (
              <Input
                className='h-11! px-4 sm:h-12!'
                {...field}
                type='text'
                value={field.value === null || field.value === undefined ? '' : String(field.value)}
                onChange={e => {
                  const val = e.target.value
                  field.onChange(val === '' ? null : val)
                }}
              />
            )}
          </InputGroup>

          {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
        </Field>
      )}
    />
  )
}

interface CaliberInputProps {
  field: ControllerRenderProps<TypeCreateAdSchema, `categoryFeatures.${string}`>
  unit?: string
}

// Значение может быть уже сохранённым массивом строк (["45+", "55+", "65"])
// или — для объявлений, созданных до этой доработки — голым числом (65).
// Приводим оба случая к тому, что реально показывается в текстовом поле.
const caliberValueToText = (value: unknown): string => {
  if (Array.isArray(value)) return value.join(', ')
  if (value === null || value === undefined || value === '') return ''
  return String(value)
}

// Разбирает то, что продавец напечатал, в массив строк для сохранения.
// Разделителем считается и запятая, и пробел (в любом сочетании и любом
// количестве подряд) — обсуждали с пользователем: печатать через пробел
// быстрее (не нужно тянуться к запятой, особенно с телефона), а через
// запятую привычнее и однозначнее читается как список, а не диапазон;
// решили поддержать оба варианта сразу, а не выбирать один. То есть
// "45+, 55, 65", "45+ 55 65" и "45+,55 65" разбираются одинаково.
// Дальше — отбрасывает пустые куски и всё, что не выглядит как "число" или
// "число+" (защита от мусора, который мог проскочить через фильтр ввода при
// вставке текста мышью/со сканера штрих-кодов и т.п.), убирает дубликаты,
// сохраняя порядок первого появления.
const parseCaliberInput = (text: string): string[] => {
  const seen = new Set<string>()
  const result: string[] = []

  for (const rawToken of text.split(/[,\s]+/)) {
    const token = rawToken.trim()
    if (!token || !/^\d+\+?$/.test(token)) continue
    if (seen.has(token)) continue
    seen.add(token)
    result.push(token)
  }

  return result
}

const CaliberInput = ({ field, unit }: CaliberInputProps) => {
  const [text, setText] = useState(() => caliberValueToText(field.value))

  // Синхронизация с внешним изменением значения формы (сброс формы,
  // переключение категории и т.п.) — тот же приём, что у NumberRangeField в
  // filter-feature-field.tsx: сравнение прямо в теле рендера, а не в
  // useEffect (правило react-hooks/set-state-in-effect включено в проекте).
  // Проверка "!== text" — чтобы не перетирать то, что продавец печатает
  // прямо сейчас, ещё не закоммиченное через onBlur (например, лишний
  // пробел после запятой, который parseCaliberInput бы просто убрал).
  const externalText = caliberValueToText(field.value)
  const [prevExternalText, setPrevExternalText] = useState(externalText)
  if (externalText !== prevExternalText && externalText !== text) {
    setPrevExternalText(externalText)
    setText(externalText)
  }

  return (
    <div className='flex items-center gap-2'>
      <Input
        className='h-11! px-4 sm:h-12!'
        value={text}
        onChange={e => setText(e.target.value.replace(/[^\d,+\s]/g, ''))}
        onBlur={() => field.onChange(parseCaliberInput(text))}
        placeholder='Например: 45+, 55+, 65'
        inputMode='text'
      />
      {unit && <span className='shrink-0 text-sm text-gray-500'>{unit}</span>}
    </div>
  )
}
