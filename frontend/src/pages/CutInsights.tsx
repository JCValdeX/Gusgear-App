import { useState, type ReactNode } from 'react'
import {
  PAYMENT_NAMES,
  type Business,
  type CashCut,
  type Order,
  type PaymentMethod,
} from '../api.ts'
import { formatMoney } from '../ui.tsx'
import {
  BarChart,
  capitalize,
  formatSeconds,
  hourLabel,
  Panel,
  PAYMENT_COLORS,
  Stat,
} from './DashboardPage.tsx'
import { useMenu } from './MenuPage.tsx'

/*
 * El mini resumen de un corte: tarjetas con lo importante del turno, la dona de formas de
 * pago, las ventas por hora y un bento con el detalle. Todo sale de los pedidos del corte.
 */

const HERE = '#1e4a28'
const TO_GO = '#f47230'
// Un color por categoría en "Lo más vendido", según su lugar en el menú.
const CATEGORY_FILLS = ['#fed7aa', '#bae6fd', '#fecdd3', '#ddd6fe', '#99f6e4', '#e7e5e4']
const NO_CATEGORY = '#f5f5f4'

/** Hora del día (0–23) en la zona del negocio. */
function localHour(iso: string, timezone: string) {
  return Number(
    new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone: timezone,
    }).format(new Date(iso)),
  )
}

/** Curva suave que pasa por todos los puntos (catmull-rom como béziers). */
function smooth(points: [number, number][]) {
  if (points.length < 2) return ''
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))]!
  let d = `M${points[0]![0]},${points[0]![1]}`
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    const k = 0.18
    d += `C${p1[0] + (p2[0] - p0[0]) * k},${p1[1] + (p2[1] - p0[1]) * k} ${p2[0] - (p3[0] - p1[0]) * k},${p2[1] - (p3[1] - p1[1]) * k} ${p2[0]},${p2[1]}`
  }
  return d
}

export function CutInsights({
  cut,
  orders,
  business,
}: {
  cut: CashCut
  orders: Order[]
  business: Business
}) {
  const money = (cents: number) => formatMoney(cents, business.currency)
  const paid = orders.filter((o) => o.status !== 'cancelled' && o.paid_at)
  const cancelled = orders.length - paid.length
  if (paid.length === 0) return null

  const here = paid.filter((o) => o.kind === 'here').length
  const units = paid.reduce((sum, o) => sum + o.items.reduce((s, i) => s + i.quantity, 0), 0)
  const distinct = new Set(paid.flatMap((o) => o.items.map((i) => i.name))).size
  const timed = paid.filter((o) => o.ready_at)
  const prep = timed.length
    ? timed.reduce((s, o) => s + (Date.parse(o.ready_at!) - Date.parse(o.created_at)), 0) /
      timed.length /
      1000
    : null

  // Ventas y pedidos por hora del turno, de la primera a la última hora con ventas.
  const hours = paid.map((o) => localHour(o.paid_at!, business.timezone))
  const first = Math.min(...hours)
  const range = Array.from({ length: Math.max(...hours) - first + 1 }, (_, i) => first + i)
  const byHour = range.map((hour) => {
    const inHour = paid.filter((_, i) => hours[i] === hour)
    return {
      hour,
      cents: inHour.reduce((s, o) => s + o.total_cents, 0),
      here: inHour.filter((o) => o.kind === 'here').length,
      toGo: inHour.filter((o) => o.kind === 'to_go').length,
    }
  })
  const peak = byHour.reduce((best, h) => (h.cents > best.cents ? h : best))

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Stat
          label="Pedidos atendidos"
          value={String(paid.length)}
          note={
            cancelled ? `${cancelled} cancelado${cancelled === 1 ? '' : 's'}` : 'Ninguno cancelado'
          }
        />
        <Stat
          label="Ticket promedio"
          value={money(Math.round(cut.total_sales_cents / paid.length))}
          note="Por pedido cobrado"
        />
        <Stat
          label="Tiempo por pedido"
          value={prep === null ? '—' : formatSeconds(prep)}
          note="Del pedido a “Listo”, en promedio"
        />
        <KindStat here={here} toGo={paid.length - here} />
        <Stat
          label="Productos vendidos"
          value={String(units)}
          note={`${distinct} distinto${distinct === 1 ? '' : 's'}`}
        />
        <Stat
          label="Hora más fuerte"
          value={`${hourLabel(peak.hour)} – ${hourLabel(peak.hour + 1)}`}
          note={`${money(peak.cents)} vendidos`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Cómo te pagaron" subtitle={`${paid.length} pedidos cobrados`}>
          <PaymentDonut cut={cut} money={money} />
        </Panel>
        <Panel
          title="Ventas por hora"
          subtitle={`Hora pico: ${hourLabel(peak.hour)} – ${hourLabel(peak.hour + 1)}`}
        >
          <BarChart
            height="h-48"
            caption="Ventas por hora del turno"
            bars={byHour.map((h) => ({
              key: String(h.hour),
              value: h.cents,
              highlight: h.hour === peak.hour,
              tooltip: `${hourLabel(h.hour)} – ${hourLabel(h.hour + 1)}: ${money(h.cents)} · ${h.here + h.toGo} pedidos`,
            }))}
            labels={
              <>
                <span>{hourLabel(range[0]!)}</span>
                <span>{hourLabel(range.at(-1)!)}</span>
              </>
            }
          />
        </Panel>
      </div>

      <div className="grid grid-cols-12 gap-4">
        <Bento className="col-span-12 lg:col-span-5" title="Ventas a lo largo del turno">
          <SalesLine cut={cut} paid={paid} business={business} money={money} />
        </Bento>
        <Bento className="col-span-12 lg:col-span-7" title="Aquí vs para llevar, por hora">
          <KindWaves byHour={byHour} />
        </Bento>
        <Bento className="col-span-12 lg:col-span-7" title="Lo más vendido">
          <ProductTreemap paid={paid} business={business} money={money} />
        </Bento>
        <Bento className="col-span-12 lg:col-span-5" title="El dinero del turno">
          <MoneyRows cut={cut} money={money} />
        </Bento>
      </div>
    </div>
  )
}

function Bento({
  title,
  className,
  children,
}: {
  title: string
  className: string
  children: ReactNode
}) {
  return (
    <section
      className={`reveal flex min-w-0 flex-col gap-4 rounded-[28px] border border-line bg-white p-5 shadow-sm sm:p-6 ${className}`}
    >
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      {children}
    </section>
  )
}

/** Aquí vs para llevar: los dos números y una barra partida. */
function KindStat({ here, toGo }: { here: number; toGo: number }) {
  const total = here + toGo
  return (
    <div className="reveal rounded-card border border-line bg-white p-5 shadow-sm">
      <p className="text-sm text-muted">Aquí vs para llevar</p>
      <p className="mt-1 font-display text-3xl font-bold tabular-nums">
        {here} <span className="text-muted">/</span> {toGo}
      </p>
      <div className="mt-2.5 flex h-2 gap-0.5" aria-hidden="true">
        <div
          className="animate-grow-x rounded-full"
          style={{ width: `${(here / total) * 100}%`, background: HERE }}
        />
        <div
          className="animate-grow-x rounded-full"
          style={{ width: `${(toGo / total) * 100}%`, background: TO_GO }}
        />
      </div>
      <p className="mt-2 flex justify-between text-sm text-muted">
        <span>Aquí {Math.round((here / total) * 100)}%</span>
        <span>Para llevar {Math.round((toGo / total) * 100)}%</span>
      </p>
    </div>
  )
}

/** Dona de formas de pago: cada parte se dibuja al aparecer; al pasar el mouse se resalta. */
function PaymentDonut({ cut, money }: { cut: CashCut; money: (c: number) => string }) {
  const [active, setActive] = useState<PaymentMethod | null>(null)
  const parts = (
    [
      ['cash', cut.cash_sales_cents],
      ['card', cut.card_sales_cents],
      ['transfer', cut.transfer_sales_cents],
    ] as [PaymentMethod, number][]
  ).filter(([, cents]) => cents > 0)
  const total = cut.total_sales_cents
  const shown = parts.find(([m]) => m === active)
  // Medido en "por ciento" del círculo (pathLength=100), con 1.5 de separación entre partes.
  const gap = parts.length > 1 ? 1.5 : 0
  let offset = 0
  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row">
      <div className="relative size-48 shrink-0">
        <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
          <circle cx="50" cy="50" r="40" fill="none" className="stroke-sand" strokeWidth="13" />
          {parts.map(([method, cents], i) => {
            const length = (cents / total) * 100
            const start = offset
            offset += length
            return (
              <circle
                key={method}
                cx="50"
                cy="50"
                r="40"
                fill="none"
                pathLength={100}
                stroke={PAYMENT_COLORS[method]}
                strokeWidth={active === method ? 15 : 13}
                strokeDasharray={`${Math.max(length - gap, 0.5)} ${100 - Math.max(length - gap, 0.5)}`}
                strokeDashoffset={-start}
                className="animate-dash transition-[stroke-width] duration-200"
                style={{ animationDelay: `${i * 120}ms` }}
                onMouseEnter={() => setActive(method)}
                onMouseLeave={() => setActive(null)}
              />
            )
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <p className="text-xs text-muted">
            {shown ? capitalize(PAYMENT_NAMES[shown[0]]) : 'Total'}
          </p>
          <p className="font-display text-xl font-bold tabular-nums">
            {money(shown ? shown[1] : total)}
          </p>
        </div>
      </div>
      <ul className="w-full min-w-0 space-y-2 sm:flex-1">
        {parts.map(([method, cents]) => (
          <li
            key={method}
            onMouseEnter={() => setActive(method)}
            onMouseLeave={() => setActive(null)}
            className={`flex items-center gap-3 rounded-xl px-4 py-3 transition-colors ${
              active === method ? 'bg-line/60' : 'bg-sand'
            }`}
          >
            <span
              className="size-2.5 shrink-0 rounded-full"
              style={{ background: PAYMENT_COLORS[method] }}
            />
            <span className="flex-1 font-medium">{capitalize(PAYMENT_NAMES[method])}</span>
            <span className="font-semibold tabular-nums">{money(cents)}</span>
            <span className="w-10 text-right text-sm text-muted tabular-nums">
              {Math.round((cents / total) * 100)}%
            </span>
          </li>
        ))}
        {cut.card_fees_cents > 0 && (
          <li className="flex justify-between px-4 text-sm text-muted">
            <span>Comisión de la terminal</span>
            <span className="tabular-nums">−{money(cut.card_fees_cents)}</span>
          </li>
        )}
      </ul>
    </div>
  )
}

/** Lo vendido acumulado desde que se abrió la caja hasta el corte. */
function SalesLine({
  cut,
  paid,
  business,
  money,
}: {
  cut: CashCut
  paid: Order[]
  business: Business
  money: (c: number) => string
}) {
  const start = Date.parse(cut.opened_at)
  const span = Math.max(Date.parse(cut.closed_at) - start, 1)
  const sorted = [...paid].sort((a, b) => Date.parse(a.paid_at!) - Date.parse(b.paid_at!))
  const W = 300
  const H = 120
  let running = 0
  const points: [number, number][] = [[0, H - 6]]
  for (const order of sorted) {
    running += order.total_cents
    const x = ((Date.parse(order.paid_at!) - start) / span) * W
    points.push([x, H - 6 - (running / cut.total_sales_cents) * (H - 18)])
  }
  points.push([W, points.at(-1)![1]])
  // Rectas y no curva: lo acumulado nunca baja, y una curva haría parecer que sí.
  const line = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join('')
  const time = (iso: string) =>
    new Date(iso).toLocaleTimeString('es-MX', {
      timeZone: business.timezone,
      hour: 'numeric',
      minute: '2-digit',
    })
  return (
    <>
      <div>
        <p className="font-display text-4xl font-bold tabular-nums">
          {money(cut.total_sales_cents)}
        </p>
        <p className="mt-1 text-sm text-muted">
          {sorted.length} cobros entre {time(cut.opened_at)} y {time(cut.closed_at)}
        </p>
      </div>
      <figure className="relative min-h-36 flex-1 overflow-hidden rounded-[18px] border border-line bg-sand/50">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="animate-wipe absolute inset-0 size-full"
          role="img"
          aria-label={`Ventas acumuladas del turno: ${money(cut.total_sales_cents)}`}
        >
          <defs>
            <linearGradient id="cut-area" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#4caf50" stopOpacity="0.22" />
              <stop offset="1" stopColor="#4caf50" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${line}L${W},${H}L0,${H}Z`} fill="url(#cut-area)" className="animate-enter" />
          <path
            d={line}
            fill="none"
            stroke="#1e4a28"
            strokeWidth="2.5"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <figcaption className="absolute top-2.5 left-3 text-xs text-muted">Acumulado</figcaption>
      </figure>
    </>
  )
}

/** Pedidos por hora: para comer aquí hacia arriba y para llevar hacia abajo. */
function KindWaves({ byHour }: { byHour: { hour: number; here: number; toGo: number }[] }) {
  const [active, setActive] = useState<number | null>(null)
  const W = 400
  const H = 160
  const mid = H / 2
  const max = Math.max(1, ...byHour.flatMap((h) => [h.here, h.toGo]))
  // Con una sola hora se dibuja una línea plana a lo ancho.
  const rows = byHour.length === 1 ? [byHour[0]!, byHour[0]!] : byHour
  const x = (i: number) => 12 + (i / (rows.length - 1)) * (W - 24)
  const wave = (key: 'here' | 'toGo', dir: number) =>
    smooth(rows.map((h, i) => [x(i), mid + dir * (3 + (h[key] / max) * (mid - 12))]))
  const shown = active === null ? null : byHour[Math.min(active, byHour.length - 1)]!
  return (
    <>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        <span className="inline-flex items-center gap-1.5">
          <i className="h-0.5 w-4 rounded-sm" style={{ background: HERE }} /> Para comer aquí
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="h-0.5 w-4 rounded-sm" style={{ background: TO_GO }} /> Para llevar
        </span>
      </div>
      <figure className="relative min-h-40 flex-1 overflow-hidden rounded-[18px] border border-line bg-sand/50">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="animate-wipe absolute inset-0 size-full"
          role="img"
          aria-label="Pedidos por hora: para comer aquí arriba, para llevar abajo"
          onMouseLeave={() => setActive(null)}
          onMouseMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect()
            const ratio = (event.clientX - box.left) / box.width
            setActive(Math.round(ratio * (rows.length - 1)))
          }}
        >
          <line
            x1="12"
            x2={W - 12}
            y1={mid}
            y2={mid}
            stroke="#e0d6c8"
            vectorEffect="non-scaling-stroke"
          />
          {(
            [
              ['here', -1, HERE],
              ['toGo', 1, TO_GO],
            ] as const
          ).map(([key, dir, color]) => (
            <path
              key={key}
              d={wave(key, dir)}
              fill="none"
              stroke={color}
              strokeWidth="2.5"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {active !== null && (
            <line
              x1={x(active)}
              x2={x(active)}
              y1="6"
              y2={H - 6}
              stroke="#5b4139"
              strokeOpacity="0.4"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        {shown && (
          <div
            role="status"
            className="animate-tip pointer-events-none absolute top-2 -translate-x-1/2 rounded-lg bg-ink px-3 py-1.5 text-sm whitespace-nowrap text-white shadow-lg"
            style={{ left: `${Math.min(Math.max((x(active!) / W) * 100, 15), 85)}%` }}
          >
            {hourLabel(shown.hour)}: {shown.here} aquí · {shown.toGo} para llevar
          </div>
        )}
      </figure>
      <div className="sr-only">
        <table>
          <caption>Pedidos por hora</caption>
          <tbody>
            {byHour.map((h) => (
              <tr key={h.hour}>
                <td>
                  {hourLabel(h.hour)}: {h.here} para comer aquí, {h.toGo} para llevar
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

type Tile = { name: string; cents: number; units: number; color: string }
type Placed = Tile & { x: number; y: number; w: number; h: number }

/** Acomoda los cuadros para que cada uno mida según lo que vendió (en % del contenedor). */
function squarify(tiles: Tile[], x: number, y: number, w: number, h: number): Placed[] {
  const total = tiles.reduce((s, t) => s + t.cents, 0) || 1
  const scale = (w * h) / total
  let rest = tiles.map((t) => ({ ...t, area: t.cents * scale }))
  const out: Placed[] = []
  const worst = (row: typeof rest, side: number) => {
    const sum = row.reduce((s, r) => s + r.area, 0)
    const big = Math.max(...row.map((r) => r.area))
    const small = Math.min(...row.map((r) => r.area))
    return Math.max((side * side * big) / (sum * sum), (sum * sum) / (side * side * small))
  }
  while (rest.length) {
    const side = Math.min(w, h)
    const row = [rest[0]!]
    let i = 1
    while (i < rest.length && worst([...row, rest[i]!], side) <= worst(row, side))
      row.push(rest[i++]!)
    rest = rest.slice(i)
    const sum = row.reduce((s, r) => s + r.area, 0)
    if (w >= h) {
      const cw = sum / h
      let cy = y
      for (const r of row) {
        out.push({ ...r, x, y: cy, w: cw, h: r.area / cw })
        cy += r.area / cw
      }
      x += cw
      w -= cw
    } else {
      const rh = sum / w
      let cx = x
      for (const r of row) {
        out.push({ ...r, x: cx, y, w: r.area / rh, h: rh })
        cx += r.area / rh
      }
      y += rh
      h -= rh
    }
  }
  return out
}

function ProductTreemap({
  paid,
  business,
  money,
}: {
  paid: Order[]
  business: Business
  money: (c: number) => string
}) {
  const { products, categories } = useMenu(business)
  const categoryOf = new Map((products.data ?? []).map((p) => [p.id, p.category_id]))
  const color = new Map(
    (categories.data ?? []).map((c, i) => [c.id, CATEGORY_FILLS[i % CATEGORY_FILLS.length]!]),
  )
  const totals = new Map<string, Tile>()
  for (const item of paid.flatMap((o) => o.items)) {
    const category = item.product_id ? categoryOf.get(item.product_id) : null
    const tile = totals.get(item.name) ?? {
      name: item.name,
      cents: 0,
      units: 0,
      color: (category && color.get(category)) || NO_CATEGORY,
    }
    tile.cents += item.unit_price_cents * item.quantity
    tile.units += item.quantity
    totals.set(item.name, tile)
  }
  // Los 10 que más vendieron; el resto se junta en "Otros".
  const sorted = [...totals.values()].sort((a, b) => b.cents - a.cents)
  const others = sorted.slice(10)
  const tiles = sorted.slice(0, 10)
  if (others.length) {
    tiles.push({
      name: `Otros (${others.length})`,
      cents: others.reduce((s, t) => s + t.cents, 0),
      units: others.reduce((s, t) => s + t.units, 0),
      color: NO_CATEGORY,
    })
  }
  const total = tiles.reduce((s, t) => s + t.cents, 0)
  const used = (categories.data ?? []).filter((c) =>
    [...totals.values()].some((t) => t.color === color.get(c.id)),
  )
  return (
    <>
      {used.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          {used.map((c) => (
            <span key={c.id} className="inline-flex items-center gap-1.5">
              <i className="size-2.5 rounded-[3px]" style={{ background: color.get(c.id) }} />
              {c.name}
            </span>
          ))}
        </div>
      )}
      <div className="relative min-h-72 flex-1" role="list" aria-label="Lo más vendido del turno">
        {squarify(tiles, 0, 0, 100, 100).map((t, i) => (
          <div
            key={t.name}
            role="listitem"
            title={`${t.name}: ${t.units} vendidos · ${money(t.cents)}`}
            className="animate-enter absolute p-[3px]"
            style={{
              left: `${t.x}%`,
              top: `${t.y}%`,
              width: `${t.w}%`,
              height: `${t.h}%`,
              animationDelay: `${i * 40}ms`,
            }}
          >
            <div
              className="flex size-full flex-col justify-between overflow-hidden rounded-[14px] p-3 text-ink"
              style={{ background: t.color }}
            >
              <p className="truncate text-sm font-semibold">{t.name}</p>
              {t.h > 24 && t.w > 16 && (
                <div className="flex items-end justify-between gap-2">
                  <span>
                    <span className="block font-display text-2xl leading-none font-bold tabular-nums">
                      {t.units}
                    </span>
                    <span className="text-xs text-ink/70">{money(t.cents)}</span>
                  </span>
                  <span className="rounded-md bg-ink/85 px-1.5 py-0.5 text-[11px] font-medium text-white tabular-nums">
                    {Math.round((t.cents / total) * 100)}%
                  </span>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

/** Del fondo inicial a lo que te queda: el dinero del turno, renglón por renglón. */
function MoneyRows({ cut, money }: { cut: CashCut; money: (c: number) => string }) {
  const rows: [string, string, string?][] = [
    ['Fondo inicial', money(cut.opening_cash_cents)],
    ['Ventas en efectivo', money(cut.cash_sales_cents)],
    ['Efectivo esperado', money(cut.expected_cash_cents)],
    ['Efectivo contado', money(cut.counted_cash_cents)],
    [
      'Diferencia',
      `${cut.difference_cents > 0 ? '+' : cut.difference_cents < 0 ? '−' : ''}${money(Math.abs(cut.difference_cents))}`,
      cut.difference_cents < 0
        ? 'text-red-700'
        : cut.difference_cents > 0
          ? 'text-amber-700'
          : 'text-brand',
    ],
    ['Ventas con tarjeta', money(cut.card_sales_cents)],
    ['Ventas por transferencia', money(cut.transfer_sales_cents)],
  ]
  if (cut.card_fees_cents > 0)
    rows.push(['Comisión de la terminal', `−${money(cut.card_fees_cents)}`])
  return (
    <>
      <div>
        <p className="text-sm text-muted">Te queda del turno</p>
        <p className="font-display text-4xl font-bold tabular-nums">
          {money(cut.total_sales_cents - cut.card_fees_cents)}
        </p>
      </div>
      <dl>
        {rows.map(([label, value, tone]) => (
          <div
            key={label}
            className="flex justify-between gap-3 border-t border-line py-2.5 text-sm"
          >
            <dt className="text-muted">{label}</dt>
            <dd className={`font-semibold tabular-nums ${tone ?? ''}`}>{value}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}
