import { useEffect, useRef, useState } from 'react'
import { ChevronDown, LogOut, Menu, Phone, Search, ShoppingBag, Truck, UserRound, X } from 'lucide-react'
import { BarucLogo } from '@/components/ui/BarucLogo'
import { InstagramIcon } from '@/components/ui/InstagramIcon'
import { env } from '@/config/env'
import { useCart } from '@/features/cart/hooks/useCart'
import { ALL_CATEGORIES, ALL_PRODUCTS_TAB, type CategoryFilterValue } from '@/features/catalog/hooks/useCatalog'
import { CustomerAccountModal } from '@/features/customers/components/CustomerAccountModal'
import { useCustomerAuth } from '@/features/customers/hooks/useCustomerAuth'
import { WhatsAppService } from '@/services/whatsapp.service'

interface HeaderProps {
  searchQuery: string
  onSearchChange: (query: string) => void
  onOpenMenu: () => void
  onGoHome: () => void
  macroCategories?: string[]
  categoryNames?: string[]
  selectedCategory?: CategoryFilterValue
  onSelectCategory?: (category: CategoryFilterValue) => void
}

export const Header = ({
  searchQuery,
  onSearchChange,
  onOpenMenu,
  onGoHome,
  macroCategories = [],
  categoryNames = [],
  selectedCategory,
  onSelectCategory,
}: HeaderProps) => {
  const { totalItems, openCart } = useCart()
  const { user, customer, signOut, openAuthModal } = useCustomerAuth()
  const [isAccountOpen, setIsAccountOpen] = useState<boolean>(false)
  const [isUserMenuOpen, setIsUserMenuOpen] = useState<boolean>(false)
  const userMenuRef = useRef<HTMLDivElement>(null)
  const badgeLabel = totalItems > 99 ? '99+' : String(totalItems)
  const displayName = (customer?.fullName || user?.displayName || '').trim()
  const firstName = displayName.split(/\s+/)[0] ?? ''
  const searchPlaceholder =
    categoryNames.length > 0
      ? `Buscar ${categoryNames.slice(0, 3).map((item) => item.toLowerCase()).join(', ')}...`
      : 'Buscar polo, linho, short, jaqueta...'

  useEffect(() => {
    if (!isUserMenuOpen) return
    const handleClickOutside = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setIsUserMenuOpen(false)
      }
    }
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsUserMenuOpen(false)
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [isUserMenuOpen])

  return (
    <header className="sticky top-0 z-30 border-b border-baruc-gold/25 bg-baruc-green text-white shadow-md">
      <div className="border-b border-baruc-gold/20 bg-baruc-greenDark/95">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-5 gap-y-1 px-4 py-2 text-[11px] font-medium tracking-wide text-neutral-200 sm:justify-between sm:px-6 sm:text-xs lg:px-8">
          <a
            href={env.instagramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 transition-colors hover:text-baruc-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-baruc-gold"
          >
            <InstagramIcon className="h-3.5 w-3.5 text-baruc-gold" aria-hidden="true" />
            {env.instagramHandle}
          </a>
          <a
            href={WhatsAppService.generateGeneralUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 transition-colors hover:text-baruc-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-baruc-gold"
          >
            <Phone className="h-3.5 w-3.5 text-baruc-gold" aria-hidden="true" />
            {env.whatsappDisplay}
          </a>
          <span className="inline-flex items-center gap-1.5 font-semibold text-baruc-gold">
            <Truck className="h-3.5 w-3.5" aria-hidden="true" />
            Envio para todo o Brasil
          </span>
        </div>
      </div>

      <div className="mx-auto grid max-w-7xl grid-cols-[1fr_auto] items-center gap-x-3 gap-y-3 px-4 py-3 sm:px-6 md:grid-cols-[auto_1fr_auto] md:gap-x-8 lg:px-8">
        <div className="flex items-center gap-2.5 justify-self-start sm:gap-3">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Abrir menu de categorias"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-baruc-gold/40 bg-baruc-greenLight/50 text-baruc-gold transition-colors hover:bg-baruc-gold hover:text-baruc-green active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-baruc-gold"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onGoHome}
            aria-label="Ir para a página inicial da BARUC"
            className="rounded-lg text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-baruc-gold"
          >
            <BarucLogo />
          </button>
        </div>

        <div className="relative col-span-2 row-start-2 w-full md:col-span-1 md:row-start-1 md:mx-auto md:max-w-xl">
          <label htmlFor="catalog-search" className="sr-only">
            Buscar produtos
          </label>
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-baruc-gold/80"
            aria-hidden="true"
          />
          <input
            id="catalog-search"
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder={searchPlaceholder}
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
            className="h-11 w-full appearance-none rounded-xl border border-baruc-gold/30 bg-baruc-greenDark/90 pl-11 pr-11 text-base text-white placeholder:text-neutral-300 transition-colors focus:border-baruc-gold focus:outline-none focus:ring-2 focus:ring-baruc-gold/25"
          />
          {searchQuery.length > 0 && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Limpar busca"
              className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-neutral-300 transition-colors hover:text-baruc-gold active:scale-95"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex items-center justify-self-end gap-1.5 sm:gap-2">
          {user ? (
            <div ref={userMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setIsUserMenuOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={isUserMenuOpen}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-baruc-gold/40 bg-baruc-greenLight/40 px-2.5 text-xs font-semibold text-baruc-gold transition-colors hover:bg-baruc-gold hover:text-baruc-green active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-baruc-gold sm:px-3.5 sm:text-sm"
              >
                <UserRound className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" />
                <span className="max-w-[110px] truncate">Olá, {firstName || 'cliente'}</span>
                <ChevronDown className={`h-4 w-4 transition-transform ${isUserMenuOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>

              {isUserMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full z-40 mt-2 w-56 overflow-hidden rounded-xl border border-baruc-gold/30 bg-white py-1 shadow-xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsAccountOpen(true)
                      setIsUserMenuOpen(false)
                    }}
                    className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-medium text-baruc-green hover:bg-baruc-goldLight/60"
                  >
                    <UserRound className="h-4 w-4 text-baruc-goldDark" aria-hidden="true" />
                    Acessar dados da conta
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsUserMenuOpen(false)
                      void signOut()
                    }}
                    className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-medium text-red-700 hover:bg-red-50"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Sair
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-baruc-gold/40 bg-baruc-greenLight/40 px-2.5 text-xs font-semibold text-baruc-gold transition-colors hover:bg-baruc-gold hover:text-baruc-green active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-baruc-gold focus-visible:ring-offset-2 focus-visible:ring-offset-baruc-green sm:px-3.5 sm:text-sm"
            >
              <UserRound className="h-5 w-5" aria-hidden="true" />
              <span className="hidden sm:inline">Entrar / Cadastrar</span>
            </button>
          )}

          <button
            type="button"
            onClick={openCart}
            aria-label={`Abrir carrinho com ${totalItems} ${totalItems === 1 ? 'item' : 'itens'}`}
            className="relative inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-baruc-gold/50 bg-baruc-greenLight/60 px-3.5 text-sm font-semibold text-baruc-gold transition-colors hover:bg-baruc-gold hover:text-baruc-green active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-baruc-gold focus-visible:ring-offset-2 focus-visible:ring-offset-baruc-green sm:px-4"
          >
            <ShoppingBag className="h-5 w-5" aria-hidden="true" />
            <span className="hidden sm:inline">Carrinho</span>
            {totalItems > 0 && (
              <span
                aria-hidden="true"
                className="absolute -right-2 -top-2 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-baruc-green bg-baruc-gold px-1.5 text-xs font-bold text-baruc-green"
              >
                {badgeLabel}
              </span>
            )}
          </button>
        </div>
      </div>

      {onSelectCategory && macroCategories.length > 0 && (
        <nav
          aria-label="Categorias principais"
          className="hidden border-t border-baruc-gold/20 bg-baruc-greenDark/70 md:block"
        >
          <div className="no-scrollbar mx-auto flex max-w-7xl items-center gap-1.5 overflow-x-auto px-4 py-1.5 sm:px-6 lg:px-8">
            {[ALL_CATEGORIES, ALL_PRODUCTS_TAB, ...macroCategories].map((tab) => {
              const isActive = selectedCategory === tab
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => onSelectCategory(tab)}
                  aria-current={isActive ? 'true' : undefined}
                  className={`whitespace-nowrap rounded-full px-3.5 py-1 text-xs font-semibold tracking-wide transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-baruc-gold ${
                    isActive
                      ? 'bg-baruc-gold text-baruc-green'
                      : 'text-neutral-200 hover:bg-baruc-greenLight/60 hover:text-baruc-gold'
                  }`}
                >
                  {tab}
                </button>
              )
            })}
          </div>
        </nav>
      )}

      {isAccountOpen && user && (
        <CustomerAccountModal onClose={() => setIsAccountOpen(false)} />
      )}
    </header>
  )
}
