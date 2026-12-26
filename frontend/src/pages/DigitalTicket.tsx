import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { encode } from 'uqr'
import { api, type Order } from '../api.ts'
import { afterDialogExit, ErrorNote, formatMoney, Icon } from '../ui.tsx'
import { useBusiness } from './BusinessPage.tsx'
import { PRIMARY_LINK, SECONDARY_LINK } from './MenuPage.tsx'

/** Código QR dibujado como un solo trazo de cuadritos: nítido a cualquier tamaño. */
function QrCode({ text, className }: { text: string; className: string }) {
  const qr = useMemo(() => encode(text, { ecc: 'M' }), [text])
  let path = ''
  qr.data.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) path += `M${x} ${y}h1v1h-1z`
    }),
  )
  return (
    <svg
      viewBox={`0 0 ${qr.size} ${qr.size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="Código QR del ticket"
      className={className}
    >
      <path d={path} fill="currentColor" />
    </svg>
  )
}

/**
 * Ticket digital: el cliente escanea el QR, o el cajero escribe su número y WhatsApp abre
 * el chat con el mensaje listo (solo falta tocar Enviar). Sin costo: es un enlace wa.me.
 */
export function DigitalTicketPanel({ order, onClose }: { order: Order; onClose: () => void }) {
  const business = useBusiness()
  const [phone, setPhone] = useState('')
  const link = useQuery({
    queryKey: ['ticket-link', order.id],
    queryFn: () =>
      api<{ url: string }>('POST', `/businesses/${business.id}/orders/${order.id}/ticket-link`),
    staleTime: Infinity,
  })
  const url = link.data?.url
  const digits = phone.replace(/\D/g, '')

  const sendWhatsApp = () => {
    if (!url) return
    const text = `¡Gracias por tu compra en ${business.name}! Aquí está tu ticket del pedido #${order.number}: ${url}`
    window.open(`https://wa.me/52${digits}?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
  }
  const copy = () => {
    if (!url) return
    navigator.clipboard.writeText(url).then(
      () => toast.success('Enlace copiado'),
      () => toast.error('No se pudo copiar. Mantén presionado el enlace para copiarlo'),
    )
  }

  return (
    <div className="animate-enter space-y-4 p-5 sm:space-y-5 sm:p-8">
      <header className="flex items-start justify-between gap-3 border-b border-line pb-4 sm:pb-5">
        <div>
          <p className="text-sm text-muted tabular-nums">
            Ticket #{order.number} · {formatMoney(order.total_cents, business.currency)}
          </p>
          <h2 className="font-display text-2xl font-semibold">Escanea para ver tu ticket</h2>
        </div>
        <button
          type="button"
          aria-label="Cerrar"
          className="grid size-11 shrink-0 place-items-center rounded-full bg-sand hover:bg-line/60"
          onClick={onClose}
        >
          <Icon name="close" className="size-5" />
        </button>
      </header>

      {link.error ? (
        // Por ejemplo, ya pasaron los 60 días: se avisa y se puede cerrar.
        <div className="space-y-4">
          <ErrorNote error={link.error} />
          <button
            type="button"
            onClick={onClose}
            className="press min-h-12 w-full rounded-xl bg-sand font-semibold hover:bg-line/60"
          >
            Listo
          </button>
        </div>
      ) : (
        <div className="grid items-center gap-4 sm:gap-6 sm:grid-cols-[auto_minmax(0,1fr)]">
          <div className="mx-auto grid size-44 place-items-center rounded-card border border-line bg-white p-3 sm:size-56 sm:p-4">
            {url ? (
              <QrCode text={url} className="size-full text-ink" />
            ) : (
              <div className="skeleton size-full rounded-lg" />
            )}
          </div>

          <div className="min-w-0 space-y-4">
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault()
                sendWhatsApp()
              }}
            >
              <label htmlFor="ticket-phone" className="block font-medium">
                ¿Prefiere recibirlo por WhatsApp?
              </label>
              <div className="flex gap-2">
                <span className="inline-flex min-h-12 items-center rounded-xl border border-line bg-sand px-3 font-medium tabular-nums">
                  +52
                </span>
                <input
                  id="ticket-phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="55 1234 5678"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  className="min-h-12 w-full min-w-0 flex-1 rounded-xl border border-line bg-white px-3 text-lg tabular-nums focus:border-leaf focus:outline-none focus:ring-2 focus:ring-leaf/25"
                />
              </div>
              {digits.length > 0 && digits.length !== 10 && (
                <p className="animate-enter text-sm text-muted">
                  Escribe los 10 dígitos del celular
                </p>
              )}
              <button
                type="submit"
                disabled={!url || digits.length !== 10}
                className={`${PRIMARY_LINK} w-full disabled:opacity-60`}
              >
                <Icon name="whatsapp" className="size-5" />
                Mandar por WhatsApp
              </button>
            </form>

            <div className="grid grid-cols-2 gap-3 border-t border-line pt-4">
              <button
                type="button"
                disabled={!url}
                onClick={copy}
                className={`${SECONDARY_LINK} px-3 whitespace-nowrap disabled:opacity-60`}
              >
                <Icon name="copy" className="size-5" />
                Copiar enlace
              </button>
              <button
                type="button"
                onClick={onClose}
                className="press min-h-12 rounded-xl bg-sand font-semibold hover:bg-line/60"
              >
                Listo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** El ticket digital en su propia ventana, para un pedido que ya se cobró. */
export function DigitalTicketDialog({ order, onDone }: { order: Order; onDone: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  return (
    <dialog
      ref={dialog}
      onClose={() => afterDialogExit(onDone)}
      className="m-auto w-[calc(100%-2rem)] max-w-2xl rounded-card bg-white p-0 shadow-xl"
    >
      <DigitalTicketPanel order={order} onClose={() => dialog.current?.close()} />
    </dialog>
  )
}
