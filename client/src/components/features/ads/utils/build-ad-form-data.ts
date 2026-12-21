import { TypeCreateAdSchema } from '../schemes'

export const buildAdFormData = (values: Partial<TypeCreateAdSchema>) => {
  const formData = new FormData()

  if (values.title) formData.append('title', values.title)
  if (values.description) formData.append('description', values.description)

  if (values.priceFrom !== undefined) formData.append('priceFrom', String(values.priceFrom))
  if (values.vatIncluded !== undefined) formData.append('vatIncluded', String(values.vatIncluded ?? ''))

  if (values.price !== undefined) formData.append('price', String(values.price ?? ''))

  if (values.unit) formData.append('unit', values.unit)

  if (values.categoryId) formData.append('categoryId', values.categoryId)
  if (values.address) formData.append('address', values.address)

  if (values.phone !== undefined) formData.append('phone', values.phone)

  if (values.lat !== undefined) formData.append('lat', String(values.lat))
  if (values.lng !== undefined) formData.append('lng', String(values.lng))

  if (values.region) formData.append('region', values.region)
  if (values.regionIsoCode) formData.append('regionIsoCode', values.regionIsoCode)
  if (values.locality) formData.append('locality', values.locality)
  if (values.localityFiasId) formData.append('localityFiasId', values.localityFiasId)

  if (values.categoryFeatures) {
    formData.append('features', JSON.stringify(values.categoryFeatures))
  }

  return formData
}
