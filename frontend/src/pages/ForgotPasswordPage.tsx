import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { api, type Me } from '../api.ts'
import { switchSession } from '../session.ts'
import { Button, ErrorNote, Input, Welcome } from '../ui.tsx'

// Igual que el servidor: un código por minuto.
const RESEND_SECONDS = 60

const LINK =
  'font-medium text-brand underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf'

export function ForgotPasswordPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const typedOnLogin = (useLocation().state as { email?: string } | null)?.email ?? ''
  // Correo al que ya se pidió el código; vacío mientras se escribe.
  const [email, setEmail] = useState('')
  const [codesSent, setCodesSent] = useState(0)
  const [wait, setWait] = useState(0)

  useEffect(() => {
    if (wait <= 0) return
    const timer = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  const sendCode = useMutation({
    mutationFn: (to: string) => api('POST', '/auth/forgot-password', { email: to }),
    onSuccess: (_, to) => {
      setEmail(to)
      setCodesSent((n) => n + 1)
      setWait(RESEND_SECONDS)
    },
  })
  const reset = useMutation({
    mutationFn: (form: FormData) =>
      api<Me>('POST', '/auth/reset-password', {
        email,
        code: form.get('code'),
        password: form.get('password'),
      }),
    onSuccess: (me) => {
      switchSession(queryClient, me)
      void navigate('/', { replace: true })
    },
  })

  if (!email) {
    return (
      <Welcome title="¿Olvidaste tu contraseña?">
        <p className="text-stone-700">
          Escribe el correo con el que entras. Te mandamos un código de 6 números para poner una
          contraseña nueva.
        </p>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            sendCode.mutate(String(form.get('email')).trim())
          }}
        >
          <Input
            label="Correo"
            name="email"
            type="email"
            autoComplete="username"
            placeholder="tucorreo@negocio.mx"
            defaultValue={typedOnLogin}
            required
          />
          <ErrorNote error={sendCode.error} />
          <Button type="submit" className="w-full" disabled={sendCode.isPending}>
            {sendCode.isPending ? 'Mandando…' : 'Mandarme el código'}
          </Button>
        </form>
        <Link to="/" className={`self-center text-sm ${LINK}`}>
          Volver a entrar
        </Link>
      </Welcome>
    )
  }

  return (
    <Welcome title="Pon tu contraseña nueva">
      <p className="text-stone-700">
        Si hay una cuenta con <strong className="break-all">{email}</strong>, le llegó un código de
        6 números. Revisa también la carpeta de spam.
      </p>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          reset.mutate(new FormData(event.currentTarget))
        }}
      >
        <input type="hidden" name="username" autoComplete="username" value={email} />
        <Input
          label="Código del correo"
          name="code"
          hint="Vence en 15 minutos."
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
        />
        <Input
          label="Contraseña nueva"
          name="password"
          type="password"
          hint="Mínimo 10 caracteres"
          minLength={10}
          maxLength={128}
          autoComplete="new-password"
          required
        />
        {codesSent > 1 && !sendCode.isPending && (
          <p role="status" className="animate-enter text-sm text-brand">
            Listo, te mandamos otro código. Usa el más nuevo.
          </p>
        )}
        <ErrorNote error={reset.error ?? sendCode.error} />
        <Button type="submit" className="w-full" disabled={reset.isPending}>
          {reset.isPending ? 'Guardando…' : 'Cambiar contraseña y entrar'}
        </Button>
        <Button
          look="secondary"
          className="w-full"
          disabled={sendCode.isPending || wait > 0}
          onClick={() => {
            reset.reset()
            sendCode.mutate(email)
          }}
        >
          {sendCode.isPending
            ? 'Mandando…'
            : wait > 0
              ? `Mandar otro código en ${wait} s`
              : 'Mandar otro código'}
        </Button>
      </form>
      <button
        type="button"
        className={`min-h-11 self-center text-sm ${LINK}`}
        onClick={() => {
          reset.reset()
          sendCode.reset()
          setEmail('')
          setCodesSent(0)
        }}
      >
        Usar otro correo
      </button>
    </Welcome>
  )
}
