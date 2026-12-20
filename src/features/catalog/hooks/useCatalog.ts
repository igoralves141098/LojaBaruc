import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
import { deriveNiche, normalizeKey, slugify } from '@/features/catalog/product-normalizer'
import {
  fetchCategories,
  fetchLocalCategories,
  sortCategories,
  subscribeFirestoreCategories,
} from '@/features/catalog/services/category.service'
import { fetchProducts, subscribeCatalogProducts } from '@/features/catalog/services/product.service'
import { DEFAULT_MACRO_CATEGORIES, type Category } from '@/features/catalog/types/category.types'
import type { Product } from '@/features/catalog/types/product.types'

export const ALL_CATEGORIES = 'Todos' as const
export const ALL_PRODUCTS_TAB = 'Produtos' as const
export const MACRO_CATEGORIES = DEFAULT_MACRO_CATEGORIES
export const MAIN_TABS = [ALL_CATEGORIES, ALL_PRODUCTS_TAB, ...DEFAULT_MACRO_CATEGORIES] as const

export type MacroCategory = string
export type MainTab = string
export type CategoryFilterValue = string

export interface NicheGroup {
  niche: string
  totalCount: number
  categories: Array<{ id: string; name: string; count: number }>
}

const isAllSelection = (category: CategoryFilterValue): boolean =>
  category === ALL_CATEGORIES || category === ALL_PRODUCTS_TAB

export const getMacroCategory = (folderOrCategoryName: string): string =>
  deriveNiche(folderOrCategoryName)

export const isMacroCategory = (value: string, macroList: readonly string[] = DEFAULT_MACRO_CATEGORIES): boolean =>
  macroList.some((entry) => normalizeKey(entry) === normalizeKey(value))

export const isMainTab = (value: string, mainTabsList: readonly string[] = MAIN_TABS): boolean =>
  mainTabsList.some((entry) => normalizeKey(entry) === normalizeKey(value))

export interface UseCatalogResult {
  products: Product[]
  filteredProducts: Product[]
  catalogCategories: Category[]
  categories: string[]
  macroCategories: string[]
  mainTabs: string[]
  nicheGroups: NicheGroup[]
  isLoading: boolean
  searchQuery: string
  setSearchQuery: (query: string) => void
  selectedCategory: CategoryFilterValue
  setSelectedCategory: (category: CategoryFilterValue) => void
  getProductMacroCategory: (product: Product) => string
  resolveMacroCategory: (value: string) => string
  refreshCatalog: () => Promise<void>
  hasActiveFilters: boolean
  isShowcaseMode: boolean
  clearFilters: () => void
}

export const useCatalog = (): UseCatalogResult => {
  const [products, setProducts] = useState<Product[]>([])
  const [firestoreCategories, setFirestoreCategories] = useState<Category[]>([])
  const [fallbackCategories, setFallbackCategories] = useState<Category[]>([])
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilterValue>(ALL_CATEGORIES)
  const deferredQuery = useDeferredValue(searchQuery)

  useEffect(() => {
    let isActive = true

    void fetchLocalCategories().then((local) => {
      if (isActive) setFallbackCategories(local)
    })

    const unsubscribeProducts = subscribeCatalogProducts((nextProducts) => {
      if (!isActive) return
      setProducts(nextProducts)
      setIsLoading(false)
    })

    const unsubscribeCategories = subscribeFirestoreCategories((nextCategories) => {
      if (!isActive) return
      setFirestoreCategories(nextCategories)
    })

    return () => {
      isActive = false
      unsubscribeProducts()
      unsubscribeCategories()
    }
  }, [])

  const refreshCatalog = useCallback(async () => {
    const [nextProducts, nextCategories] = await Promise.all([fetchProducts(), fetchCategories()])
    setProducts(nextProducts)
    if (nextCategories.length > 0) setFirestoreCategories(nextCategories)
  }, [])

  const catalogCategories = useMemo<Category[]>(
    () => (firestoreCategories.length > 0 ? firestoreCategories : fallbackCategories),
    [firestoreCategories, fallbackCategories],
  )

  const categoryById = useMemo(() => {
    const map = new Map<string, Category>()
    for (const cat of catalogCategories) {
      map.set(cat.id, cat)
    }
    return map
  }, [catalogCategories])

  const categoryByNameKey = useMemo(() => {
    const map = new Map<string, Category>()
    for (const cat of catalogCategories) {
      map.set(normalizeKey(cat.name), cat)
    }
    return map
  }, [catalogCategories])

  const getProductMacroCategory = useCallback(
    (product: Product): string => {
      const matched =
        (product.categoryId ? categoryById.get(product.categoryId) : undefined) ??
        categoryById.get(product.categorySlug) ??
        categoryByNameKey.get(normalizeKey(product.category))
      if (matched) return matched.macroCategory
      const fallback = (product.macroCategory || product.niche || '').trim()
      return fallback.length > 0 ? fallback : deriveNiche(product.category)
    },
    [categoryById, categoryByNameKey],
  )

  const macroCategories = useMemo<string[]>(() => {
    const found = new Map<string, string>()

    const register = (value: string) => {
      const trimmed = value.trim()
      if (!trimmed) return
      const key = normalizeKey(trimmed)
      if (!found.has(key)) found.set(key, trimmed)
    }

    for (const cat of catalogCategories) {
      register(cat.macroCategory)
    }
    for (const product of products) {
      register(getProductMacroCategory(product))
    }

    const ordered: string[] = []
    for (const defaultMacro of DEFAULT_MACRO_CATEGORIES) {
      const key = normalizeKey(defaultMacro)
      const value = found.get(key)
      if (value) {
        ordered.push(value)
        found.delete(key)
      }
    }
    for (const remaining of found.values()) {
      ordered.push(remaining)
    }

    return ordered.length > 0 ? ordered : [...DEFAULT_MACRO_CATEGORIES]
  }, [catalogCategories, products, getProductMacroCategory])

  const mainTabs = useMemo<string[]>(
    () => [ALL_CATEGORIES, ALL_PRODUCTS_TAB, ...macroCategories],
    [macroCategories],
  )

  const resolveMacroCategory = useCallback(
    (value: string): string => {
      if (isMacroCategory(value, macroCategories)) return value
      const matched = categoryById.get(slugify(value)) ?? categoryByNameKey.get(normalizeKey(value))
      if (matched) return matched.macroCategory
      const productMatch = products.find(
        (product) => normalizeKey(product.category) === normalizeKey(value),
      )
      if (productMatch) return getProductMacroCategory(productMatch)
      return deriveNiche(value)
    },
    [macroCategories, categoryById, categoryByNameKey, products, getProductMacroCategory],
  )

  const categories = useMemo<string[]>(() => {
    const byKey = new Map<string, string>()
    for (const cat of catalogCategories) {
      byKey.set(normalizeKey(cat.name), cat.name)
    }
    for (const product of products) {
      const key = normalizeKey(product.category)
      if (!byKey.has(key)) byKey.set(key, product.category)
    }
    return Array.from(byKey.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [catalogCategories, products])

  const nicheGroups = useMemo<NicheGroup[]>(() => {
    const entryMap = new Map<string, { id: string; name: string; macro: string; order: number; count: number }>()

    for (const cat of sortCategories(catalogCategories)) {
      entryMap.set(cat.id, {
        id: cat.id,
        name: cat.name,
        macro: cat.macroCategory,
        order: cat.order,
        count: 0,
      })
    }

    for (const product of products) {
      const matched =
        (product.categoryId ? categoryById.get(product.categoryId) : undefined) ??
        categoryById.get(product.categorySlug) ??
        categoryByNameKey.get(normalizeKey(product.category))

      if (matched) {
        const current = entryMap.get(matched.id)
        if (current) {
          current.count += 1
        }
        continue
      }

      const fallbackId = product.categorySlug || slugify(product.category)
      const existing = entryMap.get(fallbackId)
      if (existing) {
        existing.count += 1
      } else {
        entryMap.set(fallbackId, {
          id: fallbackId,
          name: product.category,
          macro: getProductMacroCategory(product),
          order: 9999,
          count: 1,
        })
      }
    }

    const byMacroKey = new Map<string, Array<{ id: string; name: string; order: number; count: number }>>()
    for (const entry of entryMap.values()) {
      const macroKey = normalizeKey(entry.macro)
      const list = byMacroKey.get(macroKey) ?? []
      list.push({ id: entry.id, name: entry.name, order: entry.order, count: entry.count })
      byMacroKey.set(macroKey, list)
    }

    return macroCategories
      .map((macro) => {
        const items = (byMacroKey.get(normalizeKey(macro)) ?? [])
          .sort((a, b) => {
            const orderDiff = a.order - b.order
            if (orderDiff !== 0) return orderDiff
            return a.name.localeCompare(b.name, 'pt-BR')
          })
          .map(({ id, name, count }) => ({ id, name, count }))
        const totalCount = items.reduce((sum, item) => sum + item.count, 0)
        return {
          niche: macro,
          totalCount,
          categories: items,
        }
      })
      .filter((group) => group.categories.length > 0)
  }, [catalogCategories, products, categoryById, categoryByNameKey, getProductMacroCategory, macroCategories])

  const filteredProducts = useMemo<Product[]>(() => {
    const query = normalizeKey(deferredQuery)
    const selectedKey = normalizeKey(selectedCategory)

    return products.filter((product) => {
      if (!isAllSelection(selectedCategory)) {
        const productMacro = getProductMacroCategory(product)
        const productCatKey = normalizeKey(product.category)
        const productSlugKey = normalizeKey(product.categorySlug)
        const productIdKey = normalizeKey(product.categoryId ?? '')

        if (isMacroCategory(selectedCategory, macroCategories)) {
          if (normalizeKey(productMacro) !== selectedKey && productCatKey !== selectedKey) {
            return false
          }
        } else {
          const matchesCategory =
            productCatKey === selectedKey ||
            productSlugKey === selectedKey ||
            (productIdKey.length > 0 && productIdKey === selectedKey) ||
            slugify(selectedCategory) === product.categorySlug ||
            slugify(selectedCategory) === product.categoryId
          if (!matchesCategory) {
            return false
          }
        }
      }

      if (query.length === 0) return true

      const haystack = normalizeKey(
        [
          product.name,
          product.description,
          product.fullDescription ?? '',
          product.sku,
          product.category,
          product.niche,
          product.macroCategory ?? '',
          getProductMacroCategory(product),
          product.colors.join(' '),
          product.sizes.join(' '),
          product.badge ?? '',
          product.technicalSheet?.fabric ?? '',
          product.technicalSheet?.fit ?? '',
          product.technicalSheet?.composition ?? '',
          product.technicalSheet?.origin ?? '',
          product.technicalSheet?.care ?? '',
          (product.specifications ?? []).join(' '),
        ].join(' '),
      )
      return haystack.includes(query)
    })
  }, [products, deferredQuery, selectedCategory, getProductMacroCategory, macroCategories])

  const isShowcaseMode = selectedCategory === ALL_CATEGORIES && searchQuery.trim().length === 0

  const clearFilters = useCallback(() => {
    setSearchQuery('')
    setSelectedCategory(ALL_CATEGORIES)
  }, [])

  return {
    products,
    filteredProducts,
    catalogCategories,
    categories,
    macroCategories,
    mainTabs,
    nicheGroups,
    isLoading,
    searchQuery,
    setSearchQuery,
    selectedCategory,
    setSelectedCategory,
    getProductMacroCategory,
    resolveMacroCategory,
    refreshCatalog,
    hasActiveFilters: searchQuery.trim().length > 0 || !isAllSelection(selectedCategory),
    isShowcaseMode,
    clearFilters,
  }
}
