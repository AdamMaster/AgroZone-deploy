import { applyDecorators } from '@nestjs/common'
import { Transform } from 'class-transformer'
import { IsNumber, IsOptional, Max, Min } from 'class-validator'

/** In a PATCH, omitted means unchanged; blank or null explicitly clears the price. */
export function OptionalAdPrice() {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) => {
      if (value === null || value === undefined) return value
      if (typeof value !== 'string') return value
      const text = value.trim().replace(',', '.')
      if (!text) return null
      return /^\d+(?:\.\d+)?$/.test(text) ? Number(text) : value
    }),
    IsOptional(),
    IsNumber(),
    Min(0),
    Max(Number.MAX_SAFE_INTEGER)
  )
}
