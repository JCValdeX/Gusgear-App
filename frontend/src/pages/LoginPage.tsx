import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, type Me } from '../api.ts'
import { switchSession } from '../session.ts'
import { Button, ErrorNote, Input, Welcome } from '../ui.tsx'

export function LoginPage() {
  const queryClient = useQueryClient()
  const login = useMutation({
    mutationFn: (form: FormData) =>
      api<Me>('POST', '/auth/login', {
        email: form.get('email'),
        password: form.get('password'),
      }),
    onSuccess: (me) => switchSession(queryClient, me),
  })

  return (
    <Welcome title="Inicia sesión">
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          login.mutate(new FormData(event.currentTarget))
        }}
      >
        <Input label="Correo" name="email" type="email" autoComplete="username" required />
        <Input
          label="Contraseña"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <ErrorNote error={login.error} />
        <Button type="submit" className="w-full" disabled={login.isPending}>
          {login.isPending ? 'Entrando…' : 'Entrar'}
        </Button>
      </form>
      <p className="text-sm text-stone-600">
        ¿No tienes cuenta? Pide una invitación al dueño del negocio.
      </p>
    </Welcome>
  )
}
