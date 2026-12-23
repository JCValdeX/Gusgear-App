import { useQuery } from '@tanstack/react-query'
import { Link, Outlet, useNavigate, useOutletContext, useParams } from 'react-router'
import { api, ROLE_NAMES, type Business, type Me } from '../api.ts'
import { ErrorNote, Icon, Loading } from '../ui.tsx'
import { AppShell } from './AppShell.tsx'

export const businessKey = (id: string) => ['business', id]

/** El negocio abierto, para las páginas que van dentro de BusinessPage. */
export function useBusiness() {
  return useOutletContext<Business>()
}

/** Carga el negocio y muestra solo las secciones que permite el rol. */
export function BusinessPage({ me }: { me: Me }) {
  const { businessId = '' } = useParams()
  const { data: business, error } = useQuery({
    queryKey: businessKey(businessId),
    queryFn: () => api<Business>('GET', `/businesses/${businessId}`),
  })

  if (!business) {
    return (
      <AppShell me={me} roleLabel="" sections={[]}>
        {error ? <ErrorNote error={error} /> : <Loading />}
      </AppShell>
    )
  }

  const base = `/negocios/${business.id}`
  const shell = {
    me,
    roleLabel: ROLE_NAMES[business.role],
    top: <BusinessSwitcher me={me} current={base} />,
    mobileTitle: business.name,
  }

  if (business.role === 'cashier') {
    return (
      <AppShell {...shell} sections={[]}>
        <p className="text-muted">
          Ya eres parte del equipo. Aquí vas a capturar los pedidos cuando la caja esté lista.
        </p>
      </AppShell>
    )
  }
  return (
    <AppShell
      {...shell}
      sections={[
        { to: base, label: 'Resumen', icon: 'dashboard', end: true },
        { to: `${base}/caja`, label: 'Caja', icon: 'register', soon: true },
        { to: `${base}/menu`, label: 'Menú', icon: 'menu' },
        { to: `${base}/ajustes`, label: 'Ajustes', icon: 'settings' },
      ]}
    >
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

/** Mientras no haya ventas, el Resumen invita a armar el menú. */
export function BusinessHome() {
  const business = useBusiness()
  return (
    <>
      <h1 className="font-display text-[28px] leading-tight font-bold lg:text-4xl">
        {business.name}
      </h1>
      <section className="flex flex-col items-center gap-4 rounded-card border border-line bg-white p-8 text-center shadow-sm lg:p-12">
        <span className="grid size-16 place-items-center rounded-full bg-brand-soft text-brand">
          <Icon name="dashboard" className="size-8" />
        </span>
        <div className="max-w-md space-y-1">
          <h2 className="font-display text-2xl font-semibold text-balance">
            Aquí verás cómo van tus ventas
          </h2>
          <p className="text-sm text-pretty text-muted">
            Cuando la caja esté lista, este resumen mostrará lo que vendes cada día. Mientras,
            arma tu menú.
          </p>
        </div>
        <Link
          to="menu"
          className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand px-6 font-semibold text-white hover:bg-brand-dark"
        >
          <Icon name="menu" className="size-5" />
          Ir al menú
        </Link>
      </section>
    </>
  )
}
