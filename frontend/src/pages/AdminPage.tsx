import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type AdminBusiness, type CreatedInvitation } from '../api.ts'
import { ME_KEY } from '../session.ts'
import {
  Button,
  Card,
  ErrorNote,
  formatDate,
  Input,
  InviteLink,
  isExpired,
  Loading,
} from '../ui.tsx'

export const ADMIN_KEY = ['admin', 'businesses']

export function AdminPage() {
  const businesses = useQuery({
    queryKey: ADMIN_KEY,
    queryFn: () => api<AdminBusiness[]>('GET', '/admin/businesses'),
  })
  return (
    <>
      <NewBusinessCard />
      <h1 className="text-xl font-semibold">Negocios</h1>
      <ErrorNote error={businesses.error} />
      {businesses.isPending && <Loading />}
      {businesses.data?.length === 0 && (
        <p className="text-stone-700">Todavía no hay negocios. Agrega el primero arriba.</p>
      )}
      {businesses.data?.map((business) => (
        <BusinessCard key={business.id} business={business} />
      ))}
    </>
  )
}

function NewBusinessCard() {
  const queryClient = useQueryClient()
  const create = useMutation({
    mutationFn: (form: FormData) =>
      api<{ business: AdminBusiness; invitation: CreatedInvitation }>('POST', '/admin/businesses', {
        name: form.get('name'),
        owner_email: form.get('owner_email'),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ADMIN_KEY }),
  })
  return (
    <Card title="Agregar un negocio">
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          const form = event.currentTarget
          create.mutate(new FormData(form), { onSuccess: () => form.reset() })
        }}
      >
        <Input label="Nombre del negocio" name="name" maxLength={100} autoComplete="off" required />
        <Input
          label="Correo del dueño"
          name="owner_email"
          type="email"
          autoComplete="off"
          required
        />
        <ErrorNote error={create.error} />
        <Button type="submit" disabled={create.isPending}>
          Agregar negocio
        </Button>
        {create.data && (
          <InviteLink key={create.data.invitation.id} invitation={create.data.invitation} />
        )}
      </form>
    </Card>
  )
}

function BusinessCard({ business }: { business: AdminBusiness }) {
  const queryClient = useQueryClient()
  const refresh = () => queryClient.invalidateQueries({ queryKey: ADMIN_KEY })
  const setActive = useMutation({
    mutationFn: (is_active: boolean) =>
      api('PATCH', `/admin/businesses/${business.id}`, { is_active }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ME_KEY })
      return refresh()
    },
  })
  const renew = useMutation({
    mutationFn: (email: string) =>
      api<CreatedInvitation>('POST', `/admin/businesses/${business.id}/invitations`, { email }),
    onSuccess: refresh,
  })

  return (
    <Card>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-48 flex-1">
          <h2 className="font-semibold wrap-break-word">
            {business.name}
            {!business.is_active && (
              <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-sm font-medium text-amber-900">
                Suspendido
              </span>
            )}
          </h2>
          <ul className="mt-1 space-y-1 text-sm text-stone-600">
            {business.owners.map((owner) => (
              <li key={owner.user_id} className="break-all">
                {owner.name} · {owner.email}
              </li>
            ))}
          </ul>
        </div>
        <Button
          look={business.is_active ? 'danger' : 'secondary'}
          disabled={setActive.isPending}
          onClick={() => setActive.mutate(!business.is_active)}
        >
          {business.is_active ? 'Suspender' : 'Reactivar'}
        </Button>
      </div>
      {business.pending_owner_invitations.map((invitation) => (
        <div key={invitation.id} className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <p className="min-w-48 flex-1 break-all text-stone-600">
            Invitación a {invitation.email} {isExpired(invitation.expires_at) ? 'venció' : 'vence'}{' '}
            el {formatDate(invitation.expires_at)}
          </p>
          <Button
            look="secondary"
            disabled={renew.isPending}
            onClick={() => renew.mutate(invitation.email)}
          >
            Crear enlace nuevo
          </Button>
        </div>
      ))}
      <div className="mt-3 space-y-3 empty:hidden">
        <ErrorNote error={setActive.error ?? renew.error} />
        {renew.data && <InviteLink key={renew.data.id} invitation={renew.data} />}
      </div>
    </Card>
  )
}
