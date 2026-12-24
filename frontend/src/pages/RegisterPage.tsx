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
import { toast } from 'sonner'
import { ErrorNote, Icon, Loading, SlidingPill, afterDialogExit, formatMoney, type IconName } from '../ui.tsx'
import { businessKey, useBusiness } from './BusinessPage.tsx'
import { PRIMARY_LINK, SECONDARY_LINK } from './MenuPage.tsx'
import { parsePrice } from './ProductPage.tsx'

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
  const shown = filter === 'all' ? all : filter === 'open' ? open : all.filter((o) => o.status !== 'open')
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
          <Link to="cerrar" className={`${SECONDARY_LINK} flex-1 px-3 whitespace-nowrap sm:flex-none sm:px-4`}>
            {/* En pantallas angostas sin ícono, para que ambos quepan en un renglón. */}
            <Icon name="lock" className="size-5 max-[400px]:hidden" />
            Cerrar caja
          </Link>
          <Link to="nuevo" className={`${PRIMARY_LINK} flex-1 px-3 whitespace-nowrap sm:flex-none sm:px-6`}>
            <Icon name="add" className="size-5 max-[400px]:hidden" />
            Nuevo pedido
          </Link>
        </div>
      </header>

      <div role="tablist" aria-label="Filtrar pedidos" className="relative flex flex-wrap gap-2">
        <SlidingPill value={filter} className="rounded-full bg-brand" />
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={filter === tab.id}
            onClick={() => setFilter(tab.id)}
            className={`relative flex min-h-11 items-center gap-2 rounded-full border px-4 font-medium ${
              filter === tab.id
                ? 'border-transparent text-white'
                : 'border-line bg-white hover:bg-sand'
            }`}
          >
            {tab.label}
            {orders.data && (
            <span
              className={`grid min-w-6 place-items-center rounded-full px-1.5 text-xs tabular-nums ${
                filter === tab.id ? 'bg-white text-brand' : 'bg-sand text-muted'
              }`}
            >
              {tab.count}
            </span>
            )}
          </button>
        ))}
      </div>

      {!orders.data ? (
        <Loading shape="cards" />
      ) : shown.length === 0 ? (
        <section className="rounded-card border border-dashed border-line bg-white p-8 text-center text-muted">
          {all.length === 0 ? 'Todavía no hay pedidos. Toca "Nuevo pedido" para empezar.' : 'No hay pedidos aquí.'}
        </section>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((order) => (
            <OrderCard key={order.id} order={order} onCharge={() => setCharging(order)} />
          ))}
        </ul>
      )}

      {charging && (
        <ChargeDialog order={charging} closeAfter onDone={() => setCharging(null)} />
      )}
    </>
  )
}

/** Tarjeta de un pedido. Sin onCharge solo se ve, como en el historial. */
export function OrderCard({ order, onCharge }: { order: Order; onCharge?: () => void }) {
  const business = useBusiness()
  const refresh = useRefreshRegister(business.id)
  const now = useNow()
  const isOpen = order.status === 'open'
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
  const running = isOpen && !readyAt
  const stoppedAt = readyAt ?? order.closed_at
  const elapsed = (stoppedAt ? Date.parse(stoppedAt) : now) - Date.parse(order.created_at)

  const statusPill = !isOpen ? (
    <Pill className="bg-sand text-muted">{order.status === 'closed' ? 'Cerrado' : 'Cancelado'}</Pill>
  ) : readyAt ? (
    <Pill className="animate-pop bg-brand-soft text-brand">
      <Icon name="done" className="size-3.5" /> Listo
    </Pill>
  ) : (
    <Pill className="bg-brand-soft text-brand">
      <span className="size-1.5 rounded-full bg-leaf" /> Abierto
    </Pill>
  )

  const readyButton = (className: string, text: string) => (
    <button
      type="button"
      className={`${SECONDARY_LINK} whitespace-nowrap ${className}`}
      onClick={() => ready.mutate()}
    >
      <Icon name="done" className="size-5" />
      {text}
    </button>
  )

  return (
    <li
      className={`animate-enter flex flex-col gap-3 rounded-card border bg-white p-5 shadow-sm ${
        isOpen ? 'border-leaf/60' : 'border-line'
      } ${order.status === 'cancelled' ? 'opacity-70' : ''}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-xl leading-tight font-semibold text-balance">
            #{order.number} · {orderName(order)}
          </h2>
          <p className="text-xs text-muted">{formatTime(order.created_at, business)}</p>
        </div>
        {statusPill}
      </div>

      {order.status !== 'cancelled' && (
        <div
          className={`flex items-center justify-between rounded-xl px-3 py-2 ${
            !running
              ? 'bg-sand text-muted'
              : elapsed >= SLOW_MS
                ? 'border border-amber-300 bg-amber-50 text-amber-900'
                : 'bg-brand-soft text-brand'
          }`}
        >
          <span className="flex items-center gap-2 text-xs">
            <Icon name={running ? 'timer' : 'check'} className="size-5" />
            {running ? 'Tiempo abierto' : 'Listo en'}
          </span>
          <span className="font-display text-xl font-semibold text-ink tabular-nums">
            {formatDuration(elapsed)}
          </span>
        </div>
      )}

      <p className="flex-1 text-pretty">
        {order.items.map((item) => `${item.quantity} ${item.name}`).join(', ')}
      </p>

      <div className="flex items-center justify-between gap-3 border-t border-line pt-3">
        {order.status === 'cancelled' ? (
          <Pill className="bg-sand text-muted">No se cobró</Pill>
        ) : order.payment_method ? (
          <Pill className="bg-sand text-ink">Pagado: {PAYMENT_NAMES[order.payment_method]}</Pill>
        ) : (
          <Pill className="bg-amber-50 text-amber-900">Por cobrar</Pill>
        )}
        <p
          className={`font-display text-2xl font-bold tabular-nums ${
            order.status === 'cancelled' ? 'text-muted line-through' : ''
          }`}
        >
          {formatMoney(order.total_cents, business.currency)}
        </p>
      </div>

      {onCharge && isOpen && !order.paid_at && (
        <div className="flex gap-2">
          <Link to={order.id} className={`${SECONDARY_LINK} shrink-0 px-2.5`} aria-label="Editar pedido">
            <Icon name="edit" className="size-5" />
          </Link>
          {!readyAt && readyButton('shrink-0 px-2.5', 'Listo')}
          {/* Junto a "Listo" no cabe el texto largo en un renglón. */}
          <button
            type="button"
            className={`${PRIMARY_LINK} min-w-0 flex-1 px-3 whitespace-nowrap`}
            onClick={onCharge}
          >
            {readyAt ? 'Cobrar y cerrar' : 'Cobrar'}
          </button>
        </div>
      )}
      {onCharge && isOpen && order.paid_at && !readyAt && readyButton('w-full', 'Marcar listo')}
      <ErrorNote error={ready.error} />
    </li>
  )
}

export function Pill({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span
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
  const options = [5000, 10000, 20000, 50000, 100000].map(
    (step) => Math.ceil(total / step) * step,
  )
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
  const [method, setMethod] = useState<PaymentMethod>('cash')
  const [received, setReceived] = useState('')
  const money = (cents: number) => formatMoney(cents, business.currency)

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  const receivedCents = received.trim() === '' ? null : parsePrice(received)
  const change = receivedCents === null ? null : receivedCents - order.total_cents
  const shortCash = method === 'cash' && change !== null && change < 0

  const pay = useMutation({
    mutationFn: () => {
      if (method === 'cash' && received.trim() !== '' && receivedCents === null) {
        throw new Error('Escribe con cuánto paga usando números, por ejemplo 200')
      }
      return api('POST', `/businesses/${business.id}/orders/${order.id}/pay`, {
        method,
        cash_received_cents: method === 'cash' ? receivedCents : null,
        close: closeAfter,
      })
    },
    onSuccess: () => {
      refresh()
      // Confirmación que no estorba: se va sola y deja ver el cambio que hay que dar.
      toast.success(`Pedido #${order.number} cobrado`, {
        description:
          method === 'cash' && change !== null && change > 0
            ? `Cambio: ${money(change)}`
            : `${money(order.total_cents)} · ${PAYMENT_NAMES[method]}`,
      })
      paid.current = true
      dialog.current?.close()
    },
  })

  return (
    <dialog
      ref={dialog}
      onClose={() => afterDialogExit(() => onDone(paid.current))}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-card bg-white p-0 shadow-xl"
    >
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

        <p className="rounded-xl bg-sand py-5 text-center font-display text-4xl font-bold tabular-nums">
          {money(order.total_cents)}
        </p>

        <fieldset>
          <legend className="text-sm font-medium">Forma de pago</legend>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {METHODS.map((m) => (
              <label
                key={m.id}
                className={`flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border text-xs font-medium has-focus-visible:outline-2 has-focus-visible:outline-leaf ${
                  method === m.id ? 'border-leaf bg-brand-soft text-brand' : 'border-line hover:bg-sand'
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
            <MoneyInput label="¿Con cuánto paga?" value={received} onChange={setReceived} autoFocus />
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
                <span className="font-display text-2xl tabular-nums">{money(Math.abs(change))}</span>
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
    </dialog>
  )
}
