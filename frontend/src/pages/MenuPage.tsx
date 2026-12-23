import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, type Business, type Category, type Product } from '../api.ts'
import { ErrorNote, formatMoney, Icon, Loading } from '../ui.tsx'
import { businessKey, useBusiness } from './BusinessPage.tsx'

export const PRIMARY_LINK =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand px-6 font-semibold text-white hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf'
export const SECONDARY_LINK =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 font-medium hover:bg-sand focus-visible:outline-2 focus-visible:outline-leaf'

export const productsKey = (businessId: string) => [...businessKey(businessId), 'products']
export const categoriesKey = (businessId: string) => [...businessKey(businessId), 'categories']

/** Productos y categorías del negocio, que comparten todas las pantallas del menú. */
export function useMenu(business: Business) {
  const base = `/businesses/${business.id}`
  const products = useQuery({
    queryKey: productsKey(business.id),
    queryFn: () => api<Product[]>('GET', `${base}/products`),
  })
  const categories = useQuery({
    queryKey: categoriesKey(business.id),
    queryFn: () => api<Category[]>('GET', `${base}/categories`),
  })
  return { products, categories, error: products.error ?? categories.error }
}

export function photoUrl(businessId: string, photoId: string) {
  return `/api/businesses/${businessId}/photos/${photoId}`
}

const ALL = 'all'
const NONE = 'none'

export function MenuPage() {
  const business = useBusiness()
  const { products, categories, error } = useMenu(business)
  const [filter, setFilter] = useState(ALL)
  const [search, setSearch] = useState('')

  if (error) return <ErrorNote error={error} />
  if (!products.data || !categories.data) return <Loading />

  const all = products.data
  const categoryName = new Map(categories.data.map((c) => [c.id, c.name]))
  const unavailable = all.filter((p) => !p.is_available).length
  const hasUncategorized = all.some((p) => p.category_id === null)
  const query = normalize(search)
  // Mismo orden que las categorías; dentro de cada una, por nombre.
  const order = new Map(categories.data.map((c, index) => [c.id, index]))
  const shown = all
    .filter((p) => filter === ALL || (p.category_id ?? NONE) === filter)
    .filter((p) => normalize(p.name).includes(query))
    .toSorted(
      (a, b) =>
        (order.get(a.category_id ?? '') ?? Infinity) -
          (order.get(b.category_id ?? '') ?? Infinity) || a.name.localeCompare(b.name, 'es'),
    )

  const uploadSoon = (
    <span
      className={`${SECONDARY_LINK} cursor-default text-muted/70`}
      title="Muy pronto podrás subir tu menú con una foto"
    >
      <Icon name="upload" className="size-5" />
      Subir con foto o PDF <span className="text-xs">(pronto)</span>
    </span>
  )

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] leading-tight font-bold lg:text-4xl">Menú</h1>
          <p className="mt-1 text-sm text-muted tabular-nums">
            {all.length === 0
              ? `Productos y precios disponibles en la caja de ${business.name}.`
              : `${all.length} ${all.length === 1 ? 'producto' : 'productos'} en total` +
                (unavailable > 0 ? ` · ${unavailable} no disponibles hoy` : '')}
          </p>
        </div>
        {all.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            {uploadSoon}
            <Link to="nuevo" className={PRIMARY_LINK}>
              <Icon name="add" className="size-5" />
              Agregar producto
            </Link>
          </div>
        )}
      </header>

      {all.length === 0 ? (
        <section className="flex flex-col items-center gap-4 rounded-card border border-line bg-white p-8 text-center shadow-sm lg:p-12">
          <span className="grid size-16 place-items-center rounded-full bg-brand-soft text-brand">
            <Icon name="menu" className="size-8" />
          </span>
          <div className="max-w-lg space-y-1">
            <h2 className="font-display text-2xl font-semibold">Tu menú todavía está vacío</h2>
            <p className="text-sm text-pretty text-muted">
              Agrega tus platillos y bebidas uno por uno. Si quieres, primero crea tus categorías,
              como Tacos, Bebidas o Postres.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <Link to="nuevo" className={PRIMARY_LINK}>
              <Icon name="add" className="size-5" />
              Agregar producto
            </Link>
            <Link to="categorias" className={SECONDARY_LINK}>
              Crear categorías
            </Link>
          </div>
        </section>
      ) : (
        <>
          <div className="space-y-3">
            <label className="relative block max-w-md">
              <span className="sr-only">Buscar producto</span>
              <Icon
                name="search"
                className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted"
              />
              <input
                type="search"
                placeholder="Buscar producto…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="min-h-12 w-full rounded-xl border border-line bg-white pr-4 pl-12 placeholder:text-muted focus:outline-2 focus:outline-offset-1 focus:outline-leaf"
              />
            </label>
            <div
              role="group"
              aria-label="Filtrar por categoría"
              className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0"
            >
              <Chip active={filter === ALL} onClick={() => setFilter(ALL)}>
                Todos
              </Chip>
              {categories.data.map((category) => (
                <Chip
                  key={category.id}
                  active={filter === category.id}
                  onClick={() => setFilter(category.id)}
                >
                  {category.name}
                </Chip>
              ))}
              {hasUncategorized && (
                <Chip active={filter === NONE} onClick={() => setFilter(NONE)}>
                  Sin categoría
                </Chip>
              )}
              <Link
                to="categorias"
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-line px-4 text-sm font-medium text-muted hover:bg-sand hover:text-ink"
              >
                <Icon name="edit" className="size-4" />
                Editar categorías
              </Link>
            </div>
          </div>

          {shown.length === 0 ? (
            <p className="rounded-card border border-line bg-white p-6 text-center text-muted">
              {search
                ? `No encontramos productos con “${search}”.`
                : 'No hay productos en esta categoría.'}
            </p>
          ) : (
            <ul className="grid gap-4 md:grid-cols-2">
              {shown.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  category={
                    product.category_id
                      ? (categoryName.get(product.category_id) ?? '')
                      : 'Sin categoría'
                  }
                />
              ))}
            </ul>
          )}
        </>
      )}
    </>
  )
}

function normalize(text: string) {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: string
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-leaf ${
        active ? 'border-brand bg-brand text-white' : 'border-line bg-white hover:bg-sand'
      }`}
    >
      {children}
    </button>
  )
}

export function ProductPhoto({ src, className }: { src: string | null; className: string }) {
  return src ? (
    <img src={src} alt="" className={`shrink-0 rounded-xl border border-line object-cover ${className}`} />
  ) : (
    <span
      className={`grid shrink-0 place-items-center rounded-xl border border-line bg-sand text-muted ${className}`}
    >
      <Icon name="photo" className="size-1/2" />
    </span>
  )
}

function ProductCard({ product, category }: { product: Product; category: string }) {
  const business = useBusiness()
  const queryClient = useQueryClient()
  const toggle = useMutation({
    mutationFn: () => {
      const { id, photo_id: _, ...fields } = product
      return api<Product>('PUT', `/businesses/${business.id}/products/${id}`, {
        ...fields,
        is_available: !product.is_available,
      })
    },
    onSuccess: (updated) =>
      queryClient.setQueryData<Product[]>(productsKey(business.id), (list) =>
        list?.map((p) => (p.id === updated.id ? updated : p)),
      ),
  })
  const available = product.is_available

  return (
    <li
      className={`flex flex-col gap-4 rounded-card border border-line p-5 shadow-sm lg:p-6 ${
        available ? 'bg-white' : 'bg-sand'
      }`}
    >
      <div className="flex items-start gap-4">
        <ProductPhoto
          src={product.photo_id && photoUrl(business.id, product.photo_id)}
          className={`size-16 ${available ? '' : 'opacity-60'}`}
        />
        <div className="min-w-0 flex-1">
          <h2
            className={`font-display text-xl font-semibold wrap-break-word ${available ? '' : 'text-muted'}`}
          >
            {product.name}
          </h2>
          <p className="text-sm text-muted">{category}</p>
        </div>
        <p
          className={`shrink-0 font-display text-2xl font-semibold tabular-nums ${available ? '' : 'text-muted'}`}
        >
          {formatMoney(product.price_cents, business.currency)}
        </p>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
        <button
          type="button"
          aria-pressed={available}
          title={available ? 'Tocar para marcar como no disponible' : 'Tocar para marcar como disponible'}
          disabled={toggle.isPending}
          onClick={() => toggle.mutate()}
          className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-xs font-medium focus-visible:outline-2 focus-visible:outline-leaf ${
            available ? 'bg-brand-soft text-brand' : 'bg-amber-50 text-amber-950'
          }`}
        >
          <span
            aria-hidden="true"
            className={`size-2 rounded-full ${available ? 'bg-leaf' : 'bg-amber-950'}`}
          />
          {available ? 'Disponible' : 'No disponible'}
        </button>
        <Link to={product.id} className={SECONDARY_LINK}>
          <Icon name="edit" className="size-5" />
          Editar
        </Link>
      </div>
      <ErrorNote error={toggle.error} />
    </li>
  )
}
