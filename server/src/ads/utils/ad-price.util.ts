export function toStoredAdPrice(price: number | null | undefined): bigint | null {
  return price == null ? null : BigInt(Math.round(price))
}

export function adPricePatch(
  current: { price: bigint | null; priceFrom: boolean },
  patch: { price?: number | null; priceFrom?: boolean }
): { price?: bigint | null; priceFrom?: boolean } {
  if (patch.price === undefined && patch.priceFrom === undefined) return {}

  const price = patch.price === undefined ? current.price : toStoredAdPrice(patch.price)
  return {
    ...(patch.price !== undefined ? { price } : {}),
    priceFrom: Boolean(price && (patch.priceFrom ?? current.priceFrom))
  }
}
