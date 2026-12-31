import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import {
  api,
  PAYMENT_NAMES,
  type Business,
  type Order,
  type PaymentMethod,
  type Register,
} from '../api.ts'
import {
  ErrorNote,
  Icon,
  Loading,
  FilterTabs,
  afterDialogExit,
  formatMoney,
  type IconName,
} from '../ui.tsx'
import { businessKey, useBusiness } from './BusinessPage.tsx'
import { PRIMARY_LINK, SECONDARY_LINK } from './MenuPage.tsx'
import { parsePrice } from './ProductPage.tsx'
import { DigitalTicketPanel } from './DigitalTicket.tsx'
import { capitalize, PrintTicket, printTicket } from './Ticket.tsx'

export const registerKey = (businessId: string) => [...businessKey(businessId), 'register']
export const ordersKey = (businessId: string) => [...businessKey(businessId), 'orders']
// Después de este tiempo, el cronómetro se pone ámbar.
const SLOW_MS = 15 * 60 * 1000

export function useRegister(businessId: string) {
  return useQuery({
    queryKey: registerKey(businessId),
    queryFn: async () => {
      const register = await api<Register>('GET', `/businesses/${businessId}/register`)
      // Diferencia con el reloj del servidor, para que todos los cronómetros coincidan.
      clockOffset = Date.parse(register.now) - Date.now()
      return register
    },
  })
}

export function useOrders(businessId: string, enabled = true) {
  return useQuery({
    queryKey: ordersKey(businessId),
    queryFn: () => api<Order[]>('GET', `/businesses/${businessId}/orders`),
    enabled,
    // Para ver los pedidos que toma otra persona en otra caja.
    refetchInterval: 15_000,
  })
}

/** Después de cobrar o cambiar un pedido, se recargan la lista y lo vendido. */
export function useRefreshRegister(businessId: string) {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: ordersKey(businessId) })
    void queryClient.invalidateQueries({ queryKey: registerKey(businessId) })
  }
}

let clockOffset = 0

function useNow() {
  const [now, setNow] = useState(() => Date.now() + clockOffset)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() + clockOffset), 1000)
    return () => clearInterval(timer)
  }, [])
  return now
}

export function formatDuration(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = String(seconds % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${String(m).padStart(2, '0')}:${s}`
}

export function formatTime(iso: string, business: Business) {
  return new Date(iso).toLocaleTimeString('es-MX', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: business.timezone,
  })
}

/** "Mesa 3", "Para llevar: Juan"… */
export function orderName(order: Pick<Order, 'label' | 'kind'>) {
  if (order.kind === 'here') return order.label || 'Sin nombre'
  return order.label ? `Para llevar: ${order.label}` : 'Para llevar'
}

/** Pantalla de Caja: abrirla, o la lista de pedidos si ya está abierta. */
export function RegisterPage() {
  const business = useBusiness()
  const register = useRegister(business.id)

  if (register.error) return <ErrorNote error={register.error} />
  if (!register.data) return <Loading shape="cards" />
  if (!register.data.session) return <OpenRegister register={register.data} />
  return <OrdersList register={register.data} />
}

function OpenRegister({ register }: { register: Register }) {
  const business = useBusiness()
  const refresh = useRefreshRegister(business.id)
  const suggested = register.suggested_opening_cents
  const [amount, setAmount] = useState(suggested === null ? '' : (suggested / 100).toFixed(2))

  const open = useMutation({
    mutationFn: () => {
      const cents = amount.trim() === '' ? 0 : parsePrice(amount)
      if (cents === null) throw new Error('Escribe la cantidad con números, por ejemplo 500')
      return api('POST', `/businesses/${business.id}/register/open`, { opening_cash_cents: cents })
    },
    onSuccess: refresh,
  })

  return (
    <section className="mx-auto mt-4 w-full max-w-md rounded-card border border-line bg-white p-6 text-center shadow-sm sm:p-8 lg:mt-16">
      <span className="mx-auto grid size-16 place-items-center rounded-full bg-sand text-ink">
        <Icon name="register" className="size-8" />
      </span>
      <h1 className="mt-4 font-display text-3xl font-bold">La caja está cerrada</h1>
      <p className="mt-1 text-sm text-pretty text-muted">
        Abre la caja para empezar a tomar pedidos y cobrar hoy.
      </p>
      <form
        className="mt-6 space-y-4 text-left"
        onSubmit={(event) => {
          event.preventDefault()
          open.mutate()
        }}
      >
        <MoneyInput
          label="¿Con cuánto efectivo empiezas?"
          hint="Fondo de caja para dar cambio."
          value={amount}
          onChange={setAmount}
          autoFocus
        />
        <ErrorNote error={open.error} />
        <button type="submit" className={`${PRIMARY_LINK} w-full`} disabled={open.isPending}>
          <Icon name="unlock" className="size-5" />
          {open.isPending ? 'Abriendo…' : 'Abrir caja'}
        </button>
        {business.role !== 'cashier' && (
          <Link to="cortes" className={`${SECONDARY_LINK} w-full`}>
            <Icon name="history" className="size-5" />
            Ver historial de cortes
          </Link>
        )}
      </form>
    </section>
  )
}

export function MoneyInput({
  label,
  hint,
  value,
  onChange,
  autoFocus,
}: {
  label: string
  hint?: string
  value: string
  onChange: (value: string) => void
  autoFocus?: boolean
}) {
  return (
    <label className="block">
      <span className="text-sm font-medium">{label}</span>
      <span className="relative mt-1.5 block">
        <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-lg text-muted">
          $
        </span>
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          inputMode="decimal"
          placeholder="0.00"
          autoFocus={autoFocus}
          className="block min-h-14 w-full rounded-xl border border-line bg-white pr-4 pl-9 font-display text-2xl font-semibold tabular-nums focus:outline-2 focus:outline-offset-1 focus:outline-leaf"
        />
      </span>
      {hint && <span className="mt-1 block text-sm text-muted">{hint}</span>}
    </label>
  )
}

type Filter = 'all' | 'open' | 'done'

function OrdersList({ register }: { register: Register }) {
  const business = useBusiness()
  const orders = useOrders(business.id)
  const [filter, setFilter] = useState<Filter>('all')
  const [charging, setCharging] = useState<Order | null>(null)
  const session = register.session!

  if (orders.error) return <ErrorNote error={orders.error} />
  const all = orders.data ?? []
  const open = all.filter((o) => o.status === 'open')
  const shown =
    filter === 'all' ? all : filter === 'open' ? open : all.filter((o) => o.status !== 'open')
  const tabs: { id: Filter; label: string; count: number }[] = [
    { id: 'all', label: 'Todos', count: all.length },
    { id: 'open', label: 'Abiertos', count: open.length },
    { id: 'done', label: 'Cerrados', count: all.length - open.length },
  ]

  return (
    <>
      <header className="flex flex-wrap items-center gap-4 rounded-card border border-line bg-white p-4 shadow-sm sm:p-5">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 font-medium">
            <span className="size-2.5 shrink-0 rounded-full bg-leaf" />
            Caja abierta desde las {formatTime(session.opened_at, business)}
          </p>
          {session.opened_by && (
            <p className="pl-4.5 text-sm text-muted">Abrió: {session.opened_by}</p>
          )}
        </div>
        <div className="rounded-xl bg-sand px-4 py-2">
          <p className="text-xs text-muted">Vendido hoy</p>
          <p className="font-display text-2xl font-bold tabular-nums">
            {formatMoney(register.sales_cents, business.currency)}
          </p>
        </div>
        <div className="flex w-full gap-3 sm:w-auto">
          <Link
            to="cerrar"
            className={`${SECONDARY_LINK} flex-1 px-3 whitespace-nowrap sm:flex-none sm:px-4`}
          >
            {/* En pantallas angostas sin ícono, para que ambos quepan en un renglón. */}
            <Icon name="lock" className="size-5 max-[400px]:hidden" />
            Cerrar caja
          </Link>
          <Link
            to="nuevo"
            className={`${PRIMARY_LINK} flex-1 px-3 whitespace-nowrap sm:flex-none sm:px-6`}
          >
            <Icon name="add" className="size-5 max-[400px]:hidden" />
            Nuevo pedido
          </Link>
        </div>
      </header>

      <FilterTabs
        label="Filtrar pedidos"
        tabs={tabs}
        value={filter}
        onChange={setFilter}
        showCounts={!!orders.data}
      />

      {!orders.data ? (
        <Loading shape="cards" />
      ) : shown.length === 0 ? (
        <section className="rounded-card border border-dashed border-line bg-white p-8 text-center text-muted">
          {all.length === 0
            ? 'Todavía no hay pedidos. Toca "Nuevo pedido" para empezar.'
            : 'No hay pedidos aquí.'}
        </section>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((order) => (
            <OrderCard key={order.id} order={order} onCharge={() => setCharging(order)} />
          ))}
        </ul>
      )}

      {charging && <ChargeDialog order={charging} closeAfter onDone={() => setCharging(null)} />}
    </>
  )
}

/** Cronómetro del pedido y el botón de "listo", que comparten la tarjeta y el detalle. */
export function useOrderTiming(order: Order) {
  const business = useBusiness()
  const refresh = useRefreshRegister(business.id)
  const now = useNow()
  // "Listo" se ve al instante, sin esperar al servidor; si falla, se regresa.
  const [readyNow, setReadyNow] = useState<string | null>(null)
  const ready = useMutation({
    mutationFn: () => api('POST', `/businesses/${business.id}/orders/${order.id}/ready`),
    onMutate: () => setReadyNow(new Date(now).toISOString()),
    onError: () => setReadyNow(null),
    onSuccess: refresh,
  })
  const readyAt = order.ready_at ?? readyNow
  // El cronómetro mide cuánto tardó en estar listo, aunque todavía no se cobre.
  const stoppedAt = readyAt ?? order.closed_at
  const elapsed = (stoppedAt ? Date.parse(stoppedAt) : now) - Date.parse(order.created_at)
  return { readyAt, elapsed, ready }
}

export function OrderTimePill({
  order,
  readyAt,
  elapsed,
  className = '',
}: {
  order: Order
  readyAt: string | null
  elapsed: number
  className?: string
}) {
  if (order.status !== 'open') {
    return (
      <Pill className={`bg-sand text-muted ${className}`}>
        {order.status === 'closed' ? 'Cerrado' : 'Cancelado'}
      </Pill>
    )
  }
  if (readyAt) {
    return (
      <Pill
        className={`animate-pop bg-brand-soft text-brand ${className}`}
        label={`Listo en ${formatDuration(elapsed)}`}
      >
        <Icon name="done" className="size-4" />
        Listo · <span className="tabular-nums">{formatDuration(elapsed)}</span>
      </Pill>
    )
  }
  return (
    <Pill
      className={`${
        elapsed >= SLOW_MS
          ? 'border border-amber-300 bg-amber-50 text-amber-900'
          : 'bg-sand text-muted'
      } ${className}`}
      label={`Tiempo abierto ${formatDuration(elapsed)}`}
    >
      <Icon name="clock" className="size-4" />
      <span className="tabular-nums">{formatDuration(elapsed)}</span>
    </Pill>
  )
}

/** Renglones de productos de un pedido: cantidad, nombre, nota y precio. */
export function OrderLines({ order, className = '' }: { order: Order; className?: string }) {
  const business = useBusiness()
  return (
    <ul
      className={`flex flex-col gap-1.5 ${order.status === 'cancelled' ? 'text-muted line-through' : ''} ${className}`}
    >
      {order.items.map((item, i) => (
        // Las líneas de un pedido no cambian de lugar: la posición sirve de llave.
        <li key={i} className="flex justify-between gap-3">
          <span className="min-w-0">
            <strong className="font-semibold tabular-nums">{item.quantity}</strong> {item.name}
            {item.note && <span className="block text-xs text-muted">{item.note}</span>}
          </span>
          <span className="shrink-0 tabular-nums">
            {formatMoney(item.quantity * item.unit_price_cents, business.currency)}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Tarjeta de un pedido. Sin onCharge solo se ve, como en el historial. */
export function OrderCard({ order, onCharge }: { order: Order; onCharge?: () => void }) {
  const business = useBusiness()
  const isOpen = order.status === 'open'
  const cancelled = order.status === 'cancelled'
  const money = (cents: number) => formatMoney(cents, business.currency)
  const { readyAt, elapsed, ready } = useOrderTiming(order)
  // En la caja se toca para ver el pedido; en el historial solo se ve.
  // Cerrado también se abre, para volver a dar el ticket; cancelado no tiene ticket.
  const canOpen = !!onCharge && !cancelled
  const timePill = <OrderTimePill order={order} readyAt={readyAt} elapsed={elapsed} />

  const readyButton = (className: string, text: string) => (
    <button
      type="button"
      className={`${SECONDARY_LINK} relative z-10 px-3 text-sm whitespace-nowrap ${className}`}
      onClick={() => ready.mutate()}
    >
      <Icon name="timer" className="size-5" />
      {text}
    </button>
  )
  const chargeButton = (className: string, text: string) => (
    <button
      type="button"
      className={`${PRIMARY_LINK} relative z-10 px-3 text-lg whitespace-nowrap ${className}`}
      onClick={onCharge}
    >
      <Icon name="cash" className="size-5" />
      {text}
    </button>
  )

  return (
    <li
      className={`animate-enter relative flex flex-col justify-between gap-4 rounded-card border border-line bg-white p-5 shadow-sm transition-colors sm:p-6 ${
        canOpen ? 'has-[a:hover]:border-brand/40' : ''
      } ${cancelled ? 'opacity-70' : ''}`}
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-2xl leading-tight font-semibold tabular-nums">
                #{order.number}
              </h2>
              <Pill
                className={order.kind === 'here' ? 'bg-brand-soft text-brand' : 'bg-sand text-ink'}
              >
                {order.kind === 'here' ? 'Aquí' : 'Para llevar'}
              </Pill>
            </div>
            <p className={`mt-0.5 font-medium break-words ${order.label ? '' : 'text-muted'}`}>
              {order.label || 'Sin nombre'}
            </p>
          </div>
          {timePill}
        </div>

        <OrderLines order={order} className="border-y border-line py-3" />
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <span className="flex flex-wrap items-center gap-2 text-sm text-muted">
            Total
            {cancelled ? (
              <Pill className="bg-sand text-muted">No se cobró</Pill>
            ) : (
              order.payment_method && (
                <Pill className="bg-sand text-ink">
                  Pagado: {PAYMENT_NAMES[order.payment_method]}
                </Pill>
              )
            )}
          </span>
          <p
            className={`font-display text-3xl font-bold tabular-nums ${cancelled ? 'text-muted line-through' : ''}`}
          >
            {money(order.total_cents)}
          </p>
        </div>

        {canOpen && (
          <>
            <Link
              to={order.id}
              className="flex min-h-11 items-center justify-between border-t border-line pt-1 text-sm text-muted after:absolute after:inset-0 after:rounded-card hover:text-ink focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-leaf"
            >
              {isOpen ? 'Toca para ver detalles' : 'Toca para ver el ticket'}
              <Icon name="chevron" className="size-5" />
            </Link>
            {!isOpen ? null : !order.paid_at ? (
              readyAt ? (
                chargeButton('w-full', 'Cobrar y cerrar')
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {readyButton('', 'Pedido listo')}
                  {chargeButton('', 'Cobrar')}
                </div>
              )
            ) : (
              !readyAt && readyButton('w-full', 'Marcar listo')
            )}
          </>
        )}
        <ErrorNote error={ready.error} />
      </div>
    </li>
  )
}

export function Pill({
  className,
  label,
  children,
}: {
  className: string
  /** Para lectores de pantalla, cuando el contenido es solo un ícono y un número. */
  label?: string
  children: React.ReactNode
}) {
  return (
    <span
      aria-label={label}
      role={label ? 'img' : undefined}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${className}`}
    >
      {children}
    </span>
  )
}

const METHODS: { id: PaymentMethod; label: string; icon: IconName }[] = [
  { id: 'cash', label: 'Efectivo', icon: 'cash' },
  { id: 'card', label: 'Tarjeta', icon: 'card' },
  { id: 'transfer', label: 'Transferencia', icon: 'bank' },
]

/** Billetes con que probablemente paguen: el total redondeado hacia arriba. */
function quickAmounts(total: number) {
  const options = [5000, 10000, 20000, 50000, 100000].map((step) => Math.ceil(total / step) * step)
  return [...new Set(options)].filter((cents) => cents >= total && cents > 0).slice(0, 3)
}

/** Ventana para cobrar. closeAfter: además marca el pedido como entregado. */
export function ChargeDialog({
  order,
  closeAfter,
  onDone,
}: {
  order: Order
  closeAfter: boolean
  onDone: (paid: boolean) => void
}) {
  const business = useBusiness()
  const refresh = useRefreshRegister(business.id)
  const dialog = useRef<HTMLDialogElement>(null)
  const paid = useRef(false)
  const ticket = useRef<HTMLDivElement>(null)
  // Ya cobrado: la ventana cambia a "Cobrado" y pregunta cómo quiere su ticket.
  const [paidOrder, setPaidOrder] = useState<Order | null>(null)
  const [digital, setDigital] = useState(false)
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [received, setReceived] = useState('')
  const money = (cents: number) => formatMoney(cents, business.currency)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  // Con tarjeta, si el negocio le pasa la comisión al cliente, se suma (igual que en el servidor).
  const surcharge =
    method === 'card' && business.card_fee_enabled && business.card_fee_to_customer
      ? Math.round((order.total_cents * business.card_fee_bp) / 10000)
      : 0
  const receivedCents = received.trim() === '' ? null : parsePrice(received)
  const change = receivedCents === null ? null : receivedCents - order.total_cents
  const shortCash = method === 'cash' && change !== null && change < 0

  const pay = useMutation({
    mutationFn: () => {
      if (method === 'cash' && received.trim() !== '' && receivedCents === null) {
        throw new Error('Escribe con cuánto paga usando números, por ejemplo 200')
      }
      return api<Order>('POST', `/businesses/${business.id}/orders/${order.id}/pay`, {
        method,
        cash_received_cents: method === 'cash' ? receivedCents : null,
        close: closeAfter,
      })
    },
    onSuccess: (saved) => {
      refresh()
      paid.current = true
      setPaidOrder(saved)
    },
  })
  const close = () => dialog.current?.close()
  const print = () => {
    // Ya impreso (o cancelada la impresión), de vuelta a la caja.
    window.addEventListener('afterprint', close, { once: true })
    printTicket(ticket.current)
  }

  return (
    <dialog
      ref={dialog}
      onClose={() => afterDialogExit(() => onDone(paid.current))}
      className={`m-auto w-[calc(100%-2rem)] rounded-card bg-white p-0 shadow-xl ${
        digital ? 'max-w-2xl' : 'max-w-md'
      }`}
    >
      {paidOrder && digital ? (
        <DigitalTicketPanel order={paidOrder} onClose={close} />
      ) : paidOrder ? (
        <>
          <Paid
            order={paidOrder}
            onDigital={() => setDigital(true)}
            onPrint={print}
            onDone={close}
          />
          <PrintTicket ref={ticket} order={paidOrder} business={business} kind="ticket" />
        </>
      ) : (
        <form
          method="dialog"
          className="space-y-5 p-6"
          onSubmit={(event) => {
            event.preventDefault()
            pay.mutate()
          }}
        >
          <header className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm text-muted">
                {orderName(order)} · Pedido #{order.number}
              </p>
              <h2 className="font-display text-xl font-semibold">Total a cobrar</h2>
            </div>
            <button
              type="button"
              aria-label="Cerrar"
              className="grid size-11 place-items-center rounded-full hover:bg-sand"
              onClick={() => dialog.current?.close()}
            >
              <Icon name="close" className="size-5" />
            </button>
          </header>

          <div className="rounded-xl bg-sand py-5 text-center">
            <p className="font-display text-4xl font-bold tabular-nums">
              {money(order.total_cents + surcharge)}
            </p>
            {surcharge > 0 && (
              <p className="animate-enter mt-1 text-sm text-muted">
                Incluye {money(surcharge)} de comisión por tarjeta ({business.card_fee_bp / 100} %)
              </p>
            )}
          </div>

          <fieldset>
            <legend className="text-sm font-medium">Forma de pago</legend>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {METHODS.map((m) => (
                <label
                  key={m.id}
                  className={`flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border text-xs font-medium has-focus-visible:outline-2 has-focus-visible:outline-leaf ${
                    method === m.id
                      ? 'border-leaf bg-brand-soft text-brand'
                      : 'border-line hover:bg-sand'
                  }`}
                >
                  <input
                    type="radio"
                    name="method"
                    value={m.id}
                    checked={method === m.id}
                    onChange={() => setMethod(m.id)}
                    className="sr-only"
                  />
                  <Icon name={m.icon} className="size-5" />
                  {m.label}
                </label>
              ))}
            </div>
          </fieldset>

          {method === 'cash' && (
            <div className="space-y-3">
              <MoneyInput
                label="¿Con cuánto paga?"
                value={received}
                onChange={setReceived}
                autoFocus
              />
              <div className="grid grid-cols-3 gap-2">
                {quickAmounts(order.total_cents).map((cents) => (
                  <button
                    key={cents}
                    type="button"
                    onClick={() => setReceived((cents / 100).toFixed(2))}
                    className={`min-h-12 rounded-xl border font-semibold tabular-nums ${
                      receivedCents === cents
                        ? 'border-leaf bg-brand-soft text-brand'
                        : 'border-line bg-sand hover:bg-line/50'
                    }`}
                  >
                    {money(cents).replace(/\.00$/, '')}
                  </button>
                ))}
              </div>
              {change !== null && (
                <p
                  aria-live="polite"
                  className={`animate-enter flex items-center justify-between rounded-xl border px-4 py-3 font-semibold ${
                    shortCash
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-leaf/50 bg-brand-soft text-brand'
                  }`}
                >
                  {shortCash ? 'Falta:' : 'Cambio:'}
                  <span className="font-display text-2xl tabular-nums">
                    {money(Math.abs(change))}
                  </span>
                </p>
              )}
            </div>
          )}

          <ErrorNote error={pay.error} />
          <button
            type="submit"
            className={`${PRIMARY_LINK} w-full disabled:opacity-60`}
            disabled={pay.isPending || shortCash}
          >
            <Icon name="check" className="size-5" />
            {pay.isPending ? 'Cobrando…' : 'Confirmar pago'}
          </button>
        </form>
      )}
    </dialog>
  )
}

/** Ya se cobró: lo que se cobró, el cambio a la vista, y cómo quiere su ticket. */
function Paid({
  order,
  onDigital,
  onPrint,
  onDone,
}: {
  order: Order
  onDigital: () => void
  onPrint: () => void
  onDone: () => void
}) {
  const business = useBusiness()
  const money = (cents: number) => formatMoney(cents, business.currency)
  const received = order.payment_method === 'cash' ? order.cash_received_cents : null
  const change = received === null ? 0 : received - order.total_cents

  return (
    <div className="animate-enter space-y-6 p-6 sm:p-8">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="animate-pop grid size-16 place-items-center rounded-full bg-brand-soft">
          <span className="grid size-9 place-items-center rounded-full bg-brand text-white">
            <Icon name="done" className="size-5" />
          </span>
        </span>
        <h2 className="font-display text-4xl font-bold">Cobrado</h2>
        <p className="font-semibold tabular-nums">
          Pedido #{order.number} · {money(order.total_cents)}
        </p>
        {order.payment_method && (
          <p className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-sm text-muted tabular-nums">
            {capitalize(PAYMENT_NAMES[order.payment_method])}
            {received !== null && <> · Recibió {money(received)}</>}
            {change > 0 && (
              <span className="rounded-lg bg-brand-soft px-2 py-1 font-semibold text-brand">
                Cambio {money(change)}
              </span>
            )}
          </p>
        )}
      </div>

      <div className="space-y-3 border-t border-line pt-5">
        <h3 className="text-center font-display text-lg font-semibold">¿Cómo quiere su ticket?</h3>
        <TicketChoice
          icon="qr"
          title="Digital"
          text="Escanea un código QR"
          tinted
          onClick={onDigital}
        />
        <TicketChoice icon="print" title="Impreso" text="Ticket en papel" onClick={onPrint} />
        <TicketChoice
          primary
          icon="done"
          title="Sin ticket"
          text="Regresar rápido a la caja"
          onClick={onDone}
        />
      </div>
    </div>
  )
}

function TicketChoice({
  icon,
  title,
  text,
  primary = false,
  tinted = false,
  onClick,
}: {
  icon: IconName
  title: string
  text: string
  primary?: boolean
  tinted?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      // La opción más rápida queda lista para Enter.
      autoFocus={primary}
      onClick={onClick}
      className={`flex min-h-18 w-full items-center gap-4 rounded-xl p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf ${
        primary ? 'bg-brand text-white hover:bg-brand/90' : 'border border-line hover:bg-sand'
      }`}
    >
      <span
        className={`grid size-11 shrink-0 place-items-center rounded-xl ${
          primary ? 'bg-white/15' : tinted ? 'bg-brand-soft text-brand' : 'bg-sand'
        }`}
      >
        <Icon name={icon} className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{title}</span>
        <span className={`block text-sm ${primary ? 'text-white/85' : 'text-muted'}`}>{text}</span>
      </span>
      <Icon name={primary ? 'forward' : 'chevron'} className="size-5 shrink-0" />
    </button>
  )
}
