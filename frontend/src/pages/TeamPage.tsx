import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Link, Navigate } from 'react-router'
import {
  api,
  ROLE_NAMES,
  type CreatedInvitation,
  type Invitation,
  type Me,
  type Member,
  type Role,
} from '../api.ts'
import { ErrorNote, Icon, Input, InviteLink, isExpired, Loading } from '../ui.tsx'
import { businessKey, useBusiness } from './BusinessPage.tsx'
import { SECONDARY_LINK } from './MenuPage.tsx'

export const PRIMARY_BUTTON =
  'press inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand px-6 font-semibold text-white hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf disabled:opacity-60'
const SMALL_BUTTON =
  'press inline-flex min-h-11 items-center justify-center rounded-xl border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf disabled:opacity-60'
const SECONDARY_SMALL = `${SMALL_BUTTON} border-line bg-white hover:bg-sand`
const DANGER_SMALL = `${SMALL_BUTTON} border-red-200 bg-white text-red-700 hover:bg-red-50`

const ROLE_DESCRIPTIONS: Record<Role, string> = {
  owner: 'Puede hacer todo, incluso cambiar estos ajustes y administrar el equipo.',
  manager: 'Puede usar la caja, editar productos del menú y ver el resumen de ventas.',
  cashier: 'Puede abrir caja, tomar pedidos y cobrar. No ve ganancias ni edita el menú.',
}

const ROLE_PILLS: Record<Role, string> = {
  owner: 'bg-brand-soft text-brand',
  manager: 'bg-amber-50 text-amber-900',
  cashier: 'bg-sand text-ink',
}

function initials(text: string) {
  return text
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('')
}

function sentAgo(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  if (days <= 0) return 'Enviada hoy'
  if (days === 1) return 'Enviada ayer'
  return `Enviada hace ${days} días`
}

function useTeamBase() {
  const business = useBusiness()
  return { business, base: `/businesses/${business.id}` }
}

/** Tarjeta blanca de Ajustes, con título y subtítulo. */
export function SettingsCard({
  title,
  subtitle,
  action,
  children,
}: {
  title: string
  subtitle?: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="space-y-5 rounded-card border border-line bg-white p-5 shadow-sm sm:p-7">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold">{title}</h2>
          {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

function RolePill({ role }: { role: Role }) {
  return (
    <span className={`rounded-full px-3 py-1 text-sm font-medium ${ROLE_PILLS[role]}`}>
      {ROLE_NAMES[role]}
    </span>
  )
}

/** Opciones de rol como tarjetas grandes con su explicación. */
function RoleChoice({
  roles,
  value,
  onChange,
  name,
}: {
  roles: Role[]
  value: Role
  onChange: (role: Role) => void
  name: string
}) {
  return (
    <div className="space-y-3">
      {roles.map((role) => (
        <label
          key={role}
          className={`flex cursor-pointer items-start gap-4 rounded-card border-2 p-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-leaf ${
            value === role ? 'border-brand bg-brand-soft' : 'border-line bg-white hover:bg-sand/60'
          }`}
        >
          <input
            type="radio"
            name={name}
            value={role}
            checked={value === role}
            onChange={() => onChange(role)}
            className="mt-1 size-5 accent-brand"
          />
          <span>
            <span className={`block font-semibold ${value === role ? 'text-brand' : ''}`}>
              {ROLE_NAMES[role]}
            </span>
            <span className="mt-0.5 block text-sm text-muted">{ROLE_DESCRIPTIONS[role]}</span>
          </span>
        </label>
      ))}
    </div>
  )
}

/** Equipo y cajeros, más las invitaciones pendientes. Va dentro de Ajustes. */
export function TeamSection({ me }: { me: Me }) {
  const { business, base } = useTeamBase()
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
  if (!members.data || !invitations.data) return <Loading shape="list" />
  const pending = invitations.data.length
  return (
    <>
      <SettingsCard
        title="Equipo y cajeros"
        subtitle={`Personas con acceso a ${business.name}.`}
        action={
          <Link to="invitar" className={PRIMARY_BUTTON}>
            <Icon name="userPlus" className="size-5" />
            Invitar persona
          </Link>
        }
      >
        <ul className="divide-y divide-line border-t border-line">
          {members.data.map((member) => (
            <MemberRow key={member.user_id} member={member} isMe={member.user_id === me.id} />
          ))}
        </ul>
      </SettingsCard>
      {pending > 0 && (
        <SettingsCard
          title="Invitaciones pendientes"
          action={
            <span className="rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-amber-900">
              {pending} {pending === 1 ? 'pendiente' : 'pendientes'}
            </span>
          }
        >
          <ul className="divide-y divide-line border-t border-line">
            {invitations.data.map((invitation) => (
              <InvitationRow key={invitation.id} invitation={invitation} />
            ))}
          </ul>
        </SettingsCard>
      )}
    </>
  )
}

function MemberRow({ member, isMe }: { member: Member; isMe: boolean }) {
  const { business, base } = useTeamBase()
  const [mode, setMode] = useState<'idle' | 'role' | 'remove'>('idle')
  const [role, setRole] = useState(member.role)
  const queryClient = useQueryClient()
  const refresh = () => queryClient.invalidateQueries({ queryKey: businessKey(business.id) })
  const changeRole = useMutation({
    mutationFn: () => api('PUT', `${base}/members/${member.user_id}`, { role }),
    onSuccess: () => setMode('idle'),
    onSettled: refresh,
  })
  const remove = useMutation({
    mutationFn: () => api('DELETE', `${base}/members/${member.user_id}`),
    onSettled: refresh,
  })
  const busy = changeRole.isPending || remove.isPending

  return (
    <li className="space-y-4 py-4 last:pb-0">
      <div className="flex flex-wrap items-center gap-3 sm:gap-4">
        <span
          aria-hidden="true"
          className={`flex size-12 shrink-0 items-center justify-center rounded-full font-semibold ${
            member.role === 'owner' ? 'bg-brand-soft text-brand' : 'bg-sand text-ink'
          }`}
        >
          {initials(member.name)}
        </span>
        <div className="min-w-40 flex-1">
          <p className="font-semibold wrap-break-word">{member.name}</p>
          <p className="text-sm break-all text-muted">{member.email}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RolePill role={member.role} />
          {isMe ? (
            <span className="px-2 text-sm text-muted">Tú</span>
          ) : (
            mode === 'idle' && (
              <>
                <button type="button" className={SECONDARY_SMALL} onClick={() => setMode('role')}>
                  Cambiar rol
                </button>
                <button type="button" className={DANGER_SMALL} onClick={() => setMode('remove')}>
                  Quitar
                </button>
              </>
            )
          )}
        </div>
      </div>

      {mode === 'role' && (
        <div className="space-y-4 rounded-card bg-sand/60 p-4">
          <p className="font-medium">¿Qué puede hacer {member.name.split(' ')[0]}?</p>
          <RoleChoice
            name={`role-${member.user_id}`}
            roles={['cashier', 'manager', 'owner']}
            value={role}
            onChange={setRole}
          />
          <ErrorNote error={changeRole.error} />
          <div className="flex flex-wrap justify-end gap-3">
            <button
              type="button"
              className={SECONDARY_SMALL}
              onClick={() => {
                setRole(member.role)
                changeRole.reset()
                setMode('idle')
              }}
            >
              Cancelar
            </button>
            <button
              type="button"
              className={`${SMALL_BUTTON} border-brand bg-brand text-white hover:bg-brand-dark`}
              disabled={busy || role === member.role}
              onClick={() => changeRole.mutate()}
            >
              Guardar rol
            </button>
          </div>
        </div>
      )}

      {mode === 'remove' && (
        <div className="flex flex-wrap items-center gap-3 rounded-card bg-red-50 p-4">
          <p className="min-w-48 flex-1 text-sm">
            {member.name} ya no podrá entrar a {business.name}.
          </p>
          <button type="button" className={SECONDARY_SMALL} onClick={() => setMode('idle')}>
            Cancelar
          </button>
          <button
            type="button"
            className={`${SMALL_BUTTON} border-red-700 bg-red-700 text-white hover:bg-red-800`}
            disabled={busy}
            onClick={() => remove.mutate()}
          >
            Sí, quitar
          </button>
          <div className="basis-full">
            <ErrorNote error={remove.error} />
          </div>
        </div>
      )}
    </li>
  )
}

function InvitationRow({ invitation }: { invitation: Invitation }) {
  const { business, base } = useTeamBase()
  const queryClient = useQueryClient()
  const refresh = () => queryClient.invalidateQueries({ queryKey: businessKey(business.id) })
  // "Reenviar" crea un enlace nuevo; el anterior deja de servir.
  const resend = useMutation({
    mutationFn: () =>
      api<CreatedInvitation>('POST', `${base}/invitations`, {
        email: invitation.email,
        role: invitation.role,
        name: invitation.name,
      }),
  })
  const cancel = useMutation({
    mutationFn: () => api('DELETE', `${base}/invitations/${invitation.id}`),
    onSettled: refresh,
  })
  const expired = isExpired(invitation.expires_at)

  return (
    <li className="space-y-4 py-4 last:pb-0">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-48 flex-1">
          <p className="font-semibold break-all">{invitation.name || invitation.email}</p>
          <p className="text-sm text-muted">
            {invitation.name && <span className="break-all">{invitation.email} · </span>}
            Rol: {ROLE_NAMES[invitation.role]} ·{' '}
            {expired ? (
              <span className="font-medium text-red-800">Venció, reenvíala</span>
            ) : (
              sentAgo(invitation.created_at)
            )}
          </p>
        </div>
        <button
          type="button"
          className={SECONDARY_SMALL}
          disabled={resend.isPending}
          onClick={() => resend.mutate()}
        >
          Reenviar
        </button>
        <button
          type="button"
          className={DANGER_SMALL}
          disabled={cancel.isPending}
          onClick={() => cancel.mutate()}
        >
          Cancelar
        </button>
      </div>
      <ErrorNote error={resend.error ?? cancel.error} />
      {resend.data && <InviteLink key={resend.data.id} invitation={resend.data} />}
    </li>
  )
}

/** Invitar persona: correo, nombre y qué puede hacer. Al terminar muestra el enlace. */
export function InvitePage() {
  const { business, base } = useTeamBase()
  const queryClient = useQueryClient()
  const [role, setRole] = useState<Role>('cashier')
  const invite = useMutation({
    mutationFn: (form: FormData) =>
      api<CreatedInvitation>('POST', `${base}/invitations`, {
        email: form.get('email'),
        name: form.get('name'),
        role,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: businessKey(business.id) }),
  })

  if (business.role !== 'owner') return <Navigate to="../.." relative="path" replace />
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <div className="flex flex-wrap items-center gap-3">
          <Link to=".." relative="path" className={SECONDARY_LINK}>
            <Icon name="back" className="size-5" />
            Ajustes
          </Link>
          <h1 className="font-display text-[28px] leading-tight font-bold lg:text-4xl">
            Invitar persona
          </h1>
        </div>
        <p className="mt-2 text-sm text-muted">
          Le enviaremos un enlace por correo para que entre a {business.name}.
        </p>
      </header>

      <section className="rounded-card border border-line bg-white p-5 shadow-sm sm:p-7">
        {invite.data ? (
          <div className="space-y-5">
            <p className="font-display text-xl font-semibold">¡Invitación lista!</p>
            <InviteLink invitation={invite.data} />
            <div className="flex flex-wrap justify-end gap-3 border-t border-line pt-5">
              <button type="button" className={SECONDARY_SMALL} onClick={() => invite.reset()}>
                Invitar a alguien más
              </button>
              <Link to=".." relative="path" className={`${PRIMARY_BUTTON} min-h-11`}>
                Volver a Ajustes
              </Link>
            </div>
          </div>
        ) : (
          <form
            className="space-y-5"
            onSubmit={(event) => {
              event.preventDefault()
              invite.mutate(new FormData(event.currentTarget))
            }}
          >
            <Input
              label="Correo electrónico"
              name="email"
              type="email"
              autoComplete="off"
              placeholder="ejemplo@correo.com"
              required
            />
            <Input
              label="Nombre"
              name="name"
              autoComplete="off"
              placeholder="Ej. Mateo López"
              maxLength={100}
            />
            <fieldset>
              <legend className="mb-2 text-sm font-medium">¿Qué puede hacer en la app?</legend>
              <RoleChoice name="role" roles={['cashier', 'manager']} value={role} onChange={setRole} />
            </fieldset>
            <ErrorNote error={invite.error} />
            <div className="flex flex-wrap justify-end gap-3 border-t border-line pt-5">
              <Link to=".." relative="path" className={`${SECONDARY_LINK} px-5`}>
                Cancelar
              </Link>
              <button type="submit" className={PRIMARY_BUTTON} disabled={invite.isPending}>
                <Icon name="send" className="size-5" />
                {invite.isPending ? 'Creando…' : 'Enviar invitación'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  )
}
