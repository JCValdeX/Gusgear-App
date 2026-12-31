import { useQuery } from '@tanstack/react-query'
import { useRef, useState, type PointerEvent } from 'react'
import { useParams } from 'react-router'
import { api, ApiError, PAYMENT_NAMES, type PublicTicket } from '../api.ts'
import { formatMoney, Loading, Logo } from '../ui.tsx'
import { capitalize, taxCents } from './Ticket.tsx'

/** Página pública del ticket digital (/t/<clave>): la abre el cliente, sin cuenta. */
export function TicketPage() {
  const { token } = useParams()
  const ticket = useQuery({
    queryKey: ['public-ticket', token],
    queryFn: () => api<PublicTicket>('GET', `/tickets/${token}`),
    retry: false,
  })

  return (
    // overflow-x-clip: el papel jalado a un lado no agranda la página ni deja moverla de lado.
    <div className="overflow-x-clip">
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col gap-5 p-5">
        {ticket.error ? (
          <section className="my-auto space-y-3 text-center">
            <h1 className="font-display text-2xl font-semibold">{errorTitle(ticket.error)}</h1>
            <p className="text-muted text-balance">{ticket.error.message}</p>
          </section>
        ) : !ticket.data ? (
          <Loading shape="form" />
        ) : (
          <Receipt ticket={ticket.data} />
        )}
        <Logo className="mt-auto justify-center text-base text-muted" />
      </main>
    </div>
  )
}

function errorTitle(error: Error) {
  if (error instanceof ApiError && error.status === 410) return 'Este ticket ya venció'
  if (error instanceof ApiError && error.status === 429) return 'Espera un momento'
  return 'No encontramos este ticket'
}

type Phase = 'printing' | 'printed' | 'torn'
const TEAR = 74 // px que hay que jalar para que el papel se corte
const HOLD = 0.24 // cuánto cede el papel mientras la ranura lo detiene
const REST = 'translateY(24px) rotate(-1.5deg)' // donde queda el papel ya cortado
const STATUS = { printing: 'Imprimiendo…', printed: 'Jala el papel', torn: '¡Gracias!' }

function Receipt({ ticket }: { ticket: PublicTicket }) {
  const money = (cents: number) => formatMoney(cents, ticket.currency)
  const change =
    ticket.payment_method === 'cash' && ticket.cash_received_cents !== null
      ? ticket.cash_received_cents - ticket.total_cents
      : null

  const [phase, setPhase] = useState<Phase>('printing')
  const [pull, setPull] = useState<{ x: number; y: number } | null>(null) // null: nadie lo jala
  const grab = useRef({ x: 0, y: 0, base: 0 })

  function down(e: PointerEvent<HTMLDivElement>) {
    if (phase === 'printing') return
    e.currentTarget.setPointerCapture(e.pointerId)
    grab.current = { x: e.clientX, y: e.clientY, base: 24 }
    setPull({ x: 0, y: 0 })
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (!pull) return
    const dx = e.clientX - grab.current.x
    const dy = e.clientY - grab.current.y
    if (phase === 'printed' && dy > TEAR) {
      // Se corta: desde aquí el papel sigue al dedo sin saltar.
      grab.current.base = TEAR * HOLD - dy
      setPhase('torn')
      navigator.vibrate?.(10)
    }
    setPull({ x: dx, y: dy })
  }

  const transform =
    phase === 'printing'
      ? undefined
      : phase === 'printed'
        ? pull
          ? `translate(${pull.x * 0.03}px, ${Math.max(pull.y, 0) * HOLD}px)`
          : undefined
        : pull
          ? `translate(${pull.x}px, ${grab.current.base + pull.y}px) rotate(${Math.max(-9, Math.min(9, pull.x * 0.035))}deg)`
          : REST

  return (
    <div className="select-none">
      {/* La impresora: una pantalla que dice qué hace y la ranura de donde sale el papel. */}
      <div className="relative z-10 rounded-3xl bg-brand p-3 pb-7 shadow-md">
        <p
          role="status"
          className="flex h-14 items-center justify-between rounded-2xl bg-[#0c1712] px-4 text-[#d6fbe4] shadow-[inset_0_2px_7px_rgb(0_0_0/0.9)]"
        >
          {STATUS[phase]}
          <span
            aria-hidden
            className={`size-2 rounded-full ${phase === 'printing' ? 'motion-safe:animate-pulse bg-amber-400 shadow-[0_0_8px_var(--color-amber-400)]' : 'bg-leaf shadow-[0_0_8px_var(--color-leaf)]'}`}
          />
        </p>
        <div
          aria-hidden
          className="absolute inset-x-5 bottom-2.5 h-2 rounded-full bg-brand-dark shadow-[inset_0_2px_3px_rgb(0_0_0/0.6)]"
        />
      </div>
      {/* Recorta solo arriba (la ranura); deja ver la sombra a los lados y abajo. */}
      <div className="-mt-3 px-4 [clip-path:inset(0_-100vw_-100vh_-100vw)]">
        <div
          className="relative"
          style={{
            transform,
            transformOrigin: '50% 0',
            transition: pull ? 'none' : 'transform 450ms var(--ease-out)',
          }}
        >
          {/* De aquí se jala: solo la parte de arriba, para que el resto deje bajar la página. */}
          <div
            aria-hidden
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={() => setPull(null)}
            onPointerCancel={() => setPull(null)}
            className={`absolute inset-x-0 top-0 z-10 h-28 touch-none ${phase === 'printing' ? '' : 'cursor-grab active:cursor-grabbing'}`}
          />
          <div
            className="animate-print drop-shadow-md"
            onAnimationEnd={(e) => e.target === e.currentTarget && setPhase('printed')}
          >
            <article
              className={`${phase === 'torn' ? 'paper-teeth-both' : 'paper-teeth'} space-y-4 bg-white p-6 pt-8 pb-9`}
            >
              <header className="space-y-1 text-center">
                <h1 className="font-display text-2xl font-semibold text-balance">
                  {ticket.business_name}
                </h1>
                {ticket.business_address && (
                  <p className="text-sm text-muted">{ticket.business_address}</p>
                )}
                {ticket.business_phone && (
                  <p className="text-sm text-muted">Tel. {ticket.business_phone}</p>
                )}
              </header>

              <div className="space-y-0.5 border-y border-dashed border-line py-3 text-sm">
                <p className="flex justify-between gap-3 font-semibold">
                  <span>Pedido #{ticket.number}</span>
                  <span>{ticket.kind === 'here' ? 'Aquí' : 'Para llevar'}</span>
                </p>
                {ticket.label && <p>{ticket.label}</p>}
                <p className="text-muted">
                  {new Date(ticket.paid_at).toLocaleString('es-MX', {
                    timeZone: ticket.timezone,
                    dateStyle: 'long',
                    timeStyle: 'short',
                  })}
                </p>
              </div>

              <ul className="space-y-1.5">
                {ticket.items.map((item, i) => (
                  // Las líneas de un ticket no cambian: la posición sirve de llave.
                  <li key={i} className="flex justify-between gap-3">
                    <span className="min-w-0">
                      <strong className="font-semibold tabular-nums">{item.quantity}</strong>{' '}
                      {item.name}
                      {item.note && <span className="block text-xs text-muted">{item.note}</span>}
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {money(item.quantity * item.unit_price_cents)}
                    </span>
                  </li>
                ))}
                {ticket.card_surcharge_cents > 0 && (
                  <li className="flex justify-between gap-3 text-sm text-muted">
                    <span>Comisión por tarjeta</span>
                    <span className="shrink-0 tabular-nums">
                      {money(ticket.card_surcharge_cents)}
                    </span>
                  </li>
                )}
              </ul>

              <div className="space-y-1 border-t border-dashed border-line pt-3">
                <p className="flex justify-between text-sm text-muted tabular-nums">
                  <span>Subtotal</span>
                  <span>{money(ticket.total_cents - taxCents(ticket.total_cents))}</span>
                </p>
                <p className="flex justify-between text-sm text-muted tabular-nums">
                  <span>IVA 16%</span>
                  <span>{money(taxCents(ticket.total_cents))}</span>
                </p>
                <p className="flex items-baseline justify-between">
                  <span className="font-display text-lg font-semibold">Total</span>
                  <span className="font-display text-3xl font-bold tabular-nums">
                    {money(ticket.total_cents)}
                  </span>
                </p>
                <p className="flex justify-between text-sm text-muted">
                  <span>Pago</span>
                  <span>{capitalize(PAYMENT_NAMES[ticket.payment_method])}</span>
                </p>
                {change !== null && (
                  <>
                    <p className="flex justify-between text-sm text-muted tabular-nums">
                      <span>Recibido</span>
                      <span>{money(ticket.cash_received_cents ?? 0)}</span>
                    </p>
                    <p className="flex justify-between text-sm text-muted tabular-nums">
                      <span>Cambio</span>
                      <span>{money(change)}</span>
                    </p>
                  </>
                )}
              </div>

              <footer className="space-y-1 border-t border-dashed border-line pt-3 text-center">
                <p className="font-medium">¡Gracias por su compra!</p>
                <p className="text-xs text-muted">Este ticket no es un comprobante fiscal</p>
                <p className="text-xs text-muted">
                  Disponible hasta el{' '}
                  {new Date(ticket.expires_at).toLocaleDateString('es-MX', {
                    timeZone: ticket.timezone,
                    dateStyle: 'long',
                  })}
                </p>
              </footer>
            </article>
          </div>
        </div>
      </div>
    </div>
  )
}
