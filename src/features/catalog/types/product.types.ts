export const SUGGESTED_SIZES = ['PP', 'P', 'M', 'G', 'GG', 'XG', 'XL', 'XXL'] as const

export interface ProductTechnicalSheet {
  fabric?: string
  fit?: string
  composition?: string
  origin?: string
  care?: string
}

export interface ProductSizeStock {
  size: string
  stock: number
}

export interface ProductColorVariant {
  id: string
  colorName: string
  colorHex: string
  imageUrl: string
  sizes: ProductSizeStock[]
}

export interface Product {
  id: string
  sku: string
  name: string
  description: string
  price: number | null
  originalPrice?: number
  imageUrl: string
  categoryId?: string
  category: string
  categorySlug: string
  macroCategory?: string
  niche: string
  sizes: string[]
  colors: string[]
  inStock: boolean
  stock: number
  variants?: ProductColorVariant[]
  fullDescription?: string
  technicalSheet?: ProductTechnicalSheet
  specifications?: string[]
  badge?: string
}
