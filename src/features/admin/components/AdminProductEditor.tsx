import { useId, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { ImagePlus, Loader2, Palette, Plus, Save, Tag, Trash2, Upload, X } from 'lucide-react'
import { deriveNiche, normalizeKey, slugify } from '@/features/catalog/product-normalizer'
import { DEFAULT_MACRO_CATEGORIES, type Category } from '@/features/catalog/types/category.types'
import {
  SUGGESTED_SIZES,
  type Product,
  type ProductColorVariant,
  type ProductTechnicalSheet,
} from '@/features/catalog/types/product.types'
import { uploadProductImage } from '@/services/imageUpload'

interface AdminProductEditorProps {
  product: Product | null
  categories: Category[]
  isSaving: boolean
  error: string
  onSave: (product: Product) => void
  onCancel: () => void
  onCreateCategory: (input: { name: string; macroCategory: string }) => Promise<Category>
}

interface SizeRowState {
  rowId: string
  size: string
  stock: string
}

interface VariantFormState {
  id: string
  colorName: string
  colorHex: string
  imageUrl: string
  sizes: SizeRowState[]
  newSizeInput: string
}

interface ProductFormState {
  name: string
  sku: string
  categoryId: string
  category: string
  macroCategory: string
  price: string
  imageUrl: string
  badge: string
  description: string
  fullDescription: string
  fabric: string
  fit: string
  composition: string
  origin: string
  care: string
  specifications: string
  variants: VariantFormState[]
}

const INPUT_CLASS =
  'h-11 w-full rounded-xl border border-neutral-200 bg-white px-3.5 text-base text-neutral-900 placeholder:text-neutral-400 focus:border-baruc-gold focus:outline-none focus:ring-2 focus:ring-baruc-gold/25'
const TEXTAREA_CLASS =
  'min-h-24 w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-base text-neutral-900 placeholder:text-neutral-400 focus:border-baruc-gold focus:outline-none focus:ring-2 focus:ring-baruc-gold/25'
const LABEL_CLASS = 'text-xs font-semibold uppercase tracking-wide text-neutral-500'

const QUICK_COLORS: Array<{ name: string; hex: string }> = [
  { name: 'Preto', hex: '#111111' },
  { name: 'Branco', hex: '#FFFFFF' },
  { name: 'Verde', hex: '#233827' },
  { name: 'Azul Marinho', hex: '#1B2A4A' },
  { name: 'Bege', hex: '#D8C3A5' },
  { name: 'Cinza', hex: '#9CA3AF' },
  { name: 'Vinho', hex: '#6E1F2A' },
]

const LEGACY_OPTION_VALUE = '__legacy__'

const makeId = (prefix: string): string =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

const createSizeRow = (size: string, stock: string = '0'): SizeRowState => ({
  rowId: makeId('sz'),
  size,
  stock,
})

const createEmptyVariant = (initialSizes: string[] = ['P', 'M', 'G', 'GG']): VariantFormState => ({
  id: makeId('variant'),
  colorName: '',
  colorHex: '#233827',
  imageUrl: '',
  sizes: initialSizes.map((size) => createSizeRow(size, '0')),
  newSizeInput: '',
})

const guessColorHex = (colorName: string): string => {
  const key = normalizeKey(colorName)
  const found = QUICK_COLORS.find((entry) => normalizeKey(entry.name) === key)
  if (found) return found.hex
  if (key.includes('verde')) return '#233827'
  if (key.includes('azul')) return '#1B2A4A'
  if (key.includes('branc') || key.includes('off')) return '#FFFFFF'
  if (key.includes('pret')) return '#111111'
  if (key.includes('bege') || key.includes('areia') || key.includes('creme')) return '#D8C3A5'
  if (key.includes('cinza') || key.includes('chumbo')) return '#9CA3AF'
  if (key.includes('vinho') || key.includes('bordo')) return '#6E1F2A'
  return '#233827'
}

const distributeStock = (total: number, buckets: number): number[] => {
  if (buckets <= 0) return []
  const safeTotal = Math.max(0, Math.floor(total))
  const base = Math.floor(safeTotal / buckets)
  let remainder = safeTotal - base * buckets
  return Array.from({ length: buckets }, () => {
    const extra = remainder > 0 ? 1 : 0
    remainder -= extra
    return base + extra
  })
}

const findMatchingCategory = (product: Product, categories: Category[]): Category | undefined =>
  categories.find((cat) => product.categoryId && cat.id === product.categoryId) ??
  categories.find((cat) => cat.id === product.categorySlug) ??
  categories.find((cat) => normalizeKey(cat.name) === normalizeKey(product.category))

const buildInitialVariants = (product: Product | null): { variants: VariantFormState[]; convertedLegacy: boolean } => {
  if (!product) {
    return { variants: [createEmptyVariant(['P', 'M', 'G', 'GG'])], convertedLegacy: false }
  }

  if (product.variants && product.variants.length > 0) {
    return {
      convertedLegacy: false,
      variants: product.variants.map((variant) => ({
        id: variant.id,
        colorName: variant.colorName,
        colorHex: variant.colorHex || '#233827',
        imageUrl: variant.imageUrl,
        sizes: variant.sizes.map((entry) => createSizeRow(entry.size, String(entry.stock))),
        newSizeInput: '',
      })),
    }
  }

  // Auto-convert legacy product without variants into editable color + size grid
  const colorList = product.colors.length > 0 ? product.colors : ['Padrão']
  const sizeList = product.sizes.length > 0 ? product.sizes : ['P', 'M', 'G', 'GG']
  const perColor = distributeStock(product.stock, colorList.length)

  return {
    convertedLegacy: true,
    variants: colorList.map((colorName, colorIdx) => {
      const perSize = distributeStock(perColor[colorIdx] ?? 0, sizeList.length)
      return {
        id: makeId('variant'),
        colorName,
        colorHex: guessColorHex(colorName),
        imageUrl: product.imageUrl,
        sizes: sizeList.map((size, sizeIdx) => createSizeRow(size, String(perSize[sizeIdx] ?? 0))),
        newSizeInput: '',
      }
    }),
  }
}

const toFormState = (product: Product | null, categories: Category[]): { form: ProductFormState; convertedLegacy: boolean } => {
  const matched = product ? findMatchingCategory(product, categories) : categories[0]
  const { variants, convertedLegacy } = buildInitialVariants(product)

  const categoryName = matched?.name ?? product?.category ?? ''
  const categoryId = matched?.id ?? product?.categoryId ?? (product ? slugify(product.category) : '')
  const macroCategory =
    matched?.macroCategory ??
    product?.macroCategory ??
    product?.niche ??
    (categoryName ? deriveNiche(categoryName) : DEFAULT_MACRO_CATEGORIES[0])

  return {
    convertedLegacy,
    form: {
      name: product?.name ?? '',
      sku: product?.sku ?? '',
      categoryId,
      category: categoryName,
      macroCategory,
      price: product?.price === null || product?.price === undefined ? '' : String(product.price),
      imageUrl: product?.imageUrl ?? '',
      badge: product?.badge ?? '',
      description: product?.description ?? '',
      fullDescription: product?.fullDescription ?? '',
      fabric: product?.technicalSheet?.fabric ?? '',
      fit: product?.technicalSheet?.fit ?? '',
      composition: product?.technicalSheet?.composition ?? '',
      origin: product?.technicalSheet?.origin ?? '',
      care: product?.technicalSheet?.care ?? '',
      specifications: product?.specifications?.join('\n') ?? '',
      variants,
    },
  }
}

const toStockNumber = (value: string): number => {
  const parsed = Number.parseInt(value, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

const buildTechnicalSheet = (form: ProductFormState): ProductTechnicalSheet | undefined => {
  const sheet: ProductTechnicalSheet = {}
  if (form.fabric.trim()) sheet.fabric = form.fabric.trim()
  if (form.fit.trim()) sheet.fit = form.fit.trim()
  if (form.composition.trim()) sheet.composition = form.composition.trim()
  if (form.origin.trim()) sheet.origin = form.origin.trim()
  if (form.care.trim()) sheet.care = form.care.trim()
  return Object.keys(sheet).length > 0 ? sheet : undefined
}

export const AdminProductEditor = ({
  product,
  categories,
  isSaving,
  error,
  onSave,
  onCancel,
  onCreateCategory,
}: AdminProductEditorProps) => {
  const initial = useMemo(() => toFormState(product, categories), [product, categories])
  const [form, setForm] = useState<ProductFormState>(() => initial.form)
  const [convertedLegacy] = useState<boolean>(() => initial.convertedLegacy)
  const [validationError, setValidationError] = useState<string>('')
  const [isUploadingMain, setIsUploadingMain] = useState<boolean>(false)
  const [uploadingVariantId, setUploadingVariantId] = useState<string | null>(null)

  // Quick inline "+ Nova categoria" creator
  const [showNewCategory, setShowNewCategory] = useState<boolean>(false)
  const [newCatName, setNewCatName] = useState<string>('')
  const [newCatMacro, setNewCatMacro] = useState<string>(DEFAULT_MACRO_CATEGORIES[0])
  const [creatingCat, setCreatingCat] = useState<boolean>(false)
  const [newCatError, setNewCatError] = useState<string>('')

  const formId = useId()
  const macroDatalistId = useId()

  const groupedCategories = useMemo(() => {
    const map = new Map<string, Category[]>()
    for (const cat of categories) {
      const list = map.get(cat.macroCategory) ?? []
      list.push(cat)
      map.set(cat.macroCategory, list)
    }
    return Array.from(map.entries())
  }, [categories])

  const macroOptions = useMemo(() => {
    const seen = new Set<string>()
    const list: string[] = []
    for (const value of [...DEFAULT_MACRO_CATEGORIES, ...categories.map((c) => c.macroCategory)]) {
      const trimmed = value.trim()
      const key = normalizeKey(trimmed)
      if (!trimmed || seen.has(key)) continue
      seen.add(key)
      list.push(trimmed)
    }
    return list
  }, [categories])

  const selectedCategoryExists = categories.some(
    (cat) => cat.id === form.categoryId || normalizeKey(cat.name) === normalizeKey(form.category),
  )

  const selectValue = (() => {
    const match = categories.find(
      (cat) => cat.id === form.categoryId || normalizeKey(cat.name) === normalizeKey(form.category),
    )
    if (match) return match.id
    if (form.category.trim().length > 0) return LEGACY_OPTION_VALUE
    return ''
  })()

  const update = (field: keyof ProductFormState) => (
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { value } = event.target
    setForm((current) => ({ ...current, [field]: value }))
  }

  const handleCategoryChange = (event: ChangeEvent<HTMLSelectElement>) => {
    const value = event.target.value
    if (value === LEGACY_OPTION_VALUE && product) {
      setForm((current) => ({
        ...current,
        categoryId: product.categoryId ?? slugify(product.category),
        category: product.category,
        macroCategory: product.macroCategory ?? product.niche ?? deriveNiche(product.category),
      }))
      return
    }
    const chosen = categories.find((cat) => cat.id === value)
    if (chosen) {
      setForm((current) => ({
        ...current,
        categoryId: chosen.id,
        category: chosen.name,
        macroCategory: chosen.macroCategory,
      }))
    } else {
      setForm((current) => ({
        ...current,
        categoryId: '',
        category: '',
        macroCategory: DEFAULT_MACRO_CATEGORIES[0],
      }))
    }
  }

  const handleQuickCreateCategory = async () => {
    setNewCatError('')
    const name = newCatName.trim()
    const macroCategory = newCatMacro.trim()
    if (!name) {
      setNewCatError('Informe o nome da categoria.')
      return
    }
    if (!macroCategory) {
      setNewCatError('Informe a macro-linha (ex.: Camisas, Shorts).')
      return
    }

    setCreatingCat(true)
    try {
      const created = await onCreateCategory({ name, macroCategory })
      setForm((current) => ({
        ...current,
        categoryId: created.id,
        category: created.name,
        macroCategory: created.macroCategory,
      }))
      setNewCatName('')
      setShowNewCategory(false)
    } catch (err) {
      setNewCatError(err instanceof Error ? err.message : 'Falha ao criar categoria.')
    } finally {
      setCreatingCat(false)
    }
  }

  const addVariant = () => {
    setForm((current) => ({ ...current, variants: [...current.variants, createEmptyVariant(['P', 'M', 'G', 'GG'])] }))
  }

  const removeVariant = (id: string) => {
    setForm((current) => ({ ...current, variants: current.variants.filter((variant) => variant.id !== id) }))
  }

  const updateVariant = (id: string, patch: Partial<Omit<VariantFormState, 'id' | 'sizes'>>) => {
    setForm((current) => ({
      ...current,
      variants: current.variants.map((variant) => (variant.id === id ? { ...variant, ...patch } : variant)),
    }))
  }

  const updateSizeRow = (variantId: string, rowId: string, patch: Partial<Pick<SizeRowState, 'size' | 'stock'>>) => {
    setForm((current) => ({
      ...current,
      variants: current.variants.map((variant) =>
        variant.id === variantId
          ? {
              ...variant,
              sizes: variant.sizes.map((row) => (row.rowId === rowId ? { ...row, ...patch } : row)),
            }
          : variant,
      ),
    }))
  }

  const removeSizeRow = (variantId: string, rowId: string) => {
    setForm((current) => ({
      ...current,
      variants: current.variants.map((variant) =>
        variant.id === variantId
          ? { ...variant, sizes: variant.sizes.filter((row) => row.rowId !== rowId) }
          : variant,
      ),
    }))
  }

  const addSizeToVariant = (variantId: string, label: string) => {
    const trimmed = label.trim()
    if (!trimmed) return
    const key = normalizeKey(trimmed)
    setForm((current) => ({
      ...current,
      variants: current.variants.map((variant) => {
        if (variant.id !== variantId) return variant
        if (variant.sizes.some((row) => normalizeKey(row.size) === key)) {
          return { ...variant, newSizeInput: '' }
        }
        return {
          ...variant,
          sizes: [...variant.sizes, createSizeRow(trimmed, '0')],
          newSizeInput: '',
        }
      }),
    }))
  }

  const handleMainImageChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setValidationError('')
    setIsUploadingMain(true)
    try {
      const url = await uploadProductImage(file)
      setForm((current) => ({ ...current, imageUrl: url }))
    } catch (uploadError) {
      setValidationError(uploadError instanceof Error ? uploadError.message : 'Falha ao enviar a imagem.')
    } finally {
      setIsUploadingMain(false)
    }
  }

  const handleVariantImageChange = async (id: string, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setValidationError('')
    setUploadingVariantId(id)
    try {
      const url = await uploadProductImage(file)
      updateVariant(id, { imageUrl: url })
    } catch (uploadError) {
      setValidationError(uploadError instanceof Error ? uploadError.message : 'Falha ao enviar a imagem.')
    } finally {
      setUploadingVariantId(null)
    }
  }

  const totalInventoryStock = form.variants.reduce(
    (sum, variant) => sum + variant.sizes.reduce((s, row) => s + toStockNumber(row.stock), 0),
    0,
  )

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setValidationError('')

    const name = form.name.trim()
    if (name.length === 0) {
      setValidationError('Informe o nome do produto.')
      return
    }

    const category = form.category.trim() || 'Camisas'
    const categorySlug = slugify(category)
    const categoryId = form.categoryId.trim() || categorySlug
    const macroCategory = form.macroCategory.trim() || deriveNiche(category)

    const priceValue = form.price.trim() === '' ? null : Number(form.price.replace(',', '.'))
    if (priceValue !== null && (!Number.isFinite(priceValue) || priceValue < 0)) {
      setValidationError('Informe um preço válido.')
      return
    }

    // Validate variants and duplicate size labels
    const activeVariants = form.variants.filter(
      (variant) => variant.colorName.trim().length > 0 || form.variants.length === 1,
    )
    const builtVariants: ProductColorVariant[] = []

    for (const variant of activeVariants) {
      const colorName = variant.colorName.trim() || 'Padrão'
      const seenSizes = new Set<string>()
      const parsedSizes: Array<{ size: string; stock: number }> = []

      for (const row of variant.sizes) {
        const sizeLabel = row.size.trim()
        if (!sizeLabel) continue
        const key = normalizeKey(sizeLabel)
        if (seenSizes.has(key)) {
          setValidationError(`A cor "${colorName}" possui o tamanho "${sizeLabel}" duplicado.`)
          return
        }
        seenSizes.add(key)

        const rawNum = Number.parseInt(row.stock, 10)
        if (row.stock.trim() !== '' && (!Number.isFinite(rawNum) || rawNum < 0)) {
          setValidationError(`Quantidade inválida para ${colorName} · ${sizeLabel}.`)
          return
        }

        parsedSizes.push({ size: sizeLabel, stock: toStockNumber(row.stock) })
      }

      if (parsedSizes.length === 0) {
        setValidationError(`Adicione pelo menos um tamanho para a cor "${colorName}".`)
        return
      }

      builtVariants.push({
        id: variant.id,
        colorName,
        colorHex: variant.colorHex || '#233827',
        imageUrl: variant.imageUrl.trim() || form.imageUrl.trim(),
        sizes: parsedSizes,
      })
    }

    if (builtVariants.length === 0) {
      setValidationError('Adicione pelo menos uma cor com grade de tamanhos e quantidades.')
      return
    }

    const finalStock = builtVariants.reduce(
      (total, variant) => total + variant.sizes.reduce((sum, entry) => sum + entry.stock, 0),
      0,
    )
    const uniqueSizes = Array.from(
      new Set(builtVariants.flatMap((variant) => variant.sizes.map((entry) => entry.size))),
    )
    const uniqueColors = builtVariants.map((variant) => variant.colorName)
    const specifications = form.specifications
      .split('\n')
      .map((item) => item.trim())
      .filter((item) => item.length > 0)

    const nextProduct: Product = {
      id: product?.id ?? `${slugify(name) || 'produto'}-${Date.now().toString(36)}`,
      sku: form.sku.trim() || name.toUpperCase().slice(0, 12),
      name,
      description: form.description.trim() || form.fullDescription.trim() || name,
      price: priceValue,
      originalPrice: product?.originalPrice,
      imageUrl: form.imageUrl.trim() || builtVariants[0]?.imageUrl || '',
      categoryId,
      category,
      categorySlug,
      macroCategory,
      niche: macroCategory,
      sizes: uniqueSizes,
      colors: uniqueColors,
      inStock: finalStock > 0,
      stock: finalStock,
      variants: builtVariants,
      fullDescription: form.fullDescription.trim() || undefined,
      technicalSheet: buildTechnicalSheet(form),
      specifications: specifications.length > 0 ? specifications : undefined,
      badge: form.badge.trim() || undefined,
    }

    onSave(nextProduct)
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-4">
      <div onClick={onCancel} className="absolute inset-0 bg-black/70 backdrop-blur-sm" aria-hidden="true" />
      <div className="relative flex max-h-[100dvh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:max-h-[92dvh] sm:max-w-3xl sm:rounded-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-baruc-gold/25 bg-baruc-green px-5 py-4 text-baruc-gold">
          <h2 className="font-serif text-xl font-semibold">{product ? 'Editar produto' : 'Novo produto'}</h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Fechar editor"
            className="flex h-10 w-10 items-center justify-center rounded-lg transition-colors hover:bg-baruc-greenLight active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-baruc-gold"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form id={formId} onSubmit={handleSubmit} className="no-scrollbar flex-1 overflow-y-auto overscroll-contain p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label className={LABEL_CLASS}>Nome</label>
              <input className={INPUT_CLASS} value={form.name} onChange={update('name')} placeholder="Camisa Básica Algodão" />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className={LABEL_CLASS}>SKU</label>
              <input className={INPUT_CLASS} value={form.sku} onChange={update('sku')} placeholder="BRC-CBA-01" />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className={LABEL_CLASS}>Preço (R$)</label>
              <input
                className={INPUT_CLASS}
                inputMode="decimal"
                value={form.price}
                onChange={update('price')}
                placeholder="129.90"
              />
            </div>

            <div className="flex flex-col gap-2 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className={LABEL_CLASS}>Categoria / Modelo</label>
                <button
                  type="button"
                  onClick={() => {
                    setShowNewCategory((prev) => !prev)
                    setNewCatError('')
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-baruc-gold/50 bg-baruc-goldLight px-2.5 text-xs font-bold text-baruc-green transition-colors hover:bg-baruc-gold/30 active:scale-95"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Nova categoria
                </button>
              </div>

              <select
                className={INPUT_CLASS}
                value={selectValue}
                onChange={handleCategoryChange}
                aria-label="Selecionar categoria"
              >
                <option value="">Selecione uma categoria...</option>
                {!selectedCategoryExists && form.category.trim().length > 0 && (
                  <option value={LEGACY_OPTION_VALUE}>{form.category} (categoria atual)</option>
                )}
                {groupedCategories.map(([macro, items]) => (
                  <optgroup key={macro} label={macro}>
                    {items.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>

              {form.macroCategory && (
                <p className="text-xs text-neutral-500">
                  Grupo principal: <span className="font-semibold text-baruc-green">{form.macroCategory}</span>
                </p>
              )}

              {showNewCategory && (
                <div className="flex flex-col gap-2.5 rounded-xl border border-baruc-gold/40 bg-baruc-cream p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-baruc-green">
                      <Tag className="h-3.5 w-3.5 text-baruc-goldDark" aria-hidden="true" />
                      Criar categoria rápida
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowNewCategory(false)}
                      aria-label="Fechar criação de categoria"
                      className="text-neutral-400 hover:text-neutral-700"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <input
                      className={INPUT_CLASS}
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder="Nome (ex.: Camisa T-Shirt)"
                    />
                    <input
                      className={INPUT_CLASS}
                      list={macroDatalistId}
                      value={newCatMacro}
                      onChange={(e) => setNewCatMacro(e.target.value)}
                      placeholder="Macro-linha (ex.: Camisas)"
                    />
                    <datalist id={macroDatalistId}>
                      {macroOptions.map((macro) => (
                        <option key={macro} value={macro} />
                      ))}
                    </datalist>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {macroOptions.map((macro) => (
                      <button
                        key={macro}
                        type="button"
                        onClick={() => setNewCatMacro(macro)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                          normalizeKey(newCatMacro) === normalizeKey(macro)
                            ? 'border-baruc-gold bg-baruc-green text-baruc-gold'
                            : 'border-neutral-300 bg-white text-neutral-600 hover:border-baruc-gold'
                        }`}
                      >
                        {macro}
                      </button>
                    ))}
                  </div>

                  {newCatError && (
                    <p role="alert" className="text-xs font-semibold text-red-700">
                      {newCatError}
                    </p>
                  )}

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowNewCategory(false)}
                      className="min-h-[38px] rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-700 hover:border-neutral-400"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={creatingCat}
                      onClick={() => void handleQuickCreateCategory()}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-baruc-gold bg-baruc-green px-3.5 text-xs font-bold text-baruc-gold hover:bg-baruc-greenDark disabled:opacity-60"
                    >
                      {creatingCat ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                      Salvar e selecionar
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label className={LABEL_CLASS}>Foto principal do produto</label>
              <div className="flex items-start gap-3">
                <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-dashed border-baruc-gold/50 bg-baruc-cream">
                  {form.imageUrl ? (
                    <img src={form.imageUrl} alt="Pré-visualização" className="h-full w-full object-cover" />
                  ) : (
                    <ImagePlus className="h-7 w-7 text-baruc-goldDark" aria-hidden="true" />
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-2">
                  <label className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-baruc-gold/50 bg-white px-4 text-sm font-semibold text-baruc-green transition-colors hover:border-baruc-gold hover:bg-baruc-goldLight">
                    {isUploadingMain ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="h-4 w-4" aria-hidden="true" />
                    )}
                    {isUploadingMain ? 'Enviando...' : 'Enviar arquivo'}
                    <input type="file" accept="image/*" className="hidden" onChange={(event) => void handleMainImageChange(event)} />
                  </label>
                  <input
                    className={INPUT_CLASS}
                    value={form.imageUrl}
                    onChange={update('imageUrl')}
                    placeholder="ou cole uma URL: https://..."
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 border-t border-neutral-200 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-2">
                  <Palette className="h-5 w-5 text-baruc-goldDark" aria-hidden="true" />
                  <h3 className="font-serif text-lg font-semibold text-baruc-green">
                    Cores, Fotos e Grade Dinâmica de Tamanhos
                  </h3>
                </div>
                <p className="text-xs text-neutral-500">
                  Total em estoque: <span className="font-bold text-baruc-green tabular-nums">{totalInventoryStock}</span>{' '}
                  {totalInventoryStock === 1 ? 'unidade' : 'unidades'}
                </p>
              </div>
              <button
                type="button"
                onClick={addVariant}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-baruc-gold bg-baruc-green px-3.5 text-sm font-bold text-baruc-gold transition-colors hover:bg-baruc-greenDark active:scale-[0.98]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Adicionar Cor
              </button>
            </div>

            {convertedLegacy && (
              <p className="mt-3 rounded-xl border border-baruc-gold/40 bg-baruc-goldLight px-3.5 py-2.5 text-xs font-medium text-baruc-green">
                Este produto estava no formato antigo e foi convertido automaticamente para a grade editável abaixo. Revise as cores, tamanhos e quantidades antes de salvar.
              </p>
            )}

            <ul className="mt-4 flex flex-col gap-4">
              {form.variants.map((variant) => {
                const variantTotal = variant.sizes.reduce((sum, row) => sum + toStockNumber(row.stock), 0)
                return (
                  <li key={variant.id} className="rounded-2xl border border-neutral-200 bg-baruc-cream/60 p-4">
                    <div className="flex items-start gap-3">
                      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-neutral-200 bg-white">
                        {variant.imageUrl ? (
                          <img src={variant.imageUrl} alt={variant.colorName || 'Cor'} className="h-full w-full object-cover" />
                        ) : (
                          <span
                            className="h-full w-full"
                            style={{ backgroundColor: variant.colorHex }}
                            aria-hidden="true"
                          />
                        )}
                      </div>

                      <div className="flex min-w-0 flex-1 flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <input
                            className={INPUT_CLASS}
                            value={variant.colorName}
                            onChange={(event) => updateVariant(variant.id, { colorName: event.target.value })}
                            placeholder="Nome da cor (ex.: Verde)"
                          />
                          <input
                            type="color"
                            value={variant.colorHex}
                            onChange={(event) => updateVariant(variant.id, { colorHex: event.target.value })}
                            aria-label="Selecionar cor hexadecimal"
                            className="h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-neutral-200 bg-white p-1"
                          />
                          <button
                            type="button"
                            onClick={() => removeVariant(variant.id)}
                            disabled={form.variants.length <= 1}
                            aria-label={`Remover cor ${variant.colorName || 'sem nome'}`}
                            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-neutral-200 text-red-600 transition-colors hover:border-red-300 hover:bg-red-50 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap gap-1.5">
                            {QUICK_COLORS.map((color) => (
                              <button
                                key={color.name}
                                type="button"
                                title={color.name}
                                aria-label={`Usar cor ${color.name}`}
                                onClick={() =>
                                  updateVariant(variant.id, {
                                    colorHex: color.hex,
                                    colorName: color.name,
                                  })
                                }
                                className="h-7 w-7 rounded-full border border-neutral-300 transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-baruc-gold"
                                style={{ backgroundColor: color.hex }}
                              />
                            ))}
                          </div>
                          <span className="rounded-full border border-baruc-gold/40 bg-white px-2.5 py-0.5 text-xs font-semibold text-baruc-green tabular-nums">
                            Subtotal: {variantTotal} un.
                          </span>
                        </div>

                        <label className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-baruc-gold/40 bg-white px-3 text-xs font-semibold text-baruc-green transition-colors hover:border-baruc-gold hover:bg-baruc-goldLight">
                          {uploadingVariantId === variant.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {uploadingVariantId === variant.id ? 'Enviando foto...' : 'Enviar foto desta cor'}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(event) => void handleVariantImageChange(variant.id, event)}
                          />
                        </label>
                        <input
                          className={INPUT_CLASS}
                          value={variant.imageUrl}
                          onChange={(event) => updateVariant(variant.id, { imageUrl: event.target.value })}
                          placeholder="ou cole uma URL da foto desta cor"
                        />
                      </div>
                    </div>

                    <div className="mt-4 flex flex-col gap-2.5 border-t border-neutral-200/80 pt-3">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-neutral-500">
                        Grade de Tamanhos e Quantidades
                      </span>

                      {variant.sizes.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-neutral-300 bg-white px-3 py-2 text-xs text-neutral-500">
                          Nenhum tamanho adicionado. Use os atalhos ou o campo abaixo.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {variant.sizes.map((row) => (
                            <div
                              key={row.rowId}
                              className="flex items-center gap-2 rounded-xl border border-neutral-200 bg-white p-2"
                            >
                              <input
                                type="text"
                                aria-label="Nome do tamanho"
                                value={row.size}
                                onChange={(e) => updateSizeRow(variant.id, row.rowId, { size: e.target.value })}
                                placeholder="Tam."
                                className="h-10 min-w-0 flex-1 rounded-lg border border-neutral-200 bg-baruc-cream px-2.5 text-base font-semibold uppercase text-baruc-green focus:border-baruc-gold focus:outline-none focus:ring-2 focus:ring-baruc-gold/25"
                              />
                              <input
                                type="number"
                                min={0}
                                inputMode="numeric"
                                aria-label={`Quantidade do tamanho ${row.size || 'novo'}`}
                                value={row.stock}
                                onChange={(e) => updateSizeRow(variant.id, row.rowId, { stock: e.target.value })}
                                className="h-10 w-20 shrink-0 rounded-lg border border-neutral-200 bg-white px-2 text-center text-base font-semibold tabular-nums text-neutral-900 focus:border-baruc-gold focus:outline-none focus:ring-2 focus:ring-baruc-gold/25"
                              />
                              <button
                                type="button"
                                onClick={() => removeSizeRow(variant.id, row.rowId)}
                                aria-label={`Excluir tamanho ${row.size || 'sem rótulo'}`}
                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-neutral-200 text-red-600 transition-colors hover:border-red-300 hover:bg-red-50 active:scale-95"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="mt-1 flex flex-col gap-2 rounded-xl border border-dashed border-baruc-gold/50 bg-white/80 p-3">
                        <div className="flex flex-wrap gap-1.5">
                          {SUGGESTED_SIZES.map((suggested) => {
                            const exists = variant.sizes.some(
                              (row) => normalizeKey(row.size) === normalizeKey(suggested),
                            )
                            return (
                              <button
                                key={suggested}
                                type="button"
                                disabled={exists}
                                onClick={() => addSizeToVariant(variant.id, suggested)}
                                className="min-h-[32px] rounded-lg border border-baruc-gold/40 bg-baruc-cream px-2.5 text-xs font-semibold text-baruc-green transition-colors hover:border-baruc-gold hover:bg-baruc-goldLight disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                + {suggested}
                              </button>
                            )
                          })}
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={variant.newSizeInput}
                            onChange={(e) => updateVariant(variant.id, { newSizeInput: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                addSizeToVariant(variant.id, variant.newSizeInput)
                              }
                            }}
                            placeholder="Outro tamanho (ex.: 38, 40, G1, U)"
                            className="h-10 min-w-0 flex-1 rounded-lg border border-neutral-200 bg-white px-3 text-base text-neutral-900 placeholder:text-neutral-400 focus:border-baruc-gold focus:outline-none focus:ring-2 focus:ring-baruc-gold/25"
                          />
                          <button
                            type="button"
                            onClick={() => addSizeToVariant(variant.id, variant.newSizeInput)}
                            className="inline-flex h-10 shrink-0 items-center gap-1 rounded-lg border border-baruc-gold bg-baruc-green px-3 text-xs font-bold text-baruc-gold transition-colors hover:bg-baruc-greenDark active:scale-95"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            Adicionar tamanho
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>

          <div className="mt-6 grid gap-4 border-t border-neutral-200 pt-5 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label className={LABEL_CLASS}>Selo (opcional)</label>
              <input className={INPUT_CLASS} value={form.badge} onChange={update('badge')} placeholder="Novo" />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className={LABEL_CLASS}>Descrição curta</label>
              <input className={INPUT_CLASS} value={form.description} onChange={update('description')} placeholder="Camisa com caimento premium." />
            </div>

            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label className={LABEL_CLASS}>Descrição completa</label>
              <textarea
                className={TEXTAREA_CLASS}
                value={form.fullDescription}
                onChange={update('fullDescription')}
                placeholder="Detalhes da peça, caimento, ocasião de uso..."
              />
            </div>
          </div>

          <div className="mt-6 border-t border-neutral-200 pt-5">
            <h3 className="mb-3 font-serif text-lg font-semibold text-baruc-green">Ficha Técnica</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label className={LABEL_CLASS}>Tecido</label>
                <input className={INPUT_CLASS} value={form.fabric} onChange={update('fabric')} placeholder="Linho" />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className={LABEL_CLASS}>Modelagem</label>
                <input className={INPUT_CLASS} value={form.fit} onChange={update('fit')} placeholder="Regular" />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className={LABEL_CLASS}>Composição</label>
                <input className={INPUT_CLASS} value={form.composition} onChange={update('composition')} placeholder="100% algodão" />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className={LABEL_CLASS}>Origem</label>
                <input className={INPUT_CLASS} value={form.origin} onChange={update('origin')} placeholder="Brasil" />
              </div>
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <label className={LABEL_CLASS}>Cuidados</label>
                <input className={INPUT_CLASS} value={form.care} onChange={update('care')} placeholder="Lavar à mão em água fria" />
              </div>
            </div>
          </div>

          <div className="mt-6 border-t border-neutral-200 pt-5">
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-neutral-500">
              Especificações (uma por linha)
            </label>
            <textarea
              className={TEXTAREA_CLASS}
              value={form.specifications}
              onChange={update('specifications')}
              placeholder={'Costura reforçada\nToque macio\nNão encolhe'}
            />
          </div>

          {(validationError || error) && (
            <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">
              {validationError || error}
            </p>
          )}
        </form>

        <div className="flex flex-col-reverse gap-2 border-t border-neutral-200 bg-baruc-cream px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-neutral-300 bg-white px-5 text-sm font-semibold text-neutral-700 transition-colors hover:border-neutral-400 active:scale-[0.98]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form={formId}
            disabled={isSaving}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-baruc-gold bg-baruc-green px-5 text-sm font-bold text-baruc-gold transition-all hover:bg-baruc-greenDark active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
            Salvar produto
          </button>
        </div>
      </div>
    </div>
  )
}
