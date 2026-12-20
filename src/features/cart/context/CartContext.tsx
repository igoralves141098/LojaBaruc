import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CartContext } from '@/features/cart/context/cart-context'
import type { CartContextType, CartItem } from '@/features/cart/types/cart.types'
import { normalizeKey } from '@/features/catalog/product-normalizer'
import { findVariant, getSizeStock, getStock } from '@/features/catalog/stock'
import type { Product } from '@/features/catalog/types/product.types'
import { buildVariantProduct } from '@/features/catalog/variant-utils'

const STORAGE_KEY = '@BarucMasculina:cart-v2'
const MAX_QUANTITY_PER_ITEM = 99

const hasVariants = (product: Product): boolean =>
  Array.isArray(product.variants) && product.variants.length > 0

const isSameLine = (item: CartItem, productId: string, size: string, color?: string): boolean =>
  item.product.id === productId &&
  normalizeKey(item.selectedSize) === normalizeKey(size) &&
  normalizeKey(item.selectedColor ?? '') === normalizeKey(color ?? '')

const getProductTotal = (items: CartItem[], productId: string): number =>
  items
    .filter((item) => item.product?.id === productId)
    .reduce((total, item) => total + item.quantity, 0)

const getLineMaxStock = (product: Product, size: string, color?: string): number =>
  hasVariants(product) ? getSizeStock(product, color, size) : getStock(product)

const clampQuantity = (quantity: number): number =>
  Math.min(MAX_QUANTITY_PER_ITEM, Math.max(1, Math.floor(quantity)))

const isValidCartItem = (value: unknown): value is CartItem => {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>
  const product = item.product as Record<string, unknown> | null | undefined
  return (
    typeof item.selectedSize === 'string' &&
    (item.selectedColor === undefined || typeof item.selectedColor === 'string') &&
    typeof item.quantity === 'number' &&
    item.quantity > 0 &&
    typeof product === 'object' &&
    product !== null &&
    typeof product.id === 'string' &&
    typeof product.name === 'string'
  )
}

const readStoredCart = (): CartItem[] => {
  try {
    if (typeof window === 'undefined') return []
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isValidCartItem).map((item) => ({ ...item, quantity: clampQuantity(item.quantity) }))
  } catch {
    return []
  }
}

const writeStoredCart = (items: CartItem[]): void => {
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(STORAGE_KEY)
      return
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  } catch {
    return
  }
}

interface CartProviderProps {
  children: ReactNode
}

export const CartProvider = ({ children }: CartProviderProps) => {
  const [items, setItems] = useState<CartItem[]>(readStoredCart)
  const [isOpen, setIsOpen] = useState<boolean>(false)
  const itemsRef = useRef<CartItem[]>(items)

  useEffect(() => {
    itemsRef.current = items
    writeStoredCart(items)
  }, [items])

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) setItems(readStoredCart())
    }
    window.addEventListener('storage', handleStorage)
    return () => window.removeEventListener('storage', handleStorage)
  }, [])

  const openCart = useCallback(() => setIsOpen(true), [])
  const closeCart = useCallback(() => setIsOpen(false), [])

  const getItemQuantity = useCallback((productId: string, size: string, color?: string): number => {
    const line = itemsRef.current.find((item) => isSameLine(item, productId, size, color))
    return line?.quantity ?? 0
  }, [])

  const addItem = useCallback((product: Product, size: string, quantity: number = 1, color?: string): boolean => {
    if (!product?.id) return false
    const safeQuantity = clampQuantity(quantity)
    const safeSize = size || product.sizes?.[0] || 'Único'
    const safeColor = color || undefined
    const maxForLine = getLineMaxStock(product, safeSize, safeColor)
    if (maxForLine <= 0) return false

    const current = itemsRef.current
    const existing = current.find((item) => isSameLine(item, product.id, safeSize, safeColor))
    const remaining = hasVariants(product)
      ? maxForLine - (existing?.quantity ?? 0)
      : maxForLine - getProductTotal(current, product.id)

    if (remaining <= 0) return false

    const quantityToAdd = Math.min(safeQuantity, remaining)
    setItems((prev) => {
      const prevExisting = prev.find((item) => isSameLine(item, product.id, safeSize, safeColor))
      const prevRemaining = hasVariants(product)
        ? maxForLine - (prevExisting?.quantity ?? 0)
        : maxForLine - getProductTotal(prev, product.id)
      if (prevRemaining <= 0) return prev
      const addQty = Math.min(quantityToAdd, prevRemaining)
      if (prevExisting) {
        return prev.map((item) =>
          isSameLine(item, product.id, safeSize, safeColor)
            ? { ...item, product, quantity: clampQuantity(item.quantity + addQty) }
            : item,
        )
      }
      return [...prev, { product, selectedSize: safeSize, selectedColor: safeColor, quantity: addQty }]
    })

    return true
  }, [])

  const removeItem = useCallback((productId: string, size: string, color?: string) => {
    setItems((current) => current.filter((item) => !isSameLine(item, productId, size, color)))
  }, [])

  const updateQuantity = useCallback((productId: string, size: string, quantity: number, color?: string) => {
    setItems((current) => {
      if (quantity <= 0) return current.filter((item) => !isSameLine(item, productId, size, color))

      const line = current.find((item) => isSameLine(item, productId, size, color))
      if (!line) return current

      const maxForLine = hasVariants(line.product)
        ? getSizeStock(line.product, line.selectedColor, line.selectedSize)
        : getStock(line.product) -
          current
            .filter((item) => item.product?.id === productId && !isSameLine(item, productId, size, color))
            .reduce((total, item) => total + item.quantity, 0)

      if (maxForLine <= 0) return current

      const nextQuantity = Math.min(clampQuantity(quantity), maxForLine)
      return current.map((item) =>
        isSameLine(item, productId, size, color) ? { ...item, quantity: nextQuantity } : item,
      )
    })
  }, [])

  const syncCatalogProducts = useCallback((products: Product[]) => {
    if (products.length === 0) return
    const byId = new Map<string, Product>(products.map((product) => [product.id, product]))

    setItems((current) => {
      if (current.length === 0) return current
      let changed = false

      const next = current.map((item) => {
        const fresh = byId.get(item.product.id)
        if (!fresh) return item

        const matchedVariant = findVariant(fresh, item.selectedColor)
        const updatedProduct = buildVariantProduct(fresh, matchedVariant)
        const maxStock = getLineMaxStock(fresh, item.selectedSize, item.selectedColor)
        const nextQuantity = maxStock > 0 && item.quantity > maxStock ? maxStock : item.quantity

        const productSignatureChanged =
          JSON.stringify(item.product.variants ?? null) !== JSON.stringify(updatedProduct.variants ?? null) ||
          item.product.stock !== updatedProduct.stock ||
          item.product.price !== updatedProduct.price ||
          item.product.name !== updatedProduct.name ||
          item.product.imageUrl !== updatedProduct.imageUrl ||
          item.product.category !== updatedProduct.category

        if (productSignatureChanged || nextQuantity !== item.quantity) {
          changed = true
          return { ...item, product: updatedProduct, quantity: nextQuantity }
        }
        return item
      })

      return changed ? next : current
    })
  }, [])

  const clearCart = useCallback(() => {
    try {
      window.localStorage.removeItem(STORAGE_KEY)
    } catch (error) {
      void error
    }
    setItems([])
  }, [])

  const totals = useMemo(() => {
    return items.reduce(
      (acc, { product, quantity }) => {
        acc.totalItems += quantity
        if (product.price === null) {
          acc.hasPriceOnRequest = true
          return acc
        }
        const listPrice =
          product.originalPrice !== undefined && product.originalPrice > product.price
            ? product.originalPrice
            : product.price
        acc.subtotal += listPrice * quantity
        acc.totalPrice += product.price * quantity
        return acc
      },
      { totalItems: 0, subtotal: 0, totalPrice: 0, hasPriceOnRequest: false },
    )
  }, [items])

  const value = useMemo<CartContextType>(
    () => ({
      items,
      isOpen,
      openCart,
      closeCart,
      addItem,
      removeItem,
      updateQuantity,
      getItemQuantity,
      syncCatalogProducts,
      clearCart,
      totalItems: totals.totalItems,
      subtotal: Math.round(totals.subtotal * 100) / 100,
      totalDiscount: Math.round((totals.subtotal - totals.totalPrice) * 100) / 100,
      totalPrice: Math.round(totals.totalPrice * 100) / 100,
      hasPriceOnRequest: totals.hasPriceOnRequest,
    }),
    [
      items,
      isOpen,
      openCart,
      closeCart,
      addItem,
      removeItem,
      updateQuantity,
      getItemQuantity,
      syncCatalogProducts,
      clearCart,
      totals,
    ],
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}
