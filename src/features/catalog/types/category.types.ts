export const DEFAULT_MACRO_CATEGORIES = ['Camisas', 'Shorts', 'Suéter', 'Jaqueta'] as const

export interface Category {
  id: string
  name: string
  macroCategory: string
  order: number
  updatedAt?: Date | null
}
