import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { PAYMENT_NAMES } from '../api.ts'
import { ErrorNote, formatMoney, Icon, Loading } from '../ui.tsx'
import { useBusiness } from './BusinessPage.tsx'
import { PRIMARY_LINK, SECONDARY_LINK } from './MenuPage.tsx'
import {
  ChargeDialog,
  formatTime,
  OrderLines,
  OrderTimePill,
  Pill,
  useOrders,
  useOrderTiming,
} from './RegisterPage.tsx'
import type { Order } from '../api.ts'
import { DigitalTicketDialog } from './DigitalTicket.tsx'
import { PrintTicket, printTicket } from './Ticket.tsx'

/** Detalle de un pedido: lo que lleva, cuánto es, y desde aquí se agrega, se marca listo o se
 * cobra. */
export function OrderDetailPage() {
  const { orderId } = useParams()
  const business = useBusiness()
  const orders = useOrders(business.id)

  if (orders.error) return <ErrorNote error={orders.error} />
  if (!orders.data) return <Loading shape="form" />
  const order = orders.data.find((o) => o.id === orderId)
  if (!order) {
    return (
      <section className="mx-auto max-w-md space-y-4 rounded-card border border-line bg-white p-8 text-center shadow-sm">
        <h1 className="font-display text-2xl font-semibold">No encontramos este pedido</h1>
        <p className="text-muted">Puede ser de una caja que ya se cerró.</p>
        <Link to=".." relative="path" className={PRIMARY_LINK}>
          Ir a Caja
        </Link>
      </section>
    )
  }
  return <OrderDetail order={order} />
}

function OrderDetail({ order }: { order: Order }) {
  const business = useBusiness()
  const navigate = useNavigate()
  const { readyAt, elapsed, ready } = useOrderTiming(order)
  const [charging, setCharging] = useState(false)
  const [showingDigital, setShowingDigital] = useState(false)
  // La pre-cuenta si falta cobrar; el ticket si ya se cobró.
  const paper = useRef<HTMLDivElement>(null)
  const money = (cents: number) => formatMoney(cents, business.currency)
  const isOpen = order.status === 'open'
  const unpaid = isOpen && !order.paid_at
  const count = order.items.reduce((sum, item) => sum + item.quantity, 0)

  return (
    <>
      <header className="flex flex-wrap items-center gap-3 rounded-card border border-line bg-white p-3 shadow-sm sm:p-4">
        <Link to=".." relative="path" className={`${SECONDARY_LINK} px-3`}>
          <Icon name="back" className="size-5" />
          Pedidos
        </Link>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <h1 className="font-display text-xl font-semibold whitespace-nowrap tabular-nums sm:text-2xl">
            Pedido #{order.number}
          </h1>
          <Pill className={order.kind === 'here' ? 'bg-brand-soft text-brand' : 'bg-sand text-ink'}>
            {order.kind === 'here' ? 'Aquí' : 'Para llevar'}
          </Pill>
        </div>
        <div className="flex items-center gap-2">
          <OrderTimePill
            order={order}
            readyAt={readyAt}
            elapsed={elapsed}
            className="min-h-11 rounded-xl px-3 text-sm"
          />
          {isOpen && !readyAt && (
            <button
              type="button"
              className={`${SECONDARY_LINK} px-3 whitespace-nowrap`}
              onClick={() => ready.mutate()}
            >
              <Icon name="timer" className="size-5" />
              {order.paid_at ? 'Marcar listo' : 'Pedido listo'}
            </button>
          )}
        </div>
      </header>
      <ErrorNote error={ready.error} />

      <div className="grid items-start gap-4 md:grid-cols-[7fr_5fr] md:gap-6">
        <section className="flex flex-col gap-4 rounded-card border border-line bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold break-words">
                <span className={order.label ? '' : 'text-muted'}>
                  {order.label || 'Sin nombre'}
                </span>{' '}
                · {formatTime(order.created_at, business)}
              </p>
              <p className="text-sm text-muted tabular-nums">
                {count} {count === 1 ? 'producto' : 'productos'}
              </p>
            </div>
            {unpaid && (
              <Link
                to="editar"
                className="press inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl border border-line bg-sand px-4 font-medium hover:bg-white focus-visible:outline-2 focus-visible:outline-leaf"
              >
                <span className="grid size-5 place-items-center rounded-full border-2 border-brand text-brand">
                  <Icon name="add" className="size-3.5" />
                </span>
                Agregar
              </Link>
            )}
          </div>
          <OrderLines order={order} className="border-t border-line pt-4" />
        </section>

        <aside className="flex flex-col gap-4 rounded-card border border-line bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-baseline justify-between gap-3 border-b border-line pb-4">
            <span className="font-medium text-muted">Total</span>
            <span
              className={`font-display text-4xl font-bold whitespace-nowrap tabular-nums ${
                order.status === 'cancelled' ? 'text-muted line-through' : ''
              }`}
            >
              {money(order.total_cents)}
            </span>
          </div>
          {order.status === 'cancelled' ? (
            <Pill className="self-start bg-sand text-muted">No se cobró</Pill>
          ) : (
            order.payment_method && (
              <Pill className="self-start bg-sand text-ink">
                Pagado: {PAYMENT_NAMES[order.payment_method]}
              </Pill>
            )
          )}
          {order.paid_at && (
            <div className="grid gap-3 lg:grid-cols-2">
              <button
                type="button"
                className={`${SECONDARY_LINK} px-3 whitespace-nowrap`}
                onClick={() => setShowingDigital(true)}
              >
                <Icon name="qr" className="size-5" />
                Ticket digital
              </button>
              <button
                type="button"
                className={`${SECONDARY_LINK} px-3 whitespace-nowrap`}
                onClick={() => printTicket(paper.current)}
              >
                <Icon name="print" className="size-5" />
                Imprimir
              </button>
            </div>
          )}
          {unpaid && (
            <button
              type="button"
              className={`${SECONDARY_LINK} w-full`}
              onClick={() => printTicket(paper.current)}
            >
              <Icon name="receipt" className="size-5" />
              Pre-cuenta
            </button>
          )}
          {unpaid && (
            <button
              type="button"
              className={`${PRIMARY_LINK} w-full text-lg whitespace-nowrap`}
              onClick={() => setCharging(true)}
            >
              <Icon name="cash" className="size-5" />
              Cobrar {money(order.total_cents)}
            </button>
          )}
        </aside>
      </div>

      {/* Solo un ticket montado a la vez: al cobrar, la ventana trae el suyo. */}
      {order.status !== 'cancelled' && !charging && (
        <PrintTicket
          ref={paper}
          order={order}
          business={business}
          kind={order.paid_at ? 'ticket' : 'cuenta'}
        />
      )}
      {showingDigital && (
        <DigitalTicketDialog order={order} onDone={() => setShowingDigital(false)} />
      )}
      {charging && (
        <ChargeDialog
          order={order}
          closeAfter
          onDone={(paid) => {
            setCharging(false)
            // Cobrado: de vuelta a la lista para el siguiente pedido.
            if (paid) void navigate('..', { relative: 'path' })
          }}
        />
      )}
    </>
  )
}
