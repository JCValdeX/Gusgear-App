import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import {
  api,
  ROLE_NAMES,
  type CreatedInvitation,
  type Invitation,
  type Me,
  type Member,
  type Role,
} from '../api.ts'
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
  Select,
} from '../ui.tsx'
import { businessKey, useBusiness } from './BusinessPage.tsx'

export function TeamPage({ me }: { me: Me }) {
  const business = useBusiness()
  const base = `/businesses/${business.id}`
  const members = useQuery({
    queryKey: [...businessKey(business.id), 'members'],
    queryFn: () => api<Member[]>('GET', `${base}/members`),
  })
  const invitations = useQuery({
    queryKey: [...businessKey(business.id), 'invitations'],
    queryFn: () => api<Invitation[]>('GET', `${base}/invitations`),
  })

  const loadError = members.error ?? invitations.error
  if (loadError) return <ErrorNote error={loadError} />
  if (!members.data || !invitations.data) return <Loading />
  return (
    <>
      <Card title="Equipo">
        <ul className="divide-y divide-stone-200">
          {members.data.map((member) => (
            <MemberRow
              key={member.user_id}
              member={member}
              base={base}
              isMe={member.user_id === me.id}
            />
          ))}
        </ul>
      </Card>
      <InviteCard base={base} />
      {invitations.data.length > 0 && (
        <Card title="Invitaciones pendientes">
          <ul className="divide-y divide-stone-200">
            {invitations.data.map((invitation) => (
              <InvitationRow key={invitation.id} invitation={invitation} base={base} />
            ))}
          </ul>
        </Card>
      )}
    </>
  )
}

function MemberRow({ member, base, isMe }: { member: Member; base: string; isMe: boolean }) {
  const [confirming, setConfirming] = useState(false)
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const business = useBusiness()
  const refresh = () => {
    // Quien cambia su propio rol también cambia lo que puede ver.
    if (isMe) void queryClient.invalidateQueries({ queryKey: ME_KEY })
    return queryClient.invalidateQueries({ queryKey: businessKey(business.id) })
  }
  const changeRole = useMutation({
    mutationFn: (role: Role) => api('PUT', `${base}/members/${member.user_id}`, { role }),
    onSettled: refresh,
  })
  const remove = useMutation({
    mutationFn: () => api('DELETE', `${base}/members/${member.user_id}`),
    onSuccess: async () => {
      if (!isMe) return
      await queryClient.invalidateQueries({ queryKey: ME_KEY })
      void navigate('/', { replace: true })
    },
    onSettled: refresh,
  })
  const busy = changeRole.isPending || remove.isPending

  return (
    <li className="space-y-3 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1">
          <p className="font-medium wrap-break-word">
            {member.name}
            {isMe && ' (tú)'}
          </p>
          <p className="text-sm break-all text-stone-600">{member.email}</p>
        </div>
        <Select
          label="Rol"
          value={member.role}
          disabled={busy}
          onChange={(event) => changeRole.mutate(event.target.value as Role)}
        >
          <RoleOptions />
        </Select>
        {!confirming && (
          <Button look="danger" onClick={() => setConfirming(true)} disabled={busy}>
            Quitar
          </Button>
        )}
      </div>
      {confirming && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-red-50 p-3">
          <p className="min-w-48 flex-1 text-sm">
            {isMe ? 'Perderás el acceso a este negocio.' : `${member.name} perderá el acceso.`}
          </p>
          <Button look="secondary" onClick={() => setConfirming(false)}>
            Cancelar
          </Button>
          <Button look="danger" onClick={() => remove.mutate()} disabled={busy}>
            Sí, quitar
          </Button>
        </div>
      )}
      <ErrorNote error={changeRole.error ?? remove.error} />
    </li>
  )
}

function InviteCard({ base }: { base: string }) {
  const queryClient = useQueryClient()
  const business = useBusiness()
  const invite = useMutation({
    mutationFn: (form: FormData) =>
      api<CreatedInvitation>('POST', `${base}/invitations`, {
        email: form.get('email'),
        role: form.get('role'),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: businessKey(business.id) }),
  })
  return (
    <Card title="Invitar a alguien">
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          const form = event.currentTarget
          invite.mutate(new FormData(form), { onSuccess: () => form.reset() })
        }}
      >
        <Input label="Correo" name="email" type="email" autoComplete="off" required />
        <Select label="Rol" name="role" defaultValue="cashier">
          <RoleOptions />
        </Select>
        <ErrorNote error={invite.error} />
        <Button type="submit" disabled={invite.isPending}>
          Crear invitación
        </Button>
        {invite.data && <InviteLink key={invite.data.id} invitation={invite.data} />}
      </form>
    </Card>
  )
}

function InvitationRow({ invitation, base }: { invitation: Invitation; base: string }) {
  const queryClient = useQueryClient()
  const business = useBusiness()
  const cancel = useMutation({
    mutationFn: () => api('DELETE', `${base}/invitations/${invitation.id}`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: businessKey(business.id) }),
  })
  return (
    <li className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-48 flex-1">
        <p className="break-all">{invitation.email}</p>
        <p className="text-sm text-stone-600">
          {ROLE_NAMES[invitation.role]} · {isExpired(invitation.expires_at) ? 'venció' : 'vence'} el{' '}
          {formatDate(invitation.expires_at)}
        </p>
      </div>
      <Button look="danger" onClick={() => cancel.mutate()} disabled={cancel.isPending}>
        Cancelar invitación
      </Button>
      <ErrorNote error={cancel.error} />
    </li>
  )
}

function RoleOptions() {
  return Object.entries(ROLE_NAMES).map(([role, name]) => (
    <option key={role} value={role}>
      {name}
    </option>
  ))
}
