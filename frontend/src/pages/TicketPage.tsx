import { useQuery } from '@tanstack/react-query'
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
  )
}

function errorTitle(error: Error) {
  if (error instanceof ApiError && error.status === 410) return 'Este ticket ya venció'
  if (error instanceof ApiError && error.status === 429) return 'Espera un momento'
  return 'No encontramos este ticket'
}

function Receipt({ ticket }: { ticket: PublicTicket }) {
  const money = (cents: number) => formatMoney(cents, ticket.currency)
  const change =
    ticket.payment_method === 'cash' && ticket.cash_received_cents !== null
      ? ticket.cash_received_cents - ticket.total_cents
      : null

  return (
    <div>
      {/* La impresora: el papel sale de su ranura. */}
      <div aria-hidden className="relative z-10 rounded-2xl bg-brand p-3 shadow-md">
        <div className="h-2 rounded-full bg-brand-dark shadow-[inset_0_2px_3px_rgb(0_0_0/0.6)]" />
      </div>
      {/* Recorta solo arriba (la ranura); deja ver la sombra a los lados y abajo. */}
      <div className="-mt-2.5 px-4 [clip-path:inset(0_-2rem_-3rem_-2rem)]">
        <div className="animate-print drop-shadow-md">
          <article className="paper-teeth space-y-4 bg-white p-6 pt-8 pb-9">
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
  )
}
