import { it, expect } from '@jest/globals'
import type { CategoryFeature } from '@/generated/prisma/client'
import { catalogFeatures, filterOptions, isPackaging } from './catalog-features'
import { categoryProfiles } from './catalog-profiles'

it('places package size directly after packaging in each applicable profile', () => {
  let checked = 0
  for (const id of categoryProfiles.keys()) {
    const name = categoryProfiles.get(id)?.main.split(' ').find(isPackaging)
    if (!name) continue
    const pack = { name, type: 'SELECT', options: ['Мешок'], units: [] } as CategoryFeature
    const fields = catalogFeatures(id, [pack])
    const packaging = fields.findIndex(field => field.aliases)
    if (packaging < 0) continue
    expect(fields[packaging].type).toBe('MULTI_SELECT')
    const sizes = fields.filter(field => field.perPack)
    if (!sizes.length) continue
    expect(fields.slice(packaging + 1, packaging + 1 + sizes.length)).toEqual(sizes)
    checked++
  }
  expect(checked).toBeGreaterThan(0)
})

it('keeps one profile per leaf and exposes only filters that sellers can fill', () => {
  const ids = [...new Set(categoryProfiles.values())].flatMap(profile => profile.ids)
  expect(new Set(ids).size).toBe(ids.length)
  for (const [id, profile] of categoryProfiles) {
    const names = [...profile.main.split(' '), ...profile.more.split(' '), 'obsolete'].filter(Boolean)
    const definitions = names.map(name => ({ name, type: 'NUMBER', units: ['кг'], options: null }) as CategoryFeature)
    const fields = catalogFeatures(id, definitions)
    expect(new Set(fields.map(field => field.name)).size).toBe(fields.length)
    expect(fields.every(field => !field.required)).toBe(true)
    expect(fields.filter(field => field.filterable && (field.legacy || (field.additional && !field.perPack)))).toEqual(
      []
    )
    if (profile.supply) {
      for (const key of [profile.supply.key, 'minimum_order']) {
        expect(fields.find(field => field.name === key)).toMatchObject({
          filterable: true,
          units: key === 'minimum_order' && id === 'cat_09vzt23'
            ? ['кг', 'т', 'г']
            : expect.arrayContaining(profile.supply.units.split(' '))
        })
      }
    }
  }
})

it('keeps old packaging links and distinguishes ambiguous packaging from a single option', () => {
  const options = ['Пакет', 'Плёнка']
  const search = (selected: string[]) => filterOptions('packaging_options', selected, options)
  expect(search(['Пакет'])).toContain('Пакеты/фасовка')
  expect(search(['Пакет'])).not.toContain('Пакеты/плёнка')
  expect(search(options)).toContain('Пакеты/плёнка')
  expect(search(['Пакеты/плёнка'])).toEqual(['Пакеты/плёнка'])
})

it('supports several release forms and preserves their options in every applicable category', () => {
  for (const [id, profile] of categoryProfiles) {
    if (![...profile.main.split(' '), ...profile.more.split(' ')].includes('form')) continue
    const definition = {
      name: 'form',
      label: 'Форма выпуска',
      type: 'SELECT',
      options: ['Жидкая', 'Порошок'],
      units: []
    } as CategoryFeature
    expect(catalogFeatures(id, [definition]).find(field => field.name === 'form')).toMatchObject({
      type: 'MULTI_SELECT',
      options: definition.options,
      required: false
    })
  }
})
