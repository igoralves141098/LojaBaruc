import { useEffect, useId, useRef, useState } from 'react'
import { Check, MessageCircle, ShoppingBag, X } from 'lucide-react'
import { useCart } from '@/features/cart/hooks/useCart'
import { LOGIN_REQUIRED_FOR_CART_MESSAGE } from '@/features/customers/context/customer-context'
import { useCustomerAuth } from '@/features/customers/hooks/useCustomerAuth'
import { ProductColorPicker } from '@/features/catalog/components/ProductColorPicker'
import {
  getAvailabilitySummary,
  getSizeStock,
  getStock,
  getStockLevel,
  getVariantStock,
} from '@/features/catalog/stock'
import type { Product, ProductColorVariant, ProductTechnicalSheet } from '@/features/catalog/types/product.types'
import {
  buildVariantProduct,
  getFirstAvailableSize,
  getVariantAvailableSizes,
  getVariantSku,
} from '@/features/catalog/variant-utils'
import { useBodyScrollLock } from '@/hooks/useBodyScrollLock'
import { WhatsAppService } from '@/services/whatsapp.service'
import { calculateDiscountPercent, formatCurrency } from '@/utils/formatters'

type DetailTab = 'description' | 'technical' | 'specifications'

interface ProductDetailModalProps {
  product: Product | null
  onClose: () => void
}

const TABS: Array<{ id: DetailTab; label: string }> = [
  { id: 'description', label: 'Descrição' },
  { id: 'technical', label: 'Ficha Técnica' },
  { id: 'specifications', label: 'Especificações' },
]

const TECHNICAL_LABELS: Array<{ key: keyof ProductTechnicalSheet; label: string }> = [
  { key: 'fabric', label: 'Tecido' },
  { key: 'fit', label: 'Modelagem' },
  { key: 'composition', label: 'Composição' },
  { key: 'origin', label: 'Origem' },
  { key: 'care', label: 'Cuidados' },
]

const FEEDBACK_DURATION_MS = 1400

const ProductDetailModalContent = ({ product, onClose }: { product: Product; onClose: () => void }) => {
  const { addItem, items } = useCart()
  const { user, openAuthModal } = useCustomerAuth()
  const variants = product.variants ?? []
  const initialVariant = variants[0]
  const [activeTab, setActiveTab] = useState<DetailTab>('description')
  const [selectedVariantId, setSelectedVariantId] = useState<string | undefined>(initialVariant?.id)
  const [selectedColor, setSelectedColor] = useState<string | undefined>(() => product.colors[0])
  const [selectedSize, setSelectedSize] = useState<string>(() =>
    initialVariant
      ? getFirstAvailableSize(initialVariant, initialVariant.sizes[0]?.size ?? product.sizes[0] ?? 'P')
      : product.sizes[0] ?? 'P',
  )
  const [justAdded, setJustAdded] = useState<boolean>(false)
  const [stockWarning, setStockWarning] = useState<string>('')
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const timeoutRef = useRef<number | null>(null)
  const titleId = useId()

  useBodyScrollLock(true)

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    const focusTimer = window.setTimeout(() => closeButtonRef.current?.focus({ preventScroll: true }), 50)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.clearTimeout(focusTimer)
    }
  }, [onClose])

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current)
    }
  }, [])

  const selectedVariant = variants.find((variant) => variant.id === selectedVariantId) ?? variants[0]
  const displayImage = selectedVariant?.imageUrl || product.imageUrl
  const selectedColorName = selectedVariant?.colorName ?? selectedColor
  const displaySku = selectedVariant ? getVariantSku(product, selectedVariant) : product.sku

  const totalStock = getStock(product)
  const colorStock = selectedVariant ? getVariantStock(selectedVariant) : totalStock
  const isProductOutOfStock = totalStock <= 0
  const isColorOutOfStock = colorStock <= 0
  const discount = calculateDiscountPercent(product.price, product.originalPrice)
  const technicalEntries = TECHNICAL_LABELS.filter(({ key }) => {
    const value = product.technicalSheet?.[key]
    return typeof value === 'string' && value.trim().length > 0
  })

  const sizeOptions = selectedVariant
    ? selectedVariant.sizes.map((entry) => ({ size: entry.size, stock: entry.stock }))
    : product.sizes.map((size) => ({ size, stock: totalStock }))

  const activeSize =
    sizeOptions.find((entry) => entry.size === selectedSize)?.size ??
    sizeOptions.find((entry) => entry.stock > 0)?.size ??
    sizeOptions[0]?.size ??
    selectedSize

  const selectedCombinationStock = selectedVariant
    ? getSizeStock(product, selectedColorName, activeSize)
    : totalStock

  const stockLevel = getStockLevel(selectedCombinationStock)
  const totalAvailability = getAvailabilitySummary(totalStock)

  const inCartQuantity = selectedVariant
    ? items
        .filter(
          (item) =>
            item.product.id === product.id &&
            item.selectedSize === activeSize &&
            (item.selectedColor ?? '') === (selectedColorName ?? ''),
        )
        .reduce((sum, item) => sum + item.quantity, 0)
    : items
        .filter((item) => item.product.id === product.id)
        .reduce((sum, item) => sum + item.quantity, 0)

  const isAtStockLimit = selectedCombinationStock > 0 && inCartQuantity >= selectedCombinationStock

  const hasAvailableSizeForColor =
    selectedVariant === undefined || getVariantAvailableSizes(selectedVariant).length > 0

  const handleSelectVariant = (variant: ProductColorVariant) => {
    setSelectedVariantId(variant.id)
    setSelectedSize(getFirstAvailableSize(variant, variant.sizes[0]?.size ?? product.sizes[0] ?? 'P'))
    setStockWarning('')
  }

  const handleAddToCart = () => {
    if (!user) {
      openAuthModal(LOGIN_REQUIRED_FOR_CART_MESSAGE)
      return
    }
    if (colorStock <= 0 || selectedCombinationStock <= 0 || !hasAvailableSizeForColor) return
    const cartProduct = buildVariantProduct(product, selectedVariant)
    const added = addItem(cartProduct, activeSize, 1, selectedColorName)
    if (!added) {
      setStockWarning(
        `Você já adicionou todo o estoque disponível desta opção (${inCartQuantity}/${selectedCombinationStock} un.).`,
      )
      return
    }
    setStockWarning('')
    setJustAdded(true)
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current)
    timeoutRef.current = window.setTimeout(() => setJustAdded(false), FEEDBACK_DURATION_MS)
  }

  const unavailableForWhatsApp = buildVariantProduct(product, selectedVariant)

  const stockBadgeClass =
    totalAvailability.level === 'out'
      ? 'border-red-200 bg-red-50 text-red-700'
      : totalAvailability.level === 'low'
        ? 'border-amber-300 bg-amber-50 text-amber-700'
        : 'border-emerald-200 bg-emerald-50 text-emerald-700'

  const stockText = totalAvailability.label

  const combinationLabel = [selectedColorName, activeSize].filter(Boolean).join(' · ')
  const combinationAvailabilityText =
    selectedCombinationStock <= 0
      ? `${combinationLabel ? `${combinationLabel} · ` : ''}Esgotado`
      : selectedCombinationStock === 1
        ? `${combinationLabel ? `${combinationLabel} · ` : ''}Última unidade!`
        : `${combinationLabel ? `${combinationLabel} · ` : ''}${selectedCombinationStock} unidades disponíveis`

  const combinationBannerClass =
    stockLevel === 'out'
      ? 'border-red-200 bg-red-50 text-red-700'
      : stockLevel === 'low'
        ? 'border-amber-300 bg-amber-50 text-amber-800'
        : 'border-baruc-gold/40 bg-baruc-goldLight text-baruc-green'

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4">
      <div onClick={onClose} className="absolute inset-0 bg-black/65 backdrop-blur-sm" aria-hidden="true" />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-[100dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-h-[92dvh] sm:max-w-5xl sm:rounded-3xl"
      >
        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          aria-label="Fechar detalhes do produto"
          className="absolute right-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-10 flex h-11 w-11 items-center justify-center rounded-full border border-white/30 bg-baruc-green/90 text-baruc-gold shadow-lg backdrop-blur transition-colors hover:bg-baruc-green active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-baruc-gold"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="no-scrollbar grid flex-1 overflow-y-auto overscroll-contain pb-[calc(1rem+env(safe-area-inset-bottom))] sm:grid-cols-2 sm:pb-0">
          <div className="relative bg-neutral-100">
            <img
              src={displayImage}
              alt={product.name}
              width={900}
              height={1100}
              className="h-64 w-full object-cover sm:h-full sm:max-h-[92dvh]"
            />
            {discount !== null && !isProductOutOfStock && (
              <span className="absolute left-4 top-[calc(1rem+env(safe-area-inset-top))] rounded-full bg-baruc-gold px-3 py-1 text-xs font-bold text-baruc-green shadow sm:top-4">
                -{discount}%
              </span>
            )}
          </div>

          <div className="flex flex-col gap-4 p-5 sm:max-h-[92dvh] sm:overflow-y-auto sm:p-7">
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-baruc-goldDark">
                {product.category}
              </span>
              <h2 id={titleId} className="font-serif text-2xl font-semibold leading-tight text-baruc-green sm:text-3xl">
                {product.name}
              </h2>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-mono text-[11px] text-neutral-400">SKU: {displaySku}</span>
                <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${stockBadgeClass}`}>
                  {stockText}
                </span>
              </div>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold text-neutral-900">{formatCurrency(product.price ?? 0)}</span>
              {product.originalPrice !== undefined && discount !== null && (
                <span className="text-base text-neutral-400 line-through">{formatCurrency(product.originalPrice)}</span>
              )}
            </div>

            {variants.length > 0 ? (
              <ProductColorPicker
                variants={variants}
                selectedId={selectedVariant?.id}
                onSelect={handleSelectVariant}
                disabled={isProductOutOfStock}
              />
            ) : (
              product.colors.length > 0 && (
                <fieldset disabled={isProductOutOfStock}>
                  <legend className="mb-2 text-xs font-medium text-neutral-500">
                    Cor: <span className="font-semibold text-neutral-800">{selectedColor}</span>
                  </legend>
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`Cores de ${product.name}`}>
                    {product.colors.map((color) => {
                      const isSelected = color === selectedColor
                      return (
                        <button
                          key={color}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => setSelectedColor(color)}
                          className={`inline-flex h-9 items-center justify-center rounded-lg border px-3 text-xs font-semibold transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-baruc-gold ${
                            isSelected
                              ? 'border-baruc-green bg-baruc-green text-baruc-gold'
                              : 'border-neutral-200 bg-white text-neutral-700 hover:border-baruc-gold'
                          }`}
                        >
                          {color}
                        </button>
                      )
                    })}
                  </div>
                </fieldset>
              )
            )}

            <fieldset disabled={isProductOutOfStock}>
              <legend className="mb-2 text-xs font-medium text-neutral-500">
                Tamanho: <span className="font-semibold text-neutral-800">{activeSize}</span>
              </legend>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`Tamanhos de ${product.name}`}>
                {sizeOptions.map(({ size, stock: sizeStock }) => {
                  const isSelected = size === activeSize
                  const isSizeUnavailable = sizeStock <= 0
                  return (
                    <button
                      key={size}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      disabled={isSizeUnavailable}
                      onClick={() => {
                        setSelectedSize(size)
                        setStockWarning('')
                      }}
                      className={`inline-flex h-10 min-w-10 items-center justify-center rounded-lg border px-3 text-sm font-semibold transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:line-through focus:outline-none focus-visible:ring-2 focus-visible:ring-baruc-gold ${
                        isSelected
                          ? 'border-baruc-green bg-baruc-green text-baruc-gold'
                          : 'border-neutral-200 bg-white text-neutral-700 hover:border-baruc-gold'
                      }`}
                    >
                      {selectedVariant ? `${size} (${sizeStock})` : size}
                    </button>
                  )
                })}
              </div>

              <div
                aria-live="polite"
                className={`mt-2.5 inline-flex w-full items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${combinationBannerClass}`}
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    stockLevel === 'out'
                      ? 'bg-red-500'
                      : stockLevel === 'low'
                        ? 'bg-amber-500'
                        : 'bg-emerald-600'
                  }`}
                  aria-hidden="true"
                />
                <span>{combinationAvailabilityText}</span>
              </div>
            </fieldset>

            {isProductOutOfStock || isColorOutOfStock || !hasAvailableSizeForColor || selectedCombinationStock <= 0 ? (
              <div className="flex flex-col gap-2">
                <p className="text-center text-sm font-bold uppercase tracking-wide text-red-700">
                  {isProductOutOfStock ? 'Esgotado' : 'Combinação esgotada'}
                </p>
                <a
                  href={WhatsAppService.generateAvailabilityUrl(unavailableForWhatsApp)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-baruc-gold/60 bg-baruc-goldLight px-4 text-sm font-semibold text-baruc-green transition-all hover:bg-baruc-gold/30 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-baruc-gold"
                >
                  <MessageCircle className="h-5 w-5" aria-hidden="true" />
                  Consultar reposição no WhatsApp
                </a>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {(isAtStockLimit || stockWarning) && (
                  <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-center text-xs font-semibold text-amber-800">
                    {stockWarning ||
                      `Você já adicionou todo o estoque disponível desta opção (${inCartQuantity}/${selectedCombinationStock} un.).`}
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleAddToCart}
                  disabled={isAtStockLimit}
                  className={`inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-baruc-gold focus-visible:ring-offset-2 ${
                    justAdded
                      ? 'border-baruc-gold bg-baruc-gold text-baruc-green'
                      : 'border-baruc-gold/30 bg-baruc-green text-baruc-gold hover:bg-baruc-greenDark'
                  }`}
                >
                  {justAdded ? (
                    <>
                      <Check className="h-5 w-5" aria-hidden="true" />
                      Adicionado ao Carrinho
                    </>
                  ) : isAtStockLimit ? (
                    'Limite de estoque atingido'
                  ) : (
                    <>
                      <ShoppingBag className="h-5 w-5" aria-hidden="true" />
                      Adicionar ao Carrinho
                    </>
                  )}
                </button>
              </div>
            )}

            <div className="mt-1 flex flex-col gap-3">
              <div className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto border-b border-neutral-200 px-1">
                {TABS.map((tab) => {
                  const isActive = tab.id === activeTab
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      aria-selected={isActive}
                      role="tab"
                      className={`relative shrink-0 px-3 py-2.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-baruc-gold ${
                        isActive ? 'text-baruc-green' : 'text-neutral-400 hover:text-neutral-600'
                      }`}
                    >
                      {tab.label}
                      {isActive && <span className="absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-baruc-gold" />}
                    </button>
                  )
                })}
              </div>

              {activeTab === 'description' && (
                <p className="whitespace-pre-line text-sm leading-relaxed text-neutral-600">
                  {product.fullDescription || product.description || 'Descrição em breve.'}
                </p>
              )}

              {activeTab === 'technical' && (
                technicalEntries.length > 0 ? (
                  <dl className="overflow-hidden rounded-xl border border-neutral-200">
                    {technicalEntries.map(({ key, label }, index) => (
                      <div
                        key={key}
                        className={`flex gap-3 px-3.5 py-2.5 text-sm ${index % 2 === 0 ? 'bg-baruc-cream' : 'bg-white'}`}
                      >
                        <dt className="w-28 shrink-0 font-semibold text-baruc-green">{label}</dt>
                        <dd className="text-neutral-600">{product.technicalSheet?.[key]}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="text-sm text-neutral-500">
                    Ficha técnica detalhada disponível sob consulta pelo WhatsApp.
                  </p>
                )
              )}

              {activeTab === 'specifications' && (
                product.specifications && product.specifications.length > 0 ? (
                  <ul className="flex flex-col gap-2">
                    {product.specifications.map((specification) => (
                      <li key={specification} className="flex items-start gap-2 text-sm text-neutral-600">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-baruc-goldDark" aria-hidden="true" />
                        <span>{specification}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-neutral-500">Especificações disponíveis sob consulta.</p>
                )
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export const ProductDetailModal = ({ product, onClose }: ProductDetailModalProps) => {
  if (!product) return null
  return <ProductDetailModalContent key={product.id} product={product} onClose={onClose} />
}
