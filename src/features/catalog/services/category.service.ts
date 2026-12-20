import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore'
import { deriveNiche, normalizeKey, slugify } from '@/features/catalog/product-normalizer'
import type { Category } from '@/features/catalog/types/category.types'
import type { Product } from '@/features/catalog/types/product.types'
import { cloudEnabled, db } from '@/services/firebase'

const CATEGORIES_COLLECTION = 'categories'
const PRODUCTS_COLLECTION = 'products'
const CATEGORIES_ENDPOINT = `${import.meta.env.BASE_URL}api/categories.json`
const REQUEST_TIMEOUT_MS = 8000
const MAX_BATCH_WRITES = 450

const toDate = (value: unknown): Date | null => {
  if (!value) return null
  if (value instanceof Date) return value
  if (value instanceof Timestamp) return value.toDate()
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    const fn = (value as { toDate?: () => Date }).toDate
    if (typeof fn === 'function') return fn.call(value)
  }
  return null
}

const withTimeout = <T>(promise: Promise<T>, timeoutMs: number): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error('Tempo esgotado ao consultar o Firestore')),
      timeoutMs,
    )
    promise.then(
      (value) => {
        window.clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        window.clearTimeout(timer)
        reject(error)
      },
    )
  })

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

export const sortCategories = (list: Category[]): Category[] =>
  [...list].sort((a, b) => {
    const orderDiff = a.order - b.order
    if (orderDiff !== 0) return orderDiff
    return a.name.localeCompare(b.name, 'pt-BR')
  })

export const normalizeCategory = (raw: unknown, fallbackId?: string): Category | null => {
  if (!isRecord(raw)) return null
  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  if (name.length === 0) return null
  const id =
    (typeof raw.id === 'string' && raw.id.trim().length > 0 ? raw.id.trim() : undefined) ??
    fallbackId ??
    slugify(name)
  if (!id) return null
  const macroCategory =
    (typeof raw.macroCategory === 'string' && raw.macroCategory.trim().length > 0
      ? raw.macroCategory.trim()
      : '') || deriveNiche(name)
  const rawOrder = raw.order
  const order =
    typeof rawOrder === 'number' && Number.isFinite(rawOrder) ? Math.floor(rawOrder) : 999

  return {
    id,
    name,
    macroCategory,
    order,
    updatedAt: toDate(raw.updatedAt),
  }
}

export const matchesProductCategory = (
  product: Pick<Product, 'category' | 'categorySlug' | 'categoryId'>,
  category: Pick<Category, 'id' | 'name'>,
): boolean => {
  if (product.categoryId && product.categoryId === category.id) return true
  if (product.categorySlug && product.categorySlug === category.id) return true
  if (slugify(product.category) === category.id) return true
  return normalizeKey(product.category) === normalizeKey(category.name)
}

export const fetchLocalCategories = async (): Promise<Category[]> => {
  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const response = await fetch(CATEGORIES_ENDPOINT, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })

    if (!response.ok) {
      throw new Error(`Falha ao carregar categorias locais: HTTP ${response.status}`)
    }

    const payload: unknown = await response.json()
    if (!Array.isArray(payload)) {
      throw new Error('Formato inválido: categories.json não é uma lista')
    }

    const categories = payload
      .map((item) => normalizeCategory(item))
      .filter((entry): entry is Category => entry !== null)
    return sortCategories(categories)
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn('[category.service] Não foi possível carregar categories.json.', error)
    }
    return []
  } finally {
    window.clearTimeout(timeoutId)
  }
}

export const fetchCategories = async (): Promise<Category[]> => {
  if (cloudEnabled && db) {
    try {
      const snapshot = await withTimeout(getDocs(collection(db, CATEGORIES_COLLECTION)), REQUEST_TIMEOUT_MS)
      const remote: Category[] = []
      snapshot.forEach((docSnap) => {
        const category = normalizeCategory(docSnap.data() as DocumentData, docSnap.id)
        if (category) remote.push(category)
      })
      if (remote.length > 0) return sortCategories(remote)
    } catch (error) {
      if (import.meta.env.DEV) {
        console.warn('[category.service] Firestore indisponível, usando categories.json.', error)
      }
    }
  }
  return fetchLocalCategories()
}

export const subscribeFirestoreCategories = (
  onData: (categories: Category[]) => void,
  onError?: (message: string) => void,
): (() => void) => {
  if (!cloudEnabled || !db) {
    onData([])
    return () => undefined
  }

  return onSnapshot(
    collection(db, CATEGORIES_COLLECTION),
    (snapshot) => {
      const categories: Category[] = []
      snapshot.forEach((docSnap) => {
        const category = normalizeCategory(docSnap.data() as DocumentData, docSnap.id)
        if (category) categories.push(category)
      })
      onData(sortCategories(categories))
    },
    (error) => {
      onError?.(
        error.code === 'permission-denied'
          ? 'Acesso negado às categorias. Confira as regras do Firestore.'
          : `Falha ao carregar categorias: ${error.message}`,
      )
    },
  )
}

export interface CategoryInput {
  name: string
  macroCategory: string
  order?: number
}

export const createCategory = async (input: CategoryInput): Promise<Category> => {
  if (!db) throw new Error('Firebase não configurado.')

  const name = input.name.trim()
  const macroCategory = input.macroCategory.trim()
  if (name.length === 0) throw new Error('Informe o nome da categoria.')
  if (macroCategory.length === 0) throw new Error('Informe a macro-linha da categoria.')

  const id = slugify(name) || `cat-${Date.now().toString(36)}`
  const ref = doc(db, CATEGORIES_COLLECTION, id)
  const existing = await getDoc(ref)
  if (existing.exists()) {
    throw new Error('Já existe uma categoria com este nome.')
  }

  const order =
    typeof input.order === 'number' && Number.isFinite(input.order)
      ? Math.max(0, Math.floor(input.order))
      : 999

  await setDoc(ref, {
    id,
    name,
    macroCategory,
    order,
    updatedAt: serverTimestamp(),
  })

  return {
    id,
    name,
    macroCategory,
    order,
    updatedAt: new Date(),
  }
}

export const updateCategory = async (
  categoryId: string,
  input: CategoryInput,
  previous?: { name: string; macroCategory: string },
): Promise<{ updatedProducts: number }> => {
  const firestore = db
  if (!firestore) throw new Error('Firebase não configurado.')

  const name = input.name.trim()
  const macroCategory = input.macroCategory.trim()
  if (name.length === 0) throw new Error('Informe o nome da categoria.')
  if (macroCategory.length === 0) throw new Error('Informe a macro-linha da categoria.')

  const categoryPayload: Record<string, unknown> = {
    id: categoryId,
    name,
    macroCategory,
    updatedAt: serverTimestamp(),
  }
  if (typeof input.order === 'number' && Number.isFinite(input.order)) {
    categoryPayload.order = Math.max(0, Math.floor(input.order))
  }

  await setDoc(doc(firestore, CATEGORIES_COLLECTION, categoryId), categoryPayload, { merge: true })

  // Batch update linked products in Firestore so the storefront stays consistent
  const productsSnapshot = await getDocs(collection(firestore, PRODUCTS_COLLECTION))
  const nextSlug = slugify(name)
  const matchedRefs: Array<ReturnType<typeof doc>> = []

  productsSnapshot.forEach((docSnap) => {
    const data = docSnap.data() as DocumentData
    if (data.deleted === true) return
    const prodCategoryId = typeof data.categoryId === 'string' ? data.categoryId.trim() : ''
    const prodCategorySlug = typeof data.categorySlug === 'string' ? data.categorySlug.trim() : ''
    const prodCategoryName = typeof data.category === 'string' ? data.category.trim() : ''

    const matchesId = prodCategoryId === categoryId || prodCategorySlug === categoryId
    const matchesPrevName =
      previous !== undefined && normalizeKey(prodCategoryName) === normalizeKey(previous.name)
    const matchesSlug = slugify(prodCategoryName) === categoryId

    if (matchesId || matchesPrevName || matchesSlug) {
      matchedRefs.push(doc(firestore, PRODUCTS_COLLECTION, docSnap.id))
    }
  })

  for (let i = 0; i < matchedRefs.length; i += MAX_BATCH_WRITES) {
    const batch = writeBatch(firestore)
    const slice = matchedRefs.slice(i, i + MAX_BATCH_WRITES)
    for (const ref of slice) {
      batch.set(
        ref,
        {
          categoryId,
          category: name,
          categorySlug: nextSlug,
          macroCategory,
          niche: macroCategory,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      )
    }
    await batch.commit()
  }

  return { updatedProducts: matchedRefs.length }
}

export const deleteCategory = async (categoryId: string): Promise<void> => {
  if (!db) throw new Error('Firebase não configurado.')
  await deleteDoc(doc(db, CATEGORIES_COLLECTION, categoryId))
}

export const buildSeedCategories = (
  products: Product[],
  localCategories: Category[],
): Category[] => {
  const byId = new Map<string, Category>()

  for (const cat of sortCategories(localCategories)) {
    const id = cat.id || slugify(cat.name)
    if (!id || byId.has(id)) continue
    byId.set(id, { ...cat, id })
  }

  for (const product of products) {
    const name = product.category.trim()
    if (!name) continue
    const id = slugify(name)
    if (!id || byId.has(id)) continue
    const macroCategory = (product.macroCategory || product.niche || deriveNiche(name)).trim()
    byId.set(id, {
      id,
      name,
      macroCategory: macroCategory || 'Camisas',
      order: byId.size + 1,
    })
  }

  return Array.from(byId.values()).map((cat, index) => ({
    ...cat,
    order: index + 1,
  }))
}

export const importCategories = async (categories: Category[]): Promise<number> => {
  const firestore = db
  if (!firestore) throw new Error('Firebase não configurado.')
  if (categories.length === 0) return 0

  for (let i = 0; i < categories.length; i += MAX_BATCH_WRITES) {
    const batch = writeBatch(firestore)
    const slice = categories.slice(i, i + MAX_BATCH_WRITES)
    slice.forEach((cat, idx) => {
      const id = cat.id || slugify(cat.name)
      if (!id) return
      batch.set(
        doc(firestore, CATEGORIES_COLLECTION, id),
        {
          id,
          name: cat.name.trim(),
          macroCategory: cat.macroCategory.trim(),
          order: Number.isFinite(cat.order) ? cat.order : i + idx + 1,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      )
    })
    await batch.commit()
  }

  return categories.length
}
