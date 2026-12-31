import type { Ref } from 'react'
import { createPortal } from 'react-dom'
import { PAYMENT_NAMES, type Business, type Order } from '../api.ts'
import { formatMoney } from '../ui.tsx'

/**
 * Ticket para imprimir en papel de 58 mm, con la ventana de imprimir del navegador.
 * "ticket": ya pagado. "cuenta": la pre-cuenta que se lleva a la mesa antes de cobrar.
 * Fuera de la pantalla mientras no se imprime; al imprimir es lo único que sale.
 * Solo debe haber uno montado a la vez.
 */
export function PrintTicket({
  order,
  business,
  kind,
  ref,
}: {
  order: Order
  business: Business
  kind: 'ticket' | 'cuenta'
  ref: Ref<HTMLDivElement>
}) {
  const money = (cents: number) => formatMoney(cents, business.currency)
  const when = new Date(kind === 'ticket' && order.paid_at ? order.paid_at : Date.now())
  const change =
    order.payment_method === 'cash' && order.cash_received_cents !== null
      ? order.cash_received_cents - order.total_cents
      : 0

  return createPortal(
    <div ref={ref} className="print-ticket" aria-hidden="true">
      <p className="print-ticket-title">{business.name}</p>
      {business.address && <p className="print-ticket-center">{business.address}</p>}
      {business.phone && <p className="print-ticket-center">Tel. {business.phone}</p>}
      <hr />
      {kind === 'cuenta' && (
        <>
          <p className="print-ticket-title">CUENTA</p>
          <p className="print-ticket-center">Pendiente de pago</p>
          <hr />
        </>
      )}
      <p className="print-ticket-row">
        <span>Pedido #{order.number}</span>
        <span>{order.kind === 'here' ? 'Aquí' : 'Para llevar'}</span>
      </p>
      {order.label && <p>{order.label}</p>}
      <p>
        {when.toLocaleString('es-MX', {
          timeZone: business.timezone,
          dateStyle: 'short',
          timeStyle: 'short',
        })}
      </p>
      <hr />
      {order.items.map((item, i) => (
        // Las líneas de un pedido no cambian de lugar: la posición sirve de llave.
        <div key={i}>
          <p className="print-ticket-row">
            <span>
              {item.quantity} {item.name}
            </span>
            <span>{money(item.quantity * item.unit_price_cents)}</span>
          </p>
          {item.note && <p className="print-ticket-note">{item.note}</p>}
        </div>
      ))}
      {order.card_surcharge_cents > 0 && (
        <p className="print-ticket-row">
          <span>Comisión por tarjeta</span>
          <span>{money(order.card_surcharge_cents)}</span>
        </p>
      )}
      <hr />
      <p className="print-ticket-row">
        <span>Subtotal</span>
        <span>{money(order.total_cents - taxCents(order.total_cents))}</span>
      </p>
      <p className="print-ticket-row">
        <span>IVA 16%</span>
        <span>{money(taxCents(order.total_cents))}</span>
      </p>
      <p className="print-ticket-row print-ticket-total">
        <span>TOTAL</span>
        <span>{money(order.total_cents)}</span>
      </p>
      {kind === 'ticket' && order.payment_method && (
        <>
          <p className="print-ticket-row">
            <span>Pago</span>
            <span>{capitalize(PAYMENT_NAMES[order.payment_method])}</span>
          </p>
          {order.payment_method === 'cash' && order.cash_received_cents !== null && (
            <>
              <p className="print-ticket-row">
                <span>Recibido</span>
                <span>{money(order.cash_received_cents)}</span>
              </p>
              <p className="print-ticket-row">
                <span>Cambio</span>
                <span>{money(change)}</span>
              </p>
            </>
          )}
        </>
      )}
      <hr />
      {kind === 'ticket' ? (
        <>
          <p className="print-ticket-center">¡Gracias por su compra!</p>
          <p className="print-ticket-center print-ticket-small">
            Este ticket no es un comprobante fiscal
          </p>
        </>
      ) : (
        <p className="print-ticket-center print-ticket-small">
          Esta cuenta no es un comprobante de pago
        </p>
      )}
      <p className="print-ticket-center print-ticket-small">Powered by Gusgear</p>
    </div>,
    document.body,
  )
}

/** IVA incluido en un precio que ya lo trae (16 %), en centavos. */
export function taxCents(totalCents: number) {
  return totalCents - Math.round(totalCents / 1.16)
}

export function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

let pageStyle: HTMLStyleElement | null = null

/**
 * Abre la ventana de imprimir con el ticket. La hoja mide lo mismo que el ticket, para que
 * la impresora de 58 mm no saque papel de más (y en PDF sale del mismo tamaño).
 */
export function printTicket(ticket: HTMLElement | null) {
  if (!ticket) return
  if (!pageStyle) {
    pageStyle = document.createElement('style')
    document.head.append(pageStyle)
  }
  const heightMm = Math.ceil((ticket.offsetHeight * 25.4) / 96) + 4
  pageStyle.textContent = `@page { size: 58mm ${heightMm}mm; margin: 0; }`
  window.print()
}
