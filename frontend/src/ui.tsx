import { useId, useState, type ComponentProps, type ReactNode } from 'react'
import type { CreatedInvitation } from './api.ts'

const FIELD =
  'mt-1 block w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-base ' +
  'focus:outline-2 focus:outline-offset-1 focus:outline-emerald-700 read-only:bg-stone-100'

const BUTTON_STYLES = {
  primary: 'bg-emerald-700 text-white hover:bg-emerald-800',
  secondary: 'border border-stone-300 bg-white hover:bg-stone-100',
  danger: 'text-red-700 hover:bg-red-50',
}

export function Button({
  look = 'primary',
  className = '',
  ...props
}: ComponentProps<'button'> & { look?: keyof typeof BUTTON_STYLES }) {
  return (
    <button
      type="button"
      className={`min-h-11 rounded-lg px-4 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:opacity-60 ${BUTTON_STYLES[look]} ${className}`}
      {...props}
    />
  )
}

export function Input({
  label,
  hint,
  ...props
}: ComponentProps<'input'> & { label: string; hint?: string }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input id={id} aria-describedby={hint && `${id}-hint`} className={FIELD} {...props} />
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-sm text-stone-600">
          {hint}
        </p>
      )}
    </div>
  )
}

export function Select({ label, ...props }: ComponentProps<'select'> & { label: string }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <select className={FIELD} {...props} />
    </label>
  )
}

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-stone-200 bg-white p-5">
      {title && <h2 className="mb-4 text-lg font-semibold">{title}</h2>}
      {children}
    </section>
  )
}

export function ErrorNote({ error }: { error: Error | null }) {
  if (!error) return null
  return (
    <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
      {error.message}
    </p>
  )
}

export function Loading() {
  return <p className="p-6 text-center text-stone-600">Cargando…</p>
}

/** Pantalla centrada para entrar a la app. */
export function Welcome({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-5 p-5">
      <div>
        <p className="font-semibold text-emerald-800">GusgearApp</p>
        <h1 className="mt-1 text-2xl font-semibold text-balance">{title}</h1>
      </div>
      {children}
    </main>
  )
}

export function InviteLink({ invitation }: { invitation: CreatedInvitation }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="space-y-3 rounded-lg bg-emerald-50 p-4">
      <p className="text-sm">
        Manda este enlace a <strong className="break-all">{invitation.email}</strong>. Sirve una
        sola vez, vence el {formatDate(invitation.expires_at)} y no se vuelve a mostrar.
      </p>
      <Input
        label="Enlace de invitación"
        readOnly
        value={invitation.invite_url}
        onFocus={(event) => event.target.select()}
      />
      <Button
        look="secondary"
        onClick={() =>
          navigator.clipboard.writeText(invitation.invite_url).then(
            () => setCopied(true),
            // Sin permiso para copiar, el enlace sigue visible para copiarlo a mano.
            () => setCopied(false),
          )
        }
      >
        {copied ? 'Enlace copiado' : 'Copiar enlace'}
      </Button>
    </div>
  )
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })
}

export function isExpired(iso: string) {
  return new Date(iso) <= new Date()
}
