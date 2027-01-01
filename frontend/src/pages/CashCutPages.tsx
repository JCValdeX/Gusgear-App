import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  api,
  type Business,
  type CashCut,
  type CashCutDetail,
  type CashCuts,
  type OpenCashSummary,
} from '../api.ts'
import {
  ConfirmDialog,
  ErrorNote,
  Icon,
  FilterTabs,
  Loading,
  MonthToggle,
  formatMoney,
} from '../ui.tsx'
import { businessKey, useBusiness } from './BusinessPage.tsx'
import { CutInsights } from './CutInsights.tsx'
import { PRIMARY_LINK, SECONDARY_LINK } from './MenuPage.tsx'
import { parsePrice } from './ProductPage.tsx'
import { formatTime, MoneyInput, OrderCard, Pill, useRefreshRegister } from './RegisterPage.tsx'

/** "Lunes 21 dic 2026" */
export function formatDay(iso: string, business: Business) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('es-MX', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: business.timezone,
    })
      .formatToParts(new Date(iso))
      .map((part) => [part.type, part.value.replace('.', '')]),
  )
  const weekday = parts.weekday ?? ''
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${parts.day} ${parts.month} ${parts.year}`
}

function Header({
  back,
  title,
  subtitle,
  action,
}: {
  back: ReactNode
  title: string
  subtitle?: string
  action?: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          {back}
          <h1 className="font-display text-[28px] leading-tight font-bold lg:text-4xl">{title}</h1>
        </div>
        {subtitle && <p className="mt-2 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </header>
  )
}

function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} relative="path" className={SECONDARY_LINK}>
      <Icon name="back" className="size-5" />
      {children}
    </Link>
  )
}

/** Cerrar caja: resumen del turno, conteo del efectivo y diferencia. */
export function CloseRegisterPage() {
  const business = useBusiness()
  const navigate = useNavigate()
  const refresh = useRefreshRegister(business.id)
  const money = (cents: number) => formatMoney(cents, business.currency)
  const [counted, setCounted] = useState('')
  const [notes, setNotes] = useState('')

  const summary = useQuery({
    queryKey: [...businessKey(business.id), 'register-summary'],
    queryFn: () => api<OpenCashSummary>('GET', `/businesses/${business.id}/register/summary`),
    retry: false,
  })

  const close = useMutation({
    mutationFn: () => {
      const cents = parsePrice(counted)
      if (cents === null) throw new Error('Escribe cuánto efectivo contaste, por ejemplo 2520')
      return api<CashCut>('POST', `/businesses/${business.id}/register/close`, {
        counted_cash_cents: cents,
        notes,
      })
    },
    onSuccess: () => {
      refresh()
      void navigate(business.role !== 'cashier' ? '../cortes' : '..', { relative: 'path' })
    },
  })

  if (summary.error) {
    return (
      <section className="mx-auto max-w-md space-y-4 rounded-card border border-line bg-white p-8 text-center shadow-sm">
        <h1 className="font-display text-2xl font-semibold">No hay caja abierta</h1>
        <p className="text-muted">{summary.error.message}</p>
        <Link to=".." relative="path" className={PRIMARY_LINK}>
          Ir a Caja
        </Link>
      </section>
    )
  }
  if (!summary.data) return <Loading shape="form" />
  const data = summary.data
  const countedCents = counted.trim() === '' ? null : parsePrice(counted)
  const difference = countedCents === null ? null : countedCents - data.expected_cash_cents

  const rows: [string, number][] = [
    ['Fondo inicial', data.opening_cash_cents],
    ['Ventas en efectivo', data.cash_sales_cents],
    ['Ventas con tarjeta', data.card_sales_cents],
    ['Ventas por transferencia', data.transfer_sales_cents],
  ]

  return (
    <>
      <Header
        back={<BackLink to="..">Pedidos</BackLink>}
        title="Cerrar caja"
        subtitle={`${formatDay(data.opened_at, business)} · Abierta desde las ${formatTime(data.opened_at, business)}${data.opened_by ? ` · Abrió: ${data.opened_by}` : ''}`}
        action={
          business.role !== 'cashier' && (
            <Link to="../cortes" relative="path" className={SECONDARY_LINK}>
              <Icon name="history" className="size-5" />
              Ver historial
            </Link>
          )
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section className="space-y-4 rounded-card border border-line bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl font-semibold">Resumen del turno</h2>
            <Pill className="bg-sand text-muted">
              {data.orders_count} {data.orders_count === 1 ? 'pedido' : 'pedidos'}
            </Pill>
          </div>
          <dl className="space-y-3">
            {rows.map(([label, cents]) => (
              <div key={label} className="flex justify-between gap-3">
                <dt className="text-muted">{label}</dt>
                <dd className="font-semibold tabular-nums">{money(cents)}</dd>
              </div>
            ))}
            <div className="flex items-baseline justify-between gap-3 border-t border-line pt-4">
              <dt className="font-semibold">Total vendido hoy</dt>
              <dd className="font-display text-2xl font-bold tabular-nums">
                {money(data.total_sales_cents)}
              </dd>
            </div>
            {data.card_fees_cents > 0 && (
              <>
                <div className="flex justify-between gap-3 text-sm">
                  <dt className="text-muted">Comisión de la terminal</dt>
                  <dd className="tabular-nums text-muted">−{money(data.card_fees_cents)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="font-medium">Te queda</dt>
                  <dd className="font-semibold tabular-nums">
                    {money(data.total_sales_cents - data.card_fees_cents)}
                  </dd>
                </div>
              </>
            )}
          </dl>
          <div className="flex items-center justify-between gap-3 rounded-xl bg-sand p-4">
            <div>
              <p className="font-medium">Efectivo esperado en caja</p>
              <p className="text-xs text-muted">Fondo inicial + ventas en efectivo</p>
            </div>
            <p className="font-display text-2xl font-bold tabular-nums">
              {money(data.expected_cash_cents)}
            </p>
          </div>
        </section>

        <form
          className="space-y-4 rounded-card border border-line bg-white p-6 shadow-sm"
          onSubmit={(event) => {
            event.preventDefault()
            close.mutate()
          }}
        >
          <h2 className="font-display text-xl font-semibold">Conteo de efectivo</h2>
          {data.unpaid_orders > 0 && (
            <p
              role="alert"
              className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
            >
              {data.unpaid_orders === 1
                ? 'Tienes 1 pedido sin cobrar.'
                : `Tienes ${data.unpaid_orders} pedidos sin cobrar.`}{' '}
              Cóbralos o cancélalos antes de cerrar la caja.{' '}
              <Link to=".." relative="path" className="font-semibold underline">
                Ir a pedidos
              </Link>
            </p>
          )}
          <MoneyInput
            label="¿Cuánto efectivo hay en caja?"
            value={counted}
            onChange={setCounted}
            autoFocus
          />
          {difference !== null && <DifferenceBox cents={difference} money={money} />}
          <label className="block">
            <span className="text-sm font-medium">Notas del corte (opcional)</span>
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              maxLength={300}
              placeholder="Ej. Todo en orden, se dejan $500.00 de fondo para mañana."
              className="mt-1.5 block w-full rounded-xl border border-line px-4 py-3 focus:outline-2 focus:outline-offset-1 focus:outline-leaf"
            />
          </label>
          <ErrorNote error={close.error} />
          <div className="space-y-2">
            <button
              type="submit"
              className={`${PRIMARY_LINK} w-full disabled:opacity-60`}
              disabled={close.isPending || data.unpaid_orders > 0 || counted.trim() === ''}
            >
              <Icon name="lock" className="size-5" />
              {close.isPending ? 'Cerrando…' : 'Confirmar y cerrar caja'}
            </button>
            <Link to=".." relative="path" className={`${SECONDARY_LINK} w-full`}>
              Cancelar
            </Link>
          </div>
        </form>
      </div>
    </>
  )
}

function DifferenceBox({ cents, money }: { cents: number; money: (cents: number) => string }) {
  const [style, text] =
    cents === 0
      ? ['border-leaf/50 bg-brand-soft text-brand', 'Cuadró exacto']
      : cents < 0
        ? ['border-red-200 bg-red-50 text-red-800', 'Faltan']
        : ['border-amber-300 bg-amber-50 text-amber-900', 'Sobran']
  return (
    <p
      aria-live="polite"
      className={`flex items-center justify-between rounded-xl border px-4 py-4 font-semibold ${style}`}
    >
      <span className="flex items-center gap-2">
        <Icon name="check" className="size-5" />
        {text}
      </span>
      <span className="font-display text-xl tabular-nums">{money(Math.abs(cents))}</span>
    </p>
  )
}

function DifferencePill({ cents, money }: { cents: number; money: (cents: number) => string }) {
  if (cents === 0) return <Pill className="bg-brand-soft text-brand">Cuadró</Pill>
  return cents < 0 ? (
    <Pill className="bg-red-50 text-red-800">Faltaron {money(-cents)}</Pill>
  ) : (
    <Pill className="bg-amber-50 text-amber-900">Sobraron {money(cents)}</Pill>
  )
}

/** Primer día del mes actual o del pasado, como 2026-12-01. */
function monthStart(monthsAgo: number) {
  const now = new Date()
  const day = new Date(now.getFullYear(), now.getMonth() - monthsAgo, 1)
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-01`
}

/** Historial de cortes: solo para el dueño. */
export function CashCutsPage() {
  const business = useBusiness()
  const money = (cents: number) => formatMoney(cents, business.currency)
  const [monthsAgo, setMonthsAgo] = useState(0)
  const month = monthStart(monthsAgo)

  const cuts = useQuery({
    queryKey: [...businessKey(business.id), 'cash-cuts', month],
    queryFn: () => api<CashCuts>('GET', `/businesses/${business.id}/cash-cuts?month=${month}`),
  })

  return (
    <>
      <Header
        back={<BackLink to="..">Caja</BackLink>}
        title="Historial de cortes"
        action={<MonthToggle monthsAgo={monthsAgo} onChange={setMonthsAgo} />}
      />

      {cuts.error ? (
        <ErrorNote error={cuts.error} />
      ) : !cuts.data ? (
        <Loading shape="list" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat label="Cortes realizados" value={String(cuts.data.cuts.length)} />
            <Stat label="Total vendido" value={money(cuts.data.total_sales_cents)} />
            <Stat
              label="Diferencia acumulada"
              value={`${cuts.data.difference_cents < 0 ? '-' : ''}${money(Math.abs(cuts.data.difference_cents))}`}
              className={cuts.data.difference_cents < 0 ? 'text-red-800' : ''}
            />
          </div>

          {cuts.data.cuts.length === 0 ? (
            <section className="rounded-card border border-dashed border-line bg-white p-8 text-center text-muted">
              No hay cortes en este mes.
            </section>
          ) : (
            <ul className="space-y-4">
              {cuts.data.cuts.map((cut) => (
                <li key={cut.id}>
                  <Link
                    to={cut.id}
                    className="block space-y-3 rounded-card border border-line bg-white p-5 shadow-sm hover:border-leaf focus-visible:outline-2 focus-visible:outline-leaf sm:p-6"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="font-display text-xl font-semibold">
                          {formatDay(cut.opened_at, business)}
                        </h2>
                        <p className="text-sm text-muted">
                          {formatTime(cut.opened_at, business)} –{' '}
                          {formatTime(cut.closed_at, business)}
                          {cut.closed_by && ` · Cerró: ${cut.closed_by}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <DifferencePill cents={cut.difference_cents} money={money} />
                        <p className="font-display text-2xl font-bold tabular-nums">
                          {money(cut.total_sales_cents)}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-3 text-sm text-muted">
                      <p>
                        Efectivo: {money(cut.cash_sales_cents)} · Tarjeta:{' '}
                        {money(cut.card_sales_cents)} · Transferencia:{' '}
                        {money(cut.transfer_sales_cents)}
                        {cut.card_fees_cents > 0 &&
                          ` · Comisión terminal: −\u2060${money(cut.card_fees_cents)}`}
                      </p>
                      <p>
                        {cut.orders_count} {cut.orders_count === 1 ? 'pedido' : 'pedidos'}
                      </p>
                    </div>
                    {cut.notes && (
                      <p className="rounded-xl bg-sand px-4 py-2 text-sm">“{cut.notes}”</p>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  )
}

function Stat({
  label,
  value,
  className = '',
}: {
  label: string
  value: string
  className?: string
}) {
  return (
    <div className="rounded-card border border-line bg-white p-5 shadow-sm">
      <p className="text-sm text-muted">{label}</p>
      <p className={`mt-1 font-display text-2xl font-bold tabular-nums ${className}`}>{value}</p>
    </div>
  )
}

type Filter = 'all' | 'paid' | 'cancelled'

/** Un corte del historial con todos sus pedidos, como se veía la caja ese día. */
export function CashCutDetailPage() {
  const { cutId = '' } = useParams()
  const business = useBusiness()
  const money = (cents: number) => formatMoney(cents, business.currency)
  const [filter, setFilter] = useState<Filter>('all')
  const [confirming, setConfirming] = useState(false)
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const detail = useQuery({
    queryKey: [...businessKey(business.id), 'cash-cuts', cutId],
    queryFn: () => api<CashCutDetail>('GET', `/businesses/${business.id}/cash-cuts/${cutId}`),
  })
  const remove = useMutation({
    mutationFn: () => api('DELETE', `/businesses/${business.id}/cash-cuts/${cutId}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [...businessKey(business.id), 'cash-cuts'] })
      void navigate('..', { relative: 'path' })
    },
  })

  if (detail.error) return <ErrorNote error={detail.error} />
  if (!detail.data) return <Loading shape="cards" />
  const { cut, orders } = detail.data
  const cancelled = orders.filter((o) => o.status === 'cancelled')
  const shown =
    filter === 'all'
      ? orders
      : filter === 'cancelled'
        ? cancelled
        : orders.filter((o) => o.status !== 'cancelled')
  const tabs: { id: Filter; label: string; count: number }[] = [
    { id: 'all', label: 'Todos', count: orders.length },
    { id: 'paid', label: 'Cobrados', count: orders.length - cancelled.length },
    { id: 'cancelled', label: 'Cancelados', count: cancelled.length },
  ]

  return (
    <>
      <Header
        back={<BackLink to="..">Historial</BackLink>}
        title={formatDay(cut.opened_at, business)}
        subtitle={[
          `${formatTime(cut.opened_at, business)} – ${formatTime(cut.closed_at, business)}`,
          cut.opened_by && `Abrió: ${cut.opened_by}`,
          cut.closed_by && `Cerró: ${cut.closed_by}`,
        ]
          .filter(Boolean)
          .join(' · ')}
        action={
          // Solo el dueño, y solo un corte sin ventas (uno abierto por error).
          business.role === 'owner' &&
          cut.orders_count === 0 && (
            <button
              type="button"
              className={`${SECONDARY_LINK} hover:text-red-800`}
              onClick={() => setConfirming(true)}
            >
              <Icon name="trash" className="size-5" />
              Borrar corte
            </button>
          )
        }
      />
      {confirming && (
        <ConfirmDialog
          title="¿Borrar este corte?"
          message="No tuvo ventas. Se quita del historial junto con sus pedidos cancelados."
          confirmLabel="Sí, borrar"
          busy={remove.isPending}
          onConfirm={() => remove.mutate(undefined, { onSettled: () => setConfirming(false) })}
          onCancel={() => setConfirming(false)}
        />
      )}
      <ErrorNote error={remove.error} />

      <section className="flex flex-wrap items-center gap-4 rounded-card border border-line bg-white p-4 shadow-sm sm:p-5">
        <div className="rounded-xl bg-sand px-4 py-2">
          <p className="text-xs text-muted">Total vendido</p>
          <p className="font-display text-2xl font-bold tabular-nums">
            {money(cut.total_sales_cents)}
          </p>
        </div>
        <p className="order-last min-w-0 basis-full text-sm text-muted sm:order-none sm:basis-0 sm:flex-1">
          Efectivo: {money(cut.cash_sales_cents)} · Tarjeta: {money(cut.card_sales_cents)} ·
          Transferencia: {money(cut.transfer_sales_cents)}
          {cut.card_fees_cents > 0 && ` · Comisión terminal: −\u2060${money(cut.card_fees_cents)}`}
          <br />
          Esperado en caja: {money(cut.expected_cash_cents)} · Contado:{' '}
          {money(cut.counted_cash_cents)}
        </p>
        <DifferencePill cents={cut.difference_cents} money={money} />
      </section>
      {cut.notes && <p className="rounded-xl bg-sand px-4 py-3 text-sm">“{cut.notes}”</p>}

      <CutInsights cut={cut} orders={orders} business={business} />

      <h2 className="pt-2 font-display text-xl font-semibold">Pedidos del turno</h2>

      <FilterTabs label="Filtrar pedidos" tabs={tabs} value={filter} onChange={setFilter} />

      {shown.length === 0 ? (
        <section className="rounded-card border border-dashed border-line bg-white p-8 text-center text-muted">
          {orders.length === 0 ? 'En este turno no hubo pedidos.' : 'No hay pedidos aquí.'}
        </section>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((order) => (
            <OrderCard key={order.id} order={order} />
          ))}
        </ul>
      )}
    </>
  )
}
