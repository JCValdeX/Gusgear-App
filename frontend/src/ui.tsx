import { useId, useState, type ComponentProps, type ReactNode } from 'react'
import type { CreatedInvitation } from './api.ts'

const FIELD =
  'mt-1.5 block min-h-12 w-full rounded-xl border border-line bg-white px-4 py-2.5 text-base ' +
  'placeholder:text-ink/60 focus:outline-2 focus:outline-offset-1 focus:outline-leaf ' +
  'read-only:bg-sand aria-invalid:border-red-700'

const BUTTON_STYLES = {
  primary: 'bg-brand text-white hover:bg-brand-dark',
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
      className={`min-h-11 rounded-lg px-4 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf disabled:opacity-60 ${BUTTON_STYLES[look]} ${className}`}
      {...props}
    />
  )
}

export function Input({
  label,
  hint,
  end,
  ...props
}: ComponentProps<'input'> & { label: string; hint?: string; end?: ReactNode }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          aria-describedby={hint && `${id}-hint`}
          className={`${FIELD} ${end ? 'pr-12' : ''}`}
          {...props}
        />
        {end && <div className="absolute inset-y-0 right-1 flex items-center">{end}</div>}
      </div>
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
        <Logo />
        <h1 className="mt-1 text-2xl font-semibold text-balance">{title}</h1>
      </div>
      {children}
    </main>
  )
}

export function Logo({ className = '' }: { className?: string }) {
  return (
    <p className={`flex items-center gap-2 text-xl font-semibold ${className}`}>
      <img src="/logo.png" alt="" className="size-10 rounded-[22%]" />
      Gusgear
    </p>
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

const ICONS = {
  dashboard: <path d="M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z" />,
  store: (
    <path d="M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9M3.5 4h17l.5 3a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM10 20v-5h4v5" />
  ),
  flag: <path d="M5 21V4h9l1 2h5v9h-6l-1-2H5" />,
  logout: <path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" />,
  add: <path d="M12 5v14M5 12h14" />,
  check: <path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 12.5l2.7 2.5L16 9.5" />,
}

/** Íconos de línea; el texto de al lado dice qué son, así que el lector de pantalla los salta. */
export function Icon({ name, className = 'size-6' }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICONS[name]}
    </svg>
  )
}
