import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, ApiError, type Me } from '../api.ts'
import { switchSession } from '../session.ts'
import { Button, Input, Logo } from '../ui.tsx'

export function LoginPage() {
  const queryClient = useQueryClient()
  const [showPassword, setShowPassword] = useState(false)
  // Para llevarlo ya escrito a "¿Olvidaste tu contraseña?".
  const [email, setEmail] = useState('')
  const login = useMutation({
    mutationFn: (form: FormData) =>
      api<Me>('POST', '/auth/login', {
        email: form.get('email'),
        password: form.get('password'),
      }),
    onSuccess: (me) => switchSession(queryClient, me),
  })

  const error = login.error
  const blocked = error instanceof ApiError && error.status === 429
  const wrongPassword = error instanceof ApiError && error.status === 401
  const busy = login.isPending

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-5 py-10">
      <Leaves />
      <div className="relative w-full max-w-sm space-y-6 sm:max-w-md">
        <header className="flex flex-col items-center gap-4 text-center">
          <Logo />
          <p className="text-ink/80">Pedidos y ventas de tu negocio</p>
        </header>

        <form
          className="space-y-5 rounded-3xl border border-line bg-white p-6 sm:p-10"
          // Escribir de nuevo quita el aviso y vuelve a habilitar el botón.
          onChange={() => error && login.reset()}
          onSubmit={(event) => {
            event.preventDefault()
            login.mutate(new FormData(event.currentTarget))
          }}
        >
          {blocked ? (
            <Alert tone="warning">
              Hiciste muchos intentos. Espera unos minutos y vuelve a probar.
            </Alert>
          ) : (
            error && <Alert tone="error">{error.message}</Alert>
          )}
          <Input
            label="Correo"
            name="email"
            type="email"
            autoComplete="username"
            placeholder="tucorreo@negocio.mx"
            required
            readOnly={busy}
            aria-invalid={wrongPassword || undefined}
            onInput={(event) => setEmail(event.currentTarget.value.trim())}
          />
          <Input
            label="Contraseña"
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            placeholder="Tu contraseña"
            required
            readOnly={busy}
            aria-invalid={wrongPassword || undefined}
            end={
              <button
                type="button"
                className="grid size-11 place-items-center rounded-lg text-ink/80 hover:text-ink focus-visible:outline-2 focus-visible:outline-leaf"
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword(!showPassword)}
              >
                <EyeIcon crossed={showPassword} />
              </button>
            }
          />
          <Link
            to="/recuperar"
            state={{ email }}
            className="-mt-2 flex min-h-11 w-fit items-center text-sm font-medium text-brand underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf"
          >
            ¿Olvidaste tu contraseña?
          </Link>
          <Button
            type="submit"
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl font-semibold"
            disabled={busy || blocked}
          >
            {busy && <Spinner />}
            {busy ? 'Entrando…' : 'Entrar'}
          </Button>
        </form>

        <p className="text-center text-sm text-balance text-ink/80">
          ¿No tienes cuenta? Pide una invitación al dueño de tu negocio.
        </p>
      </div>
    </main>
  )
}

function Alert({ tone, children }: { tone: 'error' | 'warning'; children: string }) {
  const style =
    tone === 'error'
      ? 'border-red-200 bg-red-50 text-red-800'
      : 'border-amber-300 bg-amber-50 text-amber-950'
  return (
    <p role="alert" className={`flex gap-2.5 rounded-xl border px-4 py-3 text-sm ${style}`}>
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="mt-0.5 size-5 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <circle cx="12" cy="12" r="9" />
        {tone === 'error' ? <path d="M12 7.5v5M12 16.5v.01" /> : <path d="M12 7.5V12l3 2" />}
      </svg>
      {children}
    </p>
  )
}

function EyeIcon({ crossed }: { crossed: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
      {crossed && <path d="M4 4l16 16" />}
    </svg>
  )
}

function Spinner() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-5 animate-spin"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
    >
      <path d="M12 3a9 9 0 1 0 9 9" />
    </svg>
  )
}

/** Hojas decorativas en la esquina, solo en pantallas grandes. */
function Leaves() {
  return (
    <svg
      viewBox="0 0 300 260"
      aria-hidden="true"
      className="pointer-events-none absolute right-0 bottom-0 hidden w-72 md:block"
    >
      <circle cx="300" cy="260" r="190" fill="#e6eedc" />
      <circle cx="300" cy="260" r="120" fill="#dcddd5" />
      <path d="M0 150c40-30 90-35 130-10-35 35-85 45-130 10Z" fill="#e6eedc" />
    </svg>
  )
}
