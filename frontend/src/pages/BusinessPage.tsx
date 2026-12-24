import { useQuery } from '@tanstack/react-query'
import { Outlet, useNavigate, useOutletContext, useParams } from 'react-router'
import { api, ROLE_NAMES, type Business, type Me } from '../api.ts'
import { ErrorNote, Loading } from '../ui.tsx'
import { AppShell } from './AppShell.tsx'
import { useRegister } from './RegisterPage.tsx'

export const businessKey = (id: string) => ['business', id]

/** El negocio abierto, para las páginas que van dentro de BusinessPage. */
export function useBusiness() {
  return useOutletContext<Business>()
}

/** Carga el negocio y muestra solo las secciones que permite el rol. */
export function BusinessPage({ me }: { me: Me }) {
  const { businessId = '' } = useParams()
  const register = useRegister(businessId)
  const { data: business, error } = useQuery({
    queryKey: businessKey(businessId),
    queryFn: () => api<Business>('GET', `/businesses/${businessId}`),
  })

  if (!business) {
    return (
      <AppShell me={me} roleLabel="" sections={[]}>
        {error ? <ErrorNote error={error} /> : <Loading shape="dashboard" />}
      </AppShell>
    )
  }

  const base = `/negocios/${business.id}`
  const shell = {
    me,
    roleLabel: ROLE_NAMES[business.role],
    // En el celular el selector ya dice el nombre del negocio: no se repite arriba.
    top: <BusinessSwitcher me={me} current={base} />,
  }

  const isOpen = register.data && Boolean(register.data.session)
  const caja = {
    to: `${base}/caja`,
    label: 'Caja',
    icon: 'register' as const,
    badge: register.data && (
      <span
        className={`flex items-center gap-1.5 rounded-full bg-white px-2 py-0.5 text-xs font-medium ${
          isOpen ? 'text-brand' : 'text-muted'
        }`}
      >
        <span className={`size-1.5 rounded-full ${isOpen ? 'bg-leaf' : 'bg-muted'}`} />
        {isOpen ? 'Abierta' : 'Cerrada'}
      </span>
    ),
  }
  // El cajero solo usa la caja.
  const sections =
    business.role === 'cashier'
      ? [caja]
      : [
          { to: base, label: 'Resumen', icon: 'dashboard' as const, end: true },
          caja,
          { to: `${base}/menu`, label: 'Menú', icon: 'menu' as const },
          // Ajustes y equipo son solo del dueño.
          ...(business.role === 'owner'
            ? [{ to: `${base}/ajustes`, label: 'Ajustes', icon: 'settings' as const }]
            : []),
        ]
  return (
    <AppShell {...shell} sections={sections}>
      {/* key: al cambiar de negocio, los formularios empiezan de cero. */}
      <Outlet key={business.id} context={business} />
    </AppShell>
  )
}

function BusinessSwitcher({ me, current }: { me: Me; current: string }) {
  const navigate = useNavigate()
  const places = [
    ...me.businesses
      .filter((business) => business.is_active)
      .map((business) => ({ path: `/negocios/${business.id}`, name: business.name })),
    ...(me.is_platform_admin ? [{ path: '/admin', name: 'Administración' }] : []),
  ]
  const name = places.find((place) => place.path === current)?.name
  if (places.length < 2) {
    return <p className="truncate rounded-xl bg-sand px-4 py-3 font-medium">{name}</p>
  }
  return (
    <select
      aria-label="Cambiar de negocio"
      className="min-h-12 w-full truncate rounded-xl border border-line bg-sand px-3 font-medium"
      value={current}
      onChange={(event) => void navigate(event.target.value)}
    >
      {places.map((place) => (
        <option key={place.path} value={place.path}>
          {place.name}
        </option>
      ))}
    </select>
  )
}
