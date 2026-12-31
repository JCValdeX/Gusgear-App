import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Link, Navigate } from 'react-router'
import {
  api,
  PAYMENT_NAMES,
  type Business,
  type CashCut,
  type Me,
  type PaymentMethod,
} from '../api.ts'
import { ErrorNote, Loading, MonthToggle, Skeleton, formatMoney } from '../ui.tsx'
import { businessKey, useBusiness } from './BusinessPage.tsx'
import { formatDay } from './CashCutPages.tsx'
import { PRIMARY_LINK, SECONDARY_LINK } from './MenuPage.tsx'
import { formatTime, Pill, useRegister } from './RegisterPage.tsx'

type Dashboard = {
  today: string
  today_sales_cents: number
  last_week_sales_cents: number
  today_orders: number
  today_prep_seconds: number | null
  yesterday_prep_seconds: number | null
  month_sales_cents: number
  month_days: number
  products_count: number
  unavailable_products: number
  top_products: { name: string; quantity: number }[]
  payments: { method: PaymentMethod; sales_cents: number }[]
  month_card_fees_cents: number
  hours: { hour: number; sales_cents: number }[]
  recent_cuts: CashCut[]
}
type DailySales = { days: { day: string; sales_cents: number; orders: number }[] }

// Colores de "Cómo te pagan": revisados para que se distingan con daltonismo,
// siempre acompañados de su nombre y cantidad.
export const PAYMENT_COLORS: Record<PaymentMethod, string> = {
  cash: '#2f7d3a',
  card: '#f47230',
  transfer: '#6a4ce2',
}

/** "2026-12-22" (día sin hora) → fecha a mediodía, para que la zona horaria no la mueva. */
function dayDate(day: string) {
  return new Date(`${day}T12:00:00`)
}

export function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function formatSeconds(seconds: number) {
  const s = Math.round(seconds)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`
}

export function hourLabel(hour: number) {
  const h24 = hour % 24
  return `${h24 % 12 || 12} ${h24 < 12 ? 'a. m.' : 'p. m.'}`
}

/** Resumen del dueño. El cajero va directo a la caja. */
export function DashboardPage({ me }: { me: Me }) {
  const business = useBusiness()
  const dashboard = useQuery({
    queryKey: [...businessKey(business.id), 'dashboard'],
    queryFn: () => api<Dashboard>('GET', `/businesses/${business.id}/dashboard`),
    enabled: business.role !== 'cashier',
    refetchInterval: 60_000,
  })

  if (business.role === 'cashier') return <Navigate to="caja" replace />
  if (dashboard.error) return <ErrorNote error={dashboard.error} />
  if (!dashboard.data) return <Loading shape="dashboard" />
  const data = dashboard.data
  const money = (cents: number) => formatMoney(cents, business.currency)
  const today = dayDate(data.today)
  const weekday = today.toLocaleDateString('es-MX', { weekday: 'long' })

  const vsLastWeek =
    data.last_week_sales_cents > 0
      ? `${data.today_sales_cents >= data.last_week_sales_cents ? '+' : ''}${Math.round(
          ((data.today_sales_cents - data.last_week_sales_cents) / data.last_week_sales_cents) *
            100,
        )}% que el ${weekday} pasado`
      : `Sin ventas el ${weekday} pasado a esta hora`
  const prepChange =
    data.today_prep_seconds !== null && data.yesterday_prep_seconds !== null
      ? Math.round(data.today_prep_seconds - data.yesterday_prep_seconds)
      : null

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] leading-tight font-bold lg:text-4xl">
            Hola, {me.name.split(' ')[0]}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {capitalize(
              today.toLocaleDateString('es-MX', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              }),
            ).replace(',', '')}
          </p>
        </div>
        <RegisterStatus business={business} />
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label="Vendido hoy" value={money(data.today_sales_cents)} note={vsLastWeek} />
        <Stat
          label="Vendido este mes"
          value={money(data.month_sales_cents)}
          note={`${data.month_days} ${data.month_days === 1 ? 'día' : 'días'} con ventas`}
        />
        <Stat label="Pedidos hoy" value={String(data.today_orders)} note="Cobrados" />
        <Stat
          label="Ticket promedio"
          value={
            data.today_orders ? money(Math.round(data.today_sales_cents / data.today_orders)) : '—'
          }
          note="Por pedido, hoy"
        />
        <Stat
          label="Tiempo promedio por ticket"
          value={data.today_prep_seconds === null ? '—' : formatSeconds(data.today_prep_seconds)}
          note={
            prepChange === null
              ? 'Del pedido a "Listo"'
              : prepChange === 0
                ? 'Igual que ayer'
                : `${prepChange > 0 ? '+' : '-'}${formatSeconds(Math.abs(prepChange)).replace(' min', '')} min que ayer`
          }
        />
        <Stat
          label="Productos en el menú"
          value={String(data.products_count)}
          note={
            data.unavailable_products
              ? `${data.unavailable_products} no ${data.unavailable_products === 1 ? 'disponible' : 'disponibles'}`
              : 'Todos disponibles'
          }
        />
      </div>

      <DailyChart business={business} today={data.today} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Lo más vendido" subtitle="Este mes">
          {data.top_products.length === 0 ? (
            <Empty />
          ) : (
            <ul className="space-y-4">
              {data.top_products.map((product) => (
                <li key={product.name} className="space-y-1.5">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="font-medium">{product.name}</span>
                    <span className="text-muted tabular-nums">{product.quantity} vendidos</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-sand">
                    <div
                      className="animate-grow-x h-full rounded-full bg-brand"
                      style={{
                        width: `${(product.quantity / data.top_products[0]!.quantity) * 100}%`,
                      }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Cómo te pagan"
          subtitle={`Total del mes: ${money(data.payments.reduce((sum, p) => sum + p.sales_cents, 0))}`}
        >
          <Payments payments={data.payments} fees={data.month_card_fees_cents} money={money} />
        </Panel>

        <Panel title="Horas con más ventas" subtitle={hoursSubtitle(data.hours)}>
          <HoursChart hours={data.hours} money={money} />
        </Panel>

        <Panel
          title="Últimos cortes de caja"
          action={
            <Link to="caja/cortes" className={`${SECONDARY_LINK} min-h-11`}>
              Ver todos
            </Link>
          }
        >
          {data.recent_cuts.length === 0 ? (
            <p className="rounded-xl bg-sand p-6 text-center text-sm text-muted">
              Aquí aparecerán tus cortes cuando cierres la caja.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {data.recent_cuts.map((cut) => (
                <li key={cut.id}>
                  <Link
                    to={`caja/cortes/${cut.id}`}
                    className="flex items-center justify-between gap-3 rounded-lg py-3 hover:bg-sand/60"
                  >
                    <span>
                      <span className="block font-medium">
                        {formatDay(cut.opened_at, business)}
                      </span>
                      <span className="block text-sm text-muted">
                        Total vendido: {money(cut.total_sales_cents)}
                      </span>
                    </span>
                    {cut.difference_cents === 0 ? (
                      <Pill className="bg-brand-soft text-brand">Cuadró</Pill>
                    ) : cut.difference_cents < 0 ? (
                      <Pill className="bg-red-50 text-red-800">
                        Faltaron {money(-cut.difference_cents)}
                      </Pill>
                    ) : (
                      <Pill className="bg-amber-50 text-amber-900">
                        Sobraron {money(cut.difference_cents)}
                      </Pill>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  )
}

function RegisterStatus({ business }: { business: Business }) {
  const register = useRegister(business.id)
  const session = register.data?.session
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-white p-3 pl-4 shadow-sm">
      <span className="flex items-center gap-2 text-sm">
        <span className={`size-2.5 rounded-full ${session ? 'bg-leaf' : 'bg-muted'}`} />
        {session
          ? `Caja abierta desde las ${formatTime(session.opened_at, business)}`
          : 'Caja cerrada'}
      </span>
      <Link to="caja" className={`${PRIMARY_LINK} min-h-11 px-5`}>
        {session ? 'Ir a la caja' : 'Abrir caja'}
      </Link>
    </div>
  )
}

export function Stat({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="reveal rounded-card border border-line bg-white p-5 shadow-sm">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 font-display text-3xl font-bold tabular-nums">{value}</p>
      <p className="mt-1 text-sm text-muted">{note}</p>
    </div>
  )
}

export function Panel({
  title,
  subtitle,
  action,
  children,
}: {
  title: string
  subtitle?: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="reveal space-y-5 rounded-card border border-line bg-white p-5 shadow-sm sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

function Empty() {
  return (
    <p className="rounded-xl bg-sand p-6 text-center text-sm text-muted">
      Todavía no hay ventas este mes. Abre la caja y cobra tu primer pedido.
    </p>
  )
}

type Bar = { key: string; value: number; highlight?: boolean; tooltip: string }

/**
 * Columnas de una sola serie: barras de máximo 24 px, punta redondeada, 2 px entre ellas.
 * Al pasar el mouse, tocar o enfocar una barra se ve su detalle.
 */
export function BarChart({
  bars,
  labels,
  height,
  caption,
}: {
  bars: Bar[]
  labels: ReactNode
  height: string
  caption: string
}) {
  const [active, setActive] = useState<number | null>(null)
  const max = Math.max(...bars.map((b) => b.value), 1)
  return (
    <figure className="space-y-2">
      <div className={`relative flex items-end gap-0.5 border-b border-line ${height}`}>
        {bars.map((bar, index) => (
          <button
            key={bar.key}
            type="button"
            aria-label={bar.tooltip}
            onMouseEnter={() => setActive(index)}
            onMouseLeave={() => setActive(null)}
            onFocus={() => setActive(index)}
            onBlur={() => setActive(null)}
            onClick={() => setActive(index)}
            className="group relative flex h-full min-w-0 flex-1 items-end justify-center focus-visible:outline-none"
          >
            <span
              style={{
                height: bar.value ? `${Math.max((bar.value / max) * 100, 2)}%` : '0',
                animationDelay: `${Math.min(index * 15, 450)}ms`,
              }}
              className={`animate-grow-y block w-full max-w-6 rounded-t-[4px] ${
                bar.highlight ? 'bg-leaf' : 'bg-brand'
              } ${active === index ? 'opacity-80' : ''} group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-leaf`}
            />
          </button>
        ))}
        {active !== null && (
          <div
            role="status"
            className="animate-tip pointer-events-none absolute bottom-full z-10 mb-2 -translate-x-1/2 rounded-lg bg-ink px-3 py-1.5 text-sm whitespace-nowrap text-white shadow-lg"
            style={{ left: `${((active + 0.5) / bars.length) * 100}%` }}
          >
            {bars[active]!.tooltip}
          </div>
        )}
      </div>
      <div className="flex justify-between text-xs text-muted">{labels}</div>
      {/* Para lectores de pantalla. Una tabla no respeta la altura de sr-only: va en un div. */}
      <div className="sr-only">
        <table>
          <caption>{caption}</caption>
          <tbody>
            {bars.map((bar) => (
              <tr key={bar.key}>
                <td>{bar.tooltip}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  )
}

/** Primer día del mes actual o del pasado, como 2026-12-01. */
function monthStart(today: string, monthsAgo: number) {
  const [year, month] = today.split('-').map(Number) as [number, number]
  const day = new Date(year, month - 1 - monthsAgo, 1)
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-01`
}

function DailyChart({ business, today }: { business: Business; today: string }) {
  const [monthsAgo, setMonthsAgo] = useState(0)
  const month = monthStart(today, monthsAgo)
  const money = (cents: number) => formatMoney(cents, business.currency)
  const daily = useQuery({
    queryKey: [...businessKey(business.id), 'dashboard', 'daily', month],
    queryFn: () =>
      api<DailySales>('GET', `/businesses/${business.id}/dashboard/daily?month=${month}`),
  })

  const short = (day: string) =>
    dayDate(day).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }).replace('.', '')
  const days = daily.data?.days ?? []
  const todayRow = days.find((d) => d.day === today)
  const total = days.reduce((sum, d) => sum + d.sales_cents, 0)
  // Etiquetas cada semana: 1, 8, 15, 22 y el último día.
  const ticks = days.filter((_, i) => i % 7 === 0 && i < days.length - 3)
  const last = days.at(-1)

  return (
    <Panel
      title={monthsAgo === 0 ? 'Ventas de este mes' : 'Ventas del mes pasado'}
      subtitle={
        monthsAgo === 0 && todayRow
          ? `Hoy, ${short(today)}: ${money(todayRow.sales_cents)} · Pasa el mouse o toca una barra para ver el detalle`
          : `Total: ${money(total)} · Pasa el mouse o toca una barra para ver el detalle`
      }
      action={<MonthToggle monthsAgo={monthsAgo} onChange={setMonthsAgo} />}
    >
      {daily.error ? (
        <ErrorNote error={daily.error} />
      ) : !daily.data ? (
        <Skeleton className="h-48 w-full" />
      ) : total === 0 ? (
        <Empty />
      ) : (
        <BarChart
          height="h-48"
          caption="Ventas por día"
          bars={days.map((d) => ({
            key: d.day,
            value: d.sales_cents,
            highlight: d.day === today,
            tooltip: `${short(d.day)}: ${money(d.sales_cents)} · ${d.orders} ${d.orders === 1 ? 'pedido' : 'pedidos'}`,
          }))}
          labels={
            <>
              {ticks.map((d) => (
                <span key={d.day}>{short(d.day)}</span>
              ))}
              {last && (
                <span>
                  {short(last.day)}
                  {last.day === today && ' (Hoy)'}
                </span>
              )}
            </>
          }
        />
      )}
    </Panel>
  )
}

function hoursSubtitle(hours: Dashboard['hours']) {
  if (hours.length === 0) return 'Este mes'
  const first = hours[0]!.hour
  const lastHour = hours.at(-1)!.hour
  const peak = hours.reduce((best, h) => (h.sales_cents > best.sales_cents ? h : best))
  return `De ${hourLabel(first)} a ${hourLabel(lastHour + 1)} · Hora pico: ${hourLabel(peak.hour)} – ${hourLabel(peak.hour + 1)}`
}

function HoursChart({ hours, money }: { hours: Dashboard['hours']; money: (c: number) => string }) {
  if (hours.length === 0) return <Empty />
  const first = hours[0]!.hour
  const lastHour = hours.at(-1)!.hour
  const byHour = new Map(hours.map((h) => [h.hour, h.sales_cents]))
  const peak = Math.max(...hours.map((h) => h.sales_cents))
  const range = Array.from({ length: lastHour - first + 1 }, (_, i) => first + i)
  const middle = range[Math.floor(range.length / 2)]!
  return (
    <BarChart
      height="h-36"
      caption="Ventas por hora del día, este mes"
      bars={range.map((hour) => {
        const cents = byHour.get(hour) ?? 0
        return {
          key: String(hour),
          value: cents,
          highlight: cents === peak,
          tooltip: `${hourLabel(hour)} – ${hourLabel(hour + 1)}: ${money(cents)}`,
        }
      })}
      labels={
        <>
          <span>{hourLabel(first)}</span>
          {range.length > 4 && <span>{hourLabel(middle)}</span>}
          <span>{hourLabel(lastHour)}</span>
        </>
      }
    />
  )
}

function Payments({
  payments,
  fees,
  money,
}: {
  payments: Dashboard['payments']
  /** Lo que se quedó la terminal por las ventas con tarjeta del mes. */
  fees: number
  money: (cents: number) => string
}) {
  const total = payments.reduce((sum, p) => sum + p.sales_cents, 0)
  if (total === 0) return <Empty />
  const percent = (cents: number) => Math.round((cents / total) * 100)
  return (
    <div className="space-y-4">
      {/* Barra apilada: 2 px de separación entre formas de pago. */}
      <div className="animate-grow-x flex h-3 gap-0.5" aria-hidden="true">
        {payments.map((p) => (
          <div
            key={p.method}
            className="h-full rounded-full"
            style={{
              width: `${(p.sales_cents / total) * 100}%`,
              background: PAYMENT_COLORS[p.method],
            }}
          />
        ))}
      </div>
      <ul className="space-y-2">
        {payments.map((p) => (
          <li key={p.method} className="flex items-center gap-3 rounded-xl bg-sand px-4 py-3">
            <span
              className="size-2.5 shrink-0 rounded-full"
              style={{ background: PAYMENT_COLORS[p.method] }}
            />
            <span className="flex-1 font-medium">{capitalize(PAYMENT_NAMES[p.method])}</span>
            <span className="font-semibold tabular-nums">{money(p.sales_cents)}</span>
            <span className="w-10 text-right text-sm text-muted tabular-nums">
              {percent(p.sales_cents)}%
            </span>
          </li>
        ))}
      </ul>
      {fees > 0 && (
        <p className="flex justify-between gap-3 px-4 text-sm text-muted">
          <span>Comisión de la terminal (tarjeta)</span>
          <span className="tabular-nums">−{money(fees)}</span>
        </p>
      )}
    </div>
  )
}
