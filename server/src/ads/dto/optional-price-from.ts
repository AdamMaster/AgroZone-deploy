import { applyDecorators } from '@nestjs/common'
import { Transform } from 'class-transformer'
import { IsBoolean, IsOptional } from 'class-validator'

export function OptionalPriceFrom() {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => {
      if (value === 'true') return true
      if (value === 'false' || value === null) return false
      return value
    }),
    IsOptional(),
    IsBoolean()
  )
}
