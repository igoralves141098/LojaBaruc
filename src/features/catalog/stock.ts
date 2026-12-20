import { DEFAULT_STOCK, getVariantStock, normalizeKey } from '@/features/catalog/product-normalizer'
import type { Product, ProductColorVariant } from '@/features/catalog/types/product.types'

export { getVariantStock }

export type StockLevel = 'out' | 'low' | 'available'

type StockProduct = Pick<Product, 'stock'> & { variants?: ProductColorVariant[] }

export const findVariant = (
  product: Pick<Product, 'variants'>,
  colorName?: string,
): ProductColorVariant | undefined => {
  if (!product.variants || product.variants.length === 0) return undefined
  const target = normalizeKey(colorName ?? '')
  if (!target) {
    return product.variants.length === 1 ? product.variants[0] : undefined
  }
  return product.variants.find((variant) => normalizeKey(variant.colorName) === target)
}

export const getStock = (product: StockProduct): number => {
  if (product.variants && product.variants.length > 0) {
    return product.variants.reduce((total, variant) => total + getVariantStock(variant), 0)
  }
  return typeof product.stock === 'number' && Number.isFinite(product.stock)
    ? Math.max(0, Math.floor(product.stock))
    : DEFAULT_STOCK
}

export const getColorStock = (product: StockProduct, colorName?: string): number => {
  const variant = findVariant(product, colorName)
  return variant ? getVariantStock(variant) : getStock(product)
}

export const getSizeStock = (product: StockProduct, colorName: string | undefined, size: string): number => {
  if (!product.variants || product.variants.length === 0) return getStock(product)
  const variant = findVariant(product, colorName)
  if (!variant) return 0
  const targetSize = normalizeKey(size)
  const entry = variant.sizes.find((item) => normalizeKey(item.size) === targetSize)
  return entry ? Math.max(0, Math.floor(entry.stock)) : 0
}

export const getStockLevel = (stock: number): StockLevel => {
  if (stock <= 0) return 'out'
  if (stock <= 3) return 'low'
  return 'available'
}

export const getAvailabilitySummary = (stock: number): { label: string; level: StockLevel } => {
  const safeStock = Number.isFinite(stock) ? Math.max(0, Math.floor(stock)) : 0
  if (safeStock <= 0) return { label: 'Esgotado', level: 'out' }
  if (safeStock === 1) return { label: 'Última unidade', level: 'low' }
  if (safeStock <= 3) return { label: `Últimas ${safeStock} unidades`, level: 'low' }
  return { label: `${safeStock} disponíveis`, level: 'available' }
}

export const isOutOfStock = (product: StockProduct): boolean => getStock(product) <= 0

export const isLowStock = (product: StockProduct): boolean => {
  const stock = getStock(product)
  return stock > 0 && stock <= 3
}

export const getStockLabel = (product: StockProduct): string =>
  getAvailabilitySummary(getStock(product)).label
