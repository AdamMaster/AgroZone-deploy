import { BadRequestException } from '@nestjs/common'

import { Prisma } from '@/generated/prisma/client'

import {
  canonicalUnit,
  compatibleUnits,
  normalizeUnits,
  unitDefinition,
  unitSpellings
} from '@/categories/measurement-units'

export function numericFeatureFilter(key: string, units: string[] = [], range: object): Prisma.Sql | undefined {
  const { min, max, unit: requestedUnit = units[0] } = range as { min?: unknown; max?: unknown; unit?: unknown }
  const allowed = normalizeUnits(units)
  const unit = typeof requestedUnit === 'string' ? canonicalUnit(requestedUnit) : requestedUnit
  if (min === undefined && max === undefined) return
  if (typeof min === 'number' && typeof max === 'number' && min > max) return Prisma.sql`FALSE`
  if ([min, max].some(bound => bound !== undefined && !Number.isFinite(bound))) {
    throw new BadRequestException('Некорректная граница диапазона')
  }
  if (unit !== undefined && (typeof unit !== 'string' || !allowed.includes(unit))) {
    throw new BadRequestException('Недопустимая единица измерения')
  }

  const field = Prisma.sql`ads.features->${key}::text`
  const values = Prisma.sql`CASE WHEN jsonb_typeof(${field}) = 'array' THEN ${field} ELSE jsonb_build_array(${field}) END`
  // Калибр может храниться массивом строк вида «45+». Обе границы относятся к одному элементу.
  const number = Prisma.sql`CASE WHEN elem.value ~ '^-?[0-9]+([.][0-9]+)?[+]?$'
    THEN rtrim(elem.value, '+')::numeric END`
  let measured = number
  let factor = 1
  if (typeof unit === 'string') {
    factor = unitDefinition(unit).factor
    const saved = Prisma.sql`ads.features->>${key + '__unit'}::text`
    // Missing units can only be inferred when all choices measure the same quantity.
    const source = allowed.every(u => compatibleUnits(u, unit))
      ? Prisma.sql`COALESCE(${saved}, ${allowed[0]}::text)`
      : saved
    const cases = allowed
      .filter(u => compatibleUnits(u, unit))
      .flatMap(u =>
        unitSpellings(u).map(spelling => Prisma.sql`WHEN ${spelling}::text THEN ${unitDefinition(u).factor}::numeric`)
      )
    // Old livestock listings could specify heads as pieces.
    if (key === 'quantity' && unit === 'гол.' && !allowed.includes('шт.'))
      cases.push(Prisma.sql`WHEN 'шт.' THEN 1::numeric`)
    const sourceFactor = Prisma.sql`CASE ${source} ${Prisma.join(cases, ' ')} END`
    const storedMeasurement = Prisma.sql`(${number}) * (${sourceFactor})`
    const sellerUnit = Prisma.sql`ads.features->>${key + '__sellerUnit'}::text`
    const sellerRaw = Prisma.sql`ads.features->${key + '__sellerValue'}::text`
    const sellerNumber = Prisma.sql`CASE WHEN jsonb_typeof(${sellerRaw}) = 'number' THEN (${sellerRaw})::text::numeric END`
    const sellerMeasurement = Prisma.sql`(${sellerNumber}) * (CASE ${sellerUnit} ${Prisma.join(cases, ' ')} END)`
    // Historical clients rounded canonical values to 2 decimals. Prefer the
    // original seller measurement only when compatible and consistent with
    // that rounding; arrays always use the selected unit of their elements.
    measured = Prisma.sql`CASE
      WHEN jsonb_typeof(${field}) <> 'array'
       AND abs((${sellerMeasurement}) - (${storedMeasurement})) <= (${sourceFactor}) * 0.005
      THEN ${sellerMeasurement}
      ELSE ${storedMeasurement}
    END`
  }
  const bounds: Prisma.Sql[] = []
  if (min !== undefined) bounds.push(Prisma.sql`n >= ${min}::numeric * ${factor}::numeric`)
  if (max !== undefined) bounds.push(Prisma.sql`n <= ${max}::numeric * ${factor}::numeric`)
  return Prisma.sql`EXISTS (SELECT 1 FROM jsonb_array_elements_text(${values}) AS elem(value)
    CROSS JOIN LATERAL (SELECT ${measured} AS n) AS measurement WHERE ${Prisma.join(bounds, ' AND ')})`
}
