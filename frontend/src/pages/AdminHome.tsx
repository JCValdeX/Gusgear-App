import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { api, REPORT_KINDS, type AdminBusiness, type AdminReport, type Me } from '../api.ts'
import { ErrorNote, Icon, isExpired, Loading } from '../ui.tsx'
import { ADMIN_KEY } from './AdminPage.tsx'
import { VersionSection } from './SettingsPage.tsx'

const DAY = 24 * 60 * 60 * 1000
const PRIMARY =
  'press inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand px-6 font-semibold text-white hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf'
const SECONDARY =
  'press inline-flex min-h-12 items-center justify-center rounded-xl border border-line bg-white px-4 font-medium hover:bg-sand focus-visible:outline-2 focus-visible:outline-leaf'

/** Resumen del administrador: cómo van todos los negocios de un vistazo. */
export function AdminHome({ me }: { me: Me }) {
  const businesses = useQuery({
    queryKey: ADMIN_KEY,
    queryFn: () => api<AdminBusiness[]>('GET', '/admin/businesses'),
  })
  const firstName = me.name.split(' ')[0]
  const today = new Date().toLocaleDateString('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] leading-tight font-bold lg:text-4xl">
            Hola, {firstName}
          </h1>
          <p className="mt-1 text-sm text-muted first-letter:uppercase">{today}</p>
        </div>
        {businesses.data && businesses.data.length > 0 && (
          <Link to="/admin/negocios" className={`${PRIMARY} hidden lg:inline-flex`}>
            <Icon name="add" className="size-5" />
            Agregar negocio
          </Link>
        )}
      </header>
      <ErrorNote error={businesses.error} />
      {businesses.isPending && <Loading shape="dashboard" />}
      {businesses.data && <Summary businesses={businesses.data} />}
      <VersionSection />
    </>
  )
}

function Summary({ businesses }: { businesses: AdminBusiness[] }) {
  // Misma clave que la página de Reportes, para que se actualicen juntas.
  const openReports = useQuery({
    queryKey: ['admin', 'reports', 'open'],
    queryFn: () => api<AdminReport[]>('GET', '/admin/reports?state=open'),
  })
  const now = Date.now()
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime()
  const active = businesses.filter((business) => business.is_active)
  const newThisMonth = businesses.filter(
    (business) => new Date(business.created_at).getTime() >= monthStart,
  ).length
  const invitations = businesses
    .flatMap((business) => business.pending_owner_invitations)
    .filter((invitation) => !isExpired(invitation.expires_at))
  const expiringSoon = invitations.filter(
    (invitation) => new Date(invitation.expires_at).getTime() - now < 2 * DAY,
  ).length
  const recent = businesses.toSorted((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5)

  return (
    <>
      <section
        aria-label="Indicadores generales"
        className="grid grid-cols-2 gap-3 lg:grid-cols-5 lg:gap-4"
      >
        <Stat label="Negocios activos" value={active.length}>
          {newThisMonth > 0 && <span className="text-brand">+{newThisMonth} este mes</span>}
        </Stat>
        <Stat label="Suspendidos" value={businesses.length - active.length} />
        <Stat label="Invitaciones sin aceptar" value={invitations.length}>
          {expiringSoon > 0 && (
            <span className="text-amber-900">
              {expiringSoon === 1 ? '1 vence' : `${expiringSoon} vencen`} en menos de 2 días
            </span>
          )}
        </Stat>
        <Stat label="Productos en menús" value="—">
          Llega con el menú
        </Stat>
        <Stat label="Reportes por atender" value={openReports.data?.length ?? '—'} wide>
          <Link to="/admin/reportes" className="font-medium text-brand underline-offset-2 hover:underline">
            Ver reportes
          </Link>
        </Stat>
      </section>

      {businesses.length === 0 ? (
        <section className="flex flex-col items-center gap-4 rounded-card border border-line bg-white p-8 text-center shadow-sm lg:p-12">
          <span className="grid size-16 place-items-center rounded-full bg-brand-soft text-brand">
            <Icon name="store" className="size-8" />
          </span>
          <div className="max-w-md space-y-1">
            <h2 className="font-display text-2xl font-semibold text-balance">
              Aún no tienes negocios. Agrega el primero para empezar.
            </h2>
            <p className="text-sm text-pretty text-muted">
              Cuando des de alta una taquería, cafetería o puesto, aquí verás sus invitaciones y
              cómo van.
            </p>
          </div>
          <Link to="/admin/negocios" className={PRIMARY}>
            <Icon name="add" className="size-5" />
            Agregar negocio
          </Link>
        </section>
      ) : (
        <>
          <Panel
            title="Reportes por atender"
            actions={
              <Link to="/admin/reportes" className={`${SECONDARY} max-lg:border-0 max-lg:text-brand`}>
                Ver todos
              </Link>
            }
          >
            {openReports.data && openReports.data.length > 0 ? (
              <ul className="divide-y divide-line">
                {openReports.data.slice(0, 3).map((report) => (
                  <li key={report.id} className="flex flex-wrap items-center gap-3 py-3 first:pt-0">
                    <Icon name="flag" className="size-5 text-amber-700" />
                    <div className="min-w-48 flex-1">
                      <p className="font-medium">
                        {report.business_name} · {REPORT_KINDS[report.kind]}
                      </p>
                      <p className="line-clamp-1 text-sm text-muted">{report.message}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flex items-center gap-3 rounded-xl border border-line bg-sand px-4 py-3 text-sm text-muted">
                <Icon name="flag" className="size-5" />
                {openReports.data ? 'No hay reportes por atender. ¡Todo en orden!' : 'Cargando…'}
              </p>
            )}
          </Panel>

          <Panel
            title="Negocios recientes"
            actions={
              <>
                <Link to="/admin/negocios" className={`${SECONDARY} max-lg:border-0 max-lg:text-brand`}>
                  Ver todos
                </Link>
                <Link to="/admin/negocios" className={`${PRIMARY} hidden lg:inline-flex`}>
                  Agregar negocio
                </Link>
              </>
            }
          >
            <Link to="/admin/negocios" className={`${PRIMARY} w-full lg:hidden`}>
              <Icon name="add" className="size-5" />
              Agregar negocio
            </Link>
            <RecentBusinesses businesses={recent} />
          </Panel>
        </>
      )}
    </>
  )
}

function Stat({
  label,
  value,
  wide = false,
  children,
}: {
  label: string
  value: number | string
  wide?: boolean
  children?: ReactNode
}) {
  return (
    <article
      className={`flex flex-col justify-between gap-2 rounded-card border border-line bg-white p-4 shadow-sm lg:p-6 ${
        wide ? 'col-span-2 lg:col-span-1' : ''
      }`}
    >
      <h2 className="text-xs font-medium text-muted lg:text-sm">{label}</h2>
      <div className="space-y-1">
        <p className="font-display text-[28px] leading-tight font-bold tabular-nums lg:text-4xl">
          {typeof value === 'number' ? value.toLocaleString('es-MX') : value}
        </p>
        {children && <p className="text-[13px] text-muted">{children}</p>}
      </div>
    </article>
  )
}

function Panel({
  title,
  actions,
  children,
}: {
  title: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="space-y-4 rounded-card border border-line bg-white p-4 shadow-sm lg:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-semibold lg:text-2xl">{title}</h2>
        {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
      </div>
      {children}
    </section>
  )
}

function RecentBusinesses({ businesses }: { businesses: AdminBusiness[] }) {
  return (
    <ul className="divide-y divide-line">
      <li aria-hidden="true" className="hidden pb-3 text-xs font-medium text-muted lg:grid lg:grid-cols-[2fr_2fr_1fr_auto] lg:gap-4">
        <span>Negocio</span>
        <span>Dueño</span>
        <span>Fecha de alta</span>
        <span className="text-right">Estado</span>
      </li>
      {businesses.map((business) => {
        const owner =
          business.owners[0]?.name ??
          (business.pending_owner_invitations.length > 0 ? 'Invitación pendiente' : 'Sin dueño')
        const created = new Date(business.created_at).toLocaleDateString('es-MX', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        })
        return (
          <li
            key={business.id}
            className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-3 lg:grid-cols-[2fr_2fr_1fr_auto] lg:gap-4 lg:py-4"
          >
            <span className="min-w-0 font-medium wrap-break-word lg:text-base lg:font-semibold">
              {business.name}
            </span>
            <span className="col-span-2 row-start-2 text-[13px] text-muted lg:col-span-1 lg:row-start-auto lg:text-sm">
              {owner}
              <span className="lg:hidden"> · {created}</span>
            </span>
            <span className="hidden text-sm text-muted tabular-nums lg:block">{created}</span>
            <span
              className={`col-start-2 row-start-1 justify-self-end rounded-full px-3 py-1 text-xs font-medium lg:col-start-auto lg:row-start-auto ${
                business.is_active ? 'bg-brand-soft text-brand' : 'bg-red-50 text-red-800'
              }`}
            >
              {business.is_active ? 'Activo' : 'Suspendido'}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
