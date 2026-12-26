import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react'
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

/** Contraseña nueva y su repetición: el formulario no se manda hasta que coincidan. */
export function NewPasswordFields({ label = 'Contraseña' }: { label?: string }) {
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const repeatRef = useRef<HTMLInputElement>(null)
  const mismatch = repeat !== '' && repeat !== password
  useEffect(() => {
    repeatRef.current?.setCustomValidity(repeat !== password ? 'Las contraseñas no coinciden' : '')
  }, [password, repeat])
  return (
    <>
      <Input
        label={label}
        name="password"
        type="password"
        hint="Mínimo 10 caracteres"
        minLength={10}
        maxLength={128}
        autoComplete="new-password"
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <Input
        ref={repeatRef}
        label="Repite la contraseña"
        name="password_repeat"
        type="password"
        maxLength={128}
        autoComplete="new-password"
        required
        value={repeat}
        onChange={(event) => setRepeat(event.target.value)}
        aria-invalid={mismatch || undefined}
        hint={mismatch ? 'No coincide con la contraseña de arriba' : undefined}
      />
    </>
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
    <p role="alert" className="animate-enter rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
      {error.message}
    </p>
  )
}

/** Bloque gris con brillo que ocupa el lugar de algo que está cargando. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton rounded-xl ${className}`} />
}

function SkeletonCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`space-y-3 rounded-card border border-line bg-white p-5 shadow-sm ${className}`}
    >
      {children}
    </div>
  )
}

const SKELETONS = {
  // Resumen: saludo, 6 tarjetas, gráfica y dos paneles.
  dashboard: (
    <div className="space-y-6">
      <div className="space-y-2">
        <Skeleton className="h-9 w-56" />
        <Skeleton className="h-4 w-44" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <SkeletonCard key={i}>
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-8 w-36" />
            <Skeleton className="h-4 w-40" />
          </SkeletonCard>
        ))}
      </div>
      <SkeletonCard>
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-48 w-full" />
      </SkeletonCard>
    </div>
  ),
  // Tarjetas en cuadrícula: pedidos de la caja o productos del menú.
  cards: (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <SkeletonCard key={i}>
          <div className="flex justify-between gap-3">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-6 w-16 rounded-full" />
          </div>
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-11 w-full" />
        </SkeletonCard>
      ))}
    </div>
  ),
  // Lista de filas: equipo, cortes, reportes, negocios.
  list: (
    <SkeletonCard className="space-y-0 divide-y divide-line">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="flex items-center gap-4 py-4 first:pt-0 last:pb-0">
          <Skeleton className="size-11 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-9 w-20" />
        </div>
      ))}
    </SkeletonCard>
  ),
  // Formulario: un producto, un corte.
  form: (
    <SkeletonCard className="mx-auto max-w-xl space-y-5">
      <Skeleton className="h-8 w-48" />
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-12 w-full" />
        </div>
      ))}
      <Skeleton className="h-12 w-full" />
    </SkeletonCard>
  ),
}

/**
 * Lo que se ve mientras algo carga: un esqueleto con la forma de la pantalla.
 * Aparece solo si la carga tarda más de 200 ms, para no parpadear cuando es rápida.
 */
export function Loading({ shape = 'list' }: { shape?: keyof typeof SKELETONS }) {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setShow(true), 200)
    return () => clearTimeout(timer)
  }, [])
  return (
    <div role="status" aria-busy="true" className={show ? 'animate-enter' : ''}>
      <span className="sr-only">Cargando…</span>
      {show && SKELETONS[shape]}
    </div>
  )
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
      {invitation.email_sent ? (
        <p className="text-sm">
          Le mandamos un correo a <strong className="break-all">{invitation.email}</strong> con el
          enlace. Si no le llega, pídele que revise su carpeta de spam o mándale este enlace por
          WhatsApp. Sirve una sola vez y vence el {formatDate(invitation.expires_at)}.
        </p>
      ) : (
        <p className="text-sm">
          No pudimos mandar el correo. Manda este enlace a{' '}
          <strong className="break-all">{invitation.email}</strong> por WhatsApp o correo. Sirve una
          sola vez, vence el {formatDate(invitation.expires_at)} y no se vuelve a mostrar.
        </p>
      )}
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
  done: <path d="m5 12.5 4.5 4.5L19 7" />,
  register: (
    <path d="M4 20h16M5 20l1-8h12l1 8M8 12V8h8v4M7 4h10v4H7zM9 16h.01M12 16h.01M15 16h.01" />
  ),
  menu: (
    <path d="M3 2v7a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6a2 2 0 0 0 2 2h3Zm0 0v7" />
  ),
  photo: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
    </>
  ),
  settings: (
    <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
  ),
  search: <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4" />,
  upload: <path d="M14 3H6v18h12V7l-4-4ZM14 3v4h4M12 17v-6M9 14l3-3 3 3" />,
  camera: (
    <>
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z" />
      <circle cx="12" cy="13" r="3" />
    </>
  ),
  // folder, sun y tag vienen de Lucide (licencia ISC).
  folder: (
    <path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" />
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </>
  ),
  tag: (
    <>
      <path d="M12.59 2.59A2 2 0 0 0 11.17 2H4a2 2 0 0 0-2 2v7.17a2 2 0 0 0 .59 1.42l8.7 8.7a2.43 2.43 0 0 0 3.42 0l6.58-6.58a2.43 2.43 0 0 0 0-3.42Z" />
      <circle cx="7.5" cy="7.5" r="1" />
    </>
  ),
  notes: <path d="M4 6h12M4 12h8M4 18h5M14 20l.6-2.6 5-5a1.4 1.4 0 0 1 2 2l-5 5L14 20Z" />,
  // Íconos de la caja, basados en Lucide (licencia ISC).
  lock: (
    <>
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </>
  ),
  unlock: (
    <>
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 9.9-1" />
    </>
  ),
  history: <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5M12 7v5l4 2" />,
  timer: (
    <>
      <circle cx="12" cy="14" r="8" />
      <path d="M10 2h4M12 14l3-3" />
    </>
  ),
  cash: (
    <>
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <circle cx="12" cy="12" r="2" />
      <path d="M6 12h.01M18 12h.01" />
    </>
  ),
  card: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
    </>
  ),
  bank: <path d="M3 22h18M6 18v-7M10 18v-7M14 18v-7M18 18v-7M12 2l8 5H4Z" />,
  close: <path d="M18 6 6 18M6 6l12 12" />,
  forward: <path d="M5 12h14M13 6l6 6-6 6" />,
  qr: (
    <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2zM16 16h2v2h-2z" />
  ),
  copy: <path d="M9 9h11v11H9zM5 15H4V4h11v1" />,
  whatsapp: (
    <path d="M3.5 20.5 5 16a8.5 8.5 0 1 1 3 3zM9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.5-2-1-1 1c-1-.5-2-1.5-2.5-2.5l1-1-1-2z" />
  ),
  print: (
    <path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z" />
  ),
  receipt: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h4" />,
  minus: <path d="M5 12h14" />,
  trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  back: <path d="M19 12H5M11 6l-6 6 6 6" />,
  chevron: <path d="m9 6 6 6-6 6" />,
  clock: <path d="M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2" />,
  // save, userPlus y send vienen de Lucide (licencia ISC).
  save: (
    <>
      <path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
      <path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7M7 3v4a1 1 0 0 0 1 1h7" />
    </>
  ),
  userPlus: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M19 8v6M22 11h-6" />
    </>
  ),
  send: (
    <>
      <path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.112z" />
      <path d="m21.854 2.147-10.94 10.939" />
    </>
  ),
  up: <path d="m6 15 6-6 6 6" />,
  down: <path d="m6 9 6 6 6-6" />,
}

/** Íconos de línea; el texto de al lado dice qué son, así que el lector de pantalla los salta. */
export type IconName = keyof typeof ICONS

export function Icon({ name, className = 'size-6' }: { name: IconName; className?: string }) {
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

export function formatMoney(cents: number, currency: string) {
  return (cents / 100).toLocaleString('es-MX', { style: 'currency', currency })
}

/**
 * Confirmación para lo que no se puede deshacer, con el mismo diseño en toda la app
 * (en lugar de la ventana gris del navegador). Escape o "No" la cierran sin hacer nada.
 */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel = 'No, regresar',
  busy = false,
  onConfirm,
  onCancel,
}: {
  title: string
  message?: ReactNode
  confirmLabel: string
  cancelLabel?: string
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  return (
    <dialog
      ref={dialog}
      onClose={() => afterDialogExit(onCancel)}
      aria-labelledby="confirm-title"
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-card bg-white p-0 shadow-xl"
    >
      <div className="space-y-5 p-6">
        <div className="space-y-2">
          <h2 id="confirm-title" className="font-display text-xl font-semibold text-balance">
            {title}
          </h2>
          {message && <p className="text-sm text-pretty text-muted">{message}</p>}
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            autoFocus
            onClick={() => dialog.current?.close()}
            className="min-h-11 rounded-xl border border-line bg-white px-4 font-medium hover:bg-sand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="min-h-11 rounded-xl bg-red-700 px-4 font-semibold text-white hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf disabled:opacity-60"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  )
}

/** Lo que tarda una ventana en irse (ver dialog en index.css): se quita después de animarse. */
const DIALOG_EXIT_MS = 200

/** Llama a `done` cuando la ventana ya terminó de irse, para que se vea su salida. */
export function afterDialogExit(done: () => void) {
  setTimeout(done, DIALOG_EXIT_MS)
}

/**
 * Píldora que se desliza detrás de la opción elegida de unas pestañas o un selector.
 * Se pone dentro del contenedor (que debe ser `relative`); busca la opción marcada con
 * aria-selected o aria-pressed y se mueve hasta ella. `value` es la opción elegida.
 */
function SlidingPill({ value, className }: { value: unknown; className: string }) {
  const pill = useRef<HTMLSpanElement>(null)
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  // La primera vez aparece en su lugar; desde ahí se desliza.
  const [ready, setReady] = useState(false)

  useLayoutEffect(() => {
    const parent = pill.current?.parentElement
    if (!parent) return
    const measure = () => {
      const chosen = parent.querySelector<HTMLElement>(
        '[aria-selected="true"], [aria-pressed="true"]',
      )
      setBox(
        chosen && {
          x: chosen.offsetLeft,
          y: chosen.offsetTop,
          w: chosen.offsetWidth,
          h: chosen.offsetHeight,
        },
      )
    }
    measure()
    // Si cambia el tamaño (otra pantalla, se carga un número), se vuelve a medir.
    const observer = new ResizeObserver(measure)
    observer.observe(parent)
    for (const option of parent.children) if (option !== pill.current) observer.observe(option)
    const frame = requestAnimationFrame(() => setReady(true))
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [value])

  return (
    <span
      ref={pill}
      aria-hidden="true"
      className={`absolute top-0 left-0 ${ready ? 'pill' : ''} ${box ? '' : 'hidden'} ${className}`}
      style={
        box
          ? { transform: `translate(${box.x}px, ${box.y}px)`, width: box.w, height: box.h }
          : undefined
      }
    />
  )
}

/** Pestañas para filtrar una lista, con cuántos hay en cada una. */
export function FilterTabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  showCounts = true,
}: {
  label: string
  tabs: { id: T; label: string; count: number }[]
  value: T
  onChange: (id: T) => void
  /** Falso mientras cargan, para no mostrar ceros que no son ciertos. */
  showCounts?: boolean
}) {
  return (
    <div role="tablist" aria-label={label} className="relative flex flex-wrap gap-2">
      <SlidingPill value={value} className="rounded-full bg-brand" />
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={value === tab.id}
          onClick={() => onChange(tab.id)}
          className={`relative flex min-h-11 items-center gap-2 rounded-full border px-4 font-medium ${
            value === tab.id
              ? 'border-transparent text-white'
              : 'border-line bg-white hover:bg-sand'
          }`}
        >
          {tab.label}
          {showCounts && (
            <span
              className={`grid min-w-6 place-items-center rounded-full px-1.5 text-xs tabular-nums ${
                value === tab.id ? 'bg-white text-brand' : 'bg-sand text-muted'
              }`}
            >
              {tab.count}
            </span>
          )}
        </button>
      ))}
    </div>
  )
}

/** Selector "Este mes / Mes pasado". `monthsAgo` es 0 o 1. */
export function MonthToggle({
  monthsAgo,
  onChange,
}: {
  monthsAgo: number
  onChange: (monthsAgo: number) => void
}) {
  return (
    <div
      className="relative flex rounded-xl border border-line bg-sand p-1"
      role="group"
      aria-label="Mes"
    >
      <SlidingPill value={monthsAgo} className="rounded-lg bg-white shadow-sm" />
      {['Este mes', 'Mes pasado'].map((label, index) => (
        <button
          key={label}
          type="button"
          aria-pressed={monthsAgo === index}
          onClick={() => onChange(index)}
          className={`relative min-h-11 rounded-lg px-4 text-sm font-medium ${
            monthsAgo === index ? 'text-ink' : 'text-muted hover:text-ink'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
