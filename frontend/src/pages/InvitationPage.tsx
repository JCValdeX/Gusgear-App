import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router'
import { api, ROLE_NAMES, type InvitationPreview, type Me } from '../api.ts'
import { switchSession } from '../session.ts'
import { Button, ErrorNote, Input, Loading, Welcome } from '../ui.tsx'

export function InvitationPage() {
  const token = useLocation().hash.slice(1)
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const preview = useQuery({
    queryKey: ['invitation', token],
    queryFn: () => api<InvitationPreview>('POST', '/invitations/preview', { token }),
    enabled: token !== '',
    // Al aceptarla deja de existir; volver a consultarla mostraría un error falso.
    staleTime: Infinity,
  })
  const accept = useMutation({
    mutationFn: (form: FormData) =>
      api<Me>('POST', '/invitations/accept', {
        token,
        password: form.get('password'),
        name: form.get('name') ?? undefined,
      }),
    onSuccess: (me) => {
      // Por si había otra cuenta abierta en este navegador.
      switchSession(queryClient, me)
      void navigate(`/negocios/${preview.data?.business_id}`, { replace: true })
    },
  })

  if (token === '' || preview.error) {
    return (
      <Welcome title="No pudimos abrir la invitación">
        <ErrorNote
          error={preview.error ?? new Error('El enlace está incompleto. Pide uno nuevo')}
        />
      </Welcome>
    )
  }
  if (!preview.data) return <Loading shape="form" />

  const { business_name, email, name, role, has_account } = preview.data
  return (
    <Welcome title={`Únete a ${business_name}`}>
      <p className="text-stone-700">
        Vas a entrar como <strong>{ROLE_NAMES[role].toLowerCase()}</strong>.{' '}
        {has_account
          ? 'Ya tienes cuenta: confirma con tu contraseña.'
          : 'Crea tu cuenta para continuar.'}
      </p>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          accept.mutate(new FormData(event.currentTarget))
        }}
      >
        <Input label="Correo" type="email" value={email} readOnly autoComplete="username" />
        {!has_account && (
          <Input
            label="Tu nombre"
            name="name"
            defaultValue={name}
            autoComplete="name"
            maxLength={100}
            required
          />
        )}
        <Input
          label="Contraseña"
          name="password"
          type="password"
          hint={has_account ? undefined : 'Mínimo 10 caracteres'}
          minLength={has_account ? undefined : 10}
          maxLength={128}
          autoComplete={has_account ? 'current-password' : 'new-password'}
          required
        />
        <ErrorNote error={accept.error} />
        <Button type="submit" className="w-full" disabled={accept.isPending}>
          {accept.isPending ? 'Entrando…' : 'Unirme'}
        </Button>
      </form>
    </Welcome>
  )
}
