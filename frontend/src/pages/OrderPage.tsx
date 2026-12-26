import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  api,
  type Category,
  type Order,
  type OrderInput,
  type OrderKind,
  type Product,
} from '../api.ts'
import { ErrorNote, formatMoney, Icon, Loading, ConfirmDialog } from '../ui.tsx'
import { useBusiness } from './BusinessPage.tsx'
import {
  normalize,
  photoUrl,
  PRIMARY_LINK,
  ProductPhoto,
  SECONDARY_LINK,
  useMenu,
} from './MenuPage.tsx'
import { ChargeDialog, useOrders, useRefreshRegister, useRegister } from './RegisterPage.tsx'

type Line = {
  product_id: string
  name: string
  unit_price_cents: number
  quantity: number
  note: string
}

const ALL = 'all'

/** Tomar un pedido nuevo (sin orderId) o agregarle cosas a uno que no se ha cobrado. */
export function OrderPage() {
  const { orderId } = useParams()
  const business = useBusiness()
  const register = useRegister(business.id)
  const orders = useOrders(business.id, Boolean(orderId))
  const { products, categories, error } = useMenu(business)

  const failure = error ?? register.error ?? orders.error
  if (failure) return <ErrorNote error={failure} />
  if (!register.data || !products.data || !categories.data || (orderId && !orders.data)) {
    return <Loading shape="cards" />
  }
  if (!register.data.session) {
    return <Message title="La caja está cerrada">Abre la caja para tomar pedidos.</Message>
  }
  const order = orderId ? orders.data?.find((o) => o.id === orderId) : undefined
  if (orderId && (!order || order.status !== 'open' || order.paid_at)) {
    return (
      <Message title="Este pedido ya no se puede cambiar">
        Ya se cobró, se cerró o se canceló.
      </Message>
    )
  }
  if (products.data.length === 0) {
    return (
      <Message title="Tu menú está vacío">
        Para tomar pedidos, primero agrega tus productos en Menú.
      </Message>
    )
  }
  return <OrderForm order={order} products={products.data} categories={categories.data} />
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  const business = useBusiness()
  return (
    <section className="mx-auto max-w-md space-y-4 rounded-card border border-line bg-white p-8 text-center shadow-sm">
      <h1 className="font-display text-2xl font-semibold">{title}</h1>
      <p className="text-muted">{children}</p>
      <Link to={`/negocios/${business.id}/caja`} className={PRIMARY_LINK}>
        Ir a Caja
      </Link>
    </section>
  )
}

function OrderForm({
  order,
  products,
  categories,
}: {
  order?: Order
  products: Product[]
  categories: Category[]
}) {
  const business = useBusiness()
  const navigate = useNavigate()
  const refresh = useRefreshRegister(business.id)
  const base = `/businesses/${business.id}`
  const money = (cents: number) => formatMoney(cents, business.currency)

  const [label, setLabel] = useState(order?.label ?? '')
  const [kind, setKind] = useState<OrderKind>(order?.kind ?? 'here')
  const [lines, setLines] = useState<Line[]>(
    () =>
      order?.items.flatMap((item) =>
        item.product_id ? [{ ...item, product_id: item.product_id }] : [],
      ) ?? [],
  )
  const [noteFor, setNoteFor] = useState<string | null>(null)
  const [filter, setFilter] = useState(ALL)
  const [search, setSearch] = useState('')
  const [charging, setCharging] = useState<Order | null>(null)

  // Al guardar se regresa a donde venía (el detalle, o la caja si es nuevo); al cobrar o
  // cancelar, a la caja.
  const back = () => void navigate('..', { relative: 'path' })
  const toRegister = () => void navigate(order ? '../..' : '..', { relative: 'path' })
  const total = lines.reduce((sum, line) => sum + line.unit_price_cents * line.quantity, 0)
  const count = lines.reduce((sum, line) => sum + line.quantity, 0)

  // Solo las categorías que tienen productos, en el orden del dueño.
  const usedCategories = categories.filter((c) => products.some((p) => p.category_id === c.id))
  const query = normalize(search)
  const shown = products
    .filter((p) => filter === ALL || p.category_id === filter)
    .filter((p) => normalize(p.name).includes(query))

  const add = (product: Product) =>
    setLines((current) =>
      current.some((line) => line.product_id === product.id)
        ? current.map((line) =>
            line.product_id === product.id ? { ...line, quantity: line.quantity + 1 } : line,
          )
        : [
            ...current,
            {
              product_id: product.id,
              name: product.name,
              unit_price_cents: product.price_cents,
              quantity: 1,
              note: '',
            },
          ],
    )
  const change = (productId: string, update: Partial<Line>) =>
    setLines((current) =>
      current
        .map((line) => (line.product_id === productId ? { ...line, ...update } : line))
        .filter((line) => line.quantity > 0),
    )

  const save = useMutation({
    mutationFn: (charge: boolean) => {
      const data: OrderInput = {
        label,
        kind,
        items: lines.map(({ product_id, quantity, note }) => ({ product_id, quantity, note })),
      }
      const request = order
        ? api<Order>('PUT', `${base}/orders/${order.id}`, data)
        : api<Order>('POST', `${base}/orders`, data)
      return request.then((saved) => ({ saved, charge }))
    },
    onSuccess: ({ saved, charge }) => {
      refresh()
      if (charge) setCharging(saved)
      else back()
    },
  })

  const [confirming, setConfirming] = useState(false)
  const cancel = useMutation({
    mutationFn: () => api('POST', `${base}/orders/${order?.id}/cancel`),
    onSuccess: () => {
      refresh()
      toRegister()
    },
  })
  const busy = save.isPending || cancel.isPending || charging !== null

  return (
    <>
      <header className="flex flex-wrap items-center gap-3">
        <Link to=".." relative="path" className={SECONDARY_LINK}>
          <Icon name="back" className="size-5" />
          {order ? 'Volver' : 'Pedidos'}
        </Link>
        <h1 className="font-display text-2xl font-semibold lg:text-3xl">
          {order ? `Pedido #${order.number}` : 'Nuevo pedido'}
        </h1>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
        <section className="space-y-4">
          <label className="relative block">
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
              className="block min-h-12 w-full rounded-xl border border-line bg-white pr-4 pl-12 focus:outline-2 focus:outline-offset-1 focus:outline-leaf"
            />
          </label>

          {usedCategories.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {[{ id: ALL, name: 'Todos' }, ...usedCategories].map((category) => (
                <button
                  key={category.id}
                  type="button"
                  aria-pressed={filter === category.id}
                  onClick={() => setFilter(category.id)}
                  className={`min-h-11 rounded-full border px-4 font-medium ${
                    filter === category.id
                      ? 'border-brand bg-brand text-white'
                      : 'border-line bg-white hover:bg-sand'
                  }`}
                >
                  {category.name}
                </button>
              ))}
            </div>
          )}

          {shown.length === 0 ? (
            <p className="rounded-card border border-dashed border-line bg-white p-6 text-center text-muted">
              No encontramos ese producto.
            </p>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {shown.map((product) => {
                const inOrder = lines.find((line) => line.product_id === product.id)?.quantity
                return (
                  <li key={product.id}>
                    <button
                      type="button"
                      disabled={!product.is_available}
                      onClick={() => add(product)}
                      className={`relative flex h-full w-full flex-col items-start gap-2 rounded-card border bg-white p-4 text-left shadow-sm hover:border-leaf ${inOrder ? 'border-leaf' : 'border-line'} focus-visible:outline-2 focus-visible:outline-leaf disabled:border-transparent disabled:bg-sand disabled:shadow-none`}
                    >
                      <ProductPhoto
                        src={product.photo_id && photoUrl(business.id, product.photo_id)}
                        className={`size-12 ${product.is_available ? '' : 'opacity-50'}`}
                      />
                      {inOrder && (
                        // key: al cambiar la cantidad, el número hace "pop" para confirmar el toque.
                        <span
                          key={inOrder}
                          className="animate-pop absolute top-3 right-3 grid size-7 place-items-center rounded-full bg-brand text-sm font-semibold text-white tabular-nums"
                        >
                          {inOrder}
                        </span>
                      )}
                      <span className="mt-auto font-medium text-pretty">{product.name}</span>
                      {product.is_available ? (
                        <span className="font-display text-lg font-semibold text-brand tabular-nums">
                          {money(product.price_cents)}
                        </span>
                      ) : (
                        <span className="text-xs text-muted">No disponible</span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section
          id="pedido"
          className="scroll-mt-4 space-y-4 rounded-card border border-line bg-white p-5 shadow-sm lg:sticky lg:top-8"
        >
          <h2 className="font-display text-xl font-semibold">Pedido actual</h2>
          <label className="block">
            <span className="text-sm font-medium">Mesa o nombre</span>
            <input
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              maxLength={60}
              placeholder={kind === 'here' ? 'Mesa 4' : 'Juan'}
              className="mt-1.5 block min-h-12 w-full rounded-xl border border-line bg-white px-4 focus:outline-2 focus:outline-offset-1 focus:outline-leaf"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['here', 'Comer aquí'],
                ['to_go', 'Para llevar'],
              ] as const
            ).map(([id, text]) => (
              <button
                key={id}
                type="button"
                aria-pressed={kind === id}
                onClick={() => setKind(id)}
                className={`min-h-11 rounded-xl border text-sm font-medium ${
                  kind === id ? 'border-leaf bg-brand-soft text-brand' : 'border-line hover:bg-sand'
                }`}
              >
                {text}
              </button>
            ))}
          </div>

          {lines.length === 0 ? (
            <p className="rounded-xl bg-sand p-4 text-center text-sm text-muted">
              Toca un producto para agregarlo.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {lines.map((line) => (
                <li key={line.product_id} className="animate-enter space-y-2 py-3">
                  <div className="flex justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium">{line.name}</p>
                      <p className="text-xs text-muted">
                        {money(line.unit_price_cents)} c/u
                        {line.note && ` · ${line.note}`}
                      </p>
                    </div>
                    <p className="font-semibold tabular-nums">
                      {money(line.unit_price_cents * line.quantity)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={`Quitar un ${line.name}`}
                      onClick={() => change(line.product_id, { quantity: line.quantity - 1 })}
                      className="grid size-11 place-items-center rounded-xl border border-line bg-sand hover:bg-line/50"
                    >
                      <Icon name="minus" className="size-5" />
                    </button>
                    <span className="w-8 text-center text-lg font-semibold tabular-nums">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      aria-label={`Agregar otro ${line.name}`}
                      onClick={() => change(line.product_id, { quantity: line.quantity + 1 })}
                      className="grid size-11 place-items-center rounded-xl border border-line bg-sand hover:bg-line/50"
                    >
                      <Icon name="add" className="size-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setNoteFor(noteFor === line.product_id ? null : line.product_id)
                      }
                      className="ml-auto min-h-11 rounded-xl px-3 text-sm text-muted hover:bg-sand"
                    >
                      {line.note ? 'Cambiar nota' : 'Agregar nota'}
                    </button>
                  </div>
                  {noteFor === line.product_id && (
                    <input
                      value={line.note}
                      onChange={(event) => change(line.product_id, { note: event.target.value })}
                      onKeyDown={(event) => event.key === 'Enter' && setNoteFor(null)}
                      maxLength={100}
                      placeholder="Sin cebolla, bien dorado…"
                      aria-label={`Nota para ${line.name}`}
                      autoFocus
                      className="block min-h-11 w-full rounded-xl border border-line px-3 text-sm focus:outline-2 focus:outline-offset-1 focus:outline-leaf"
                    />
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className="flex items-baseline justify-between border-t border-line pt-4">
            <span className="font-display text-lg font-semibold">Total</span>
            <span className="font-display text-3xl font-bold tabular-nums">{money(total)}</span>
          </div>

          <ErrorNote error={save.error ?? cancel.error} />
          <div className="space-y-2">
            <button
              type="button"
              className={`${PRIMARY_LINK} w-full disabled:opacity-60`}
              disabled={lines.length === 0 || busy}
              onClick={() => save.mutate(true)}
            >
              Cobrar ahora
            </button>
            <button
              type="button"
              className={`${SECONDARY_LINK} w-full disabled:opacity-60`}
              disabled={lines.length === 0 || busy}
              onClick={() => save.mutate(false)}
            >
              {save.isPending ? 'Guardando…' : order ? 'Guardar cambios' : 'Cobrar después'}
            </button>
            {order && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming(true)}
                className="min-h-12 w-full rounded-xl font-medium text-red-800 hover:bg-red-50 disabled:opacity-60"
              >
                Cancelar pedido
              </button>
            )}
            {order && confirming && (
              <ConfirmDialog
                title={`¿Cancelar el pedido #${order.number}?`}
                message="No se va a cobrar y queda marcado como cancelado en el corte."
                confirmLabel="Sí, cancelar pedido"
                cancelLabel="No, conservarlo"
                busy={cancel.isPending}
                onConfirm={() =>
                  cancel.mutate(undefined, { onSettled: () => setConfirming(false) })
                }
                onCancel={() => setConfirming(false)}
              />
            )}
          </div>
        </section>
      </div>

      {/* En el celular el pedido queda abajo: esta barra lleva a él. */}
      {lines.length > 0 && (
        <a
          href="#pedido"
          className="press sticky bottom-20 z-10 flex min-h-14 items-center justify-between rounded-card bg-brand px-5 font-semibold text-white shadow-lg lg:hidden"
        >
          <span>
            Ver pedido ·{' '}
            <span key={count} className="animate-pop inline-block tabular-nums">
              {count}
            </span>{' '}
            {count === 1 ? 'producto' : 'productos'}
          </span>
          <span className="tabular-nums">{money(total)}</span>
        </a>
      )}

      {charging && (
        <ChargeDialog
          order={charging}
          closeAfter={false}
          onDone={(paid) => (paid ? toRegister() : back())}
        />
      )}
    </>
  )
}
