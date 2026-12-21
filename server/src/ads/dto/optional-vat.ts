import { applyDecorators } from '@nestjs/common'
import { Transform } from 'class-transformer'
import { IsBoolean, IsOptional } from 'class-validator'

// Multipart: пустая строка снимает выбор, отсутствие поля сохраняет прежний НДС.
export function OptionalVat() {
  return applyDecorators(
    IsOptional(),
    Transform(({ value }: { value: unknown }) => {
      if (value === '') return null
      if (value === 'true') return true
      if (value === 'false') return false
      return value
    }),
    IsBoolean()
  )
}
