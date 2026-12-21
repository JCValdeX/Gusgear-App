import { useQuery } from '@tanstack/react-query'
import { Navigate, NavLink, Outlet, useMatch, useOutletContext, useParams } from 'react-router'
import { api, type Business } from '../api.ts'
import { ErrorNote, Loading } from '../ui.tsx'

export const businessKey = (id: string) => ['business', id]

/** El negocio abierto, para las páginas que van dentro de BusinessPage. */
export function useBusiness() {
  return useOutletContext<Business>()
}

/** Carga el negocio y muestra solo las secciones que permite el rol. */
export function BusinessPage() {
  const { businessId = '' } = useParams()
  const atRoot = useMatch('/negocios/:businessId') !== null
  const { data: business, error } = useQuery({
    queryKey: businessKey(businessId),
    queryFn: () => api<Business>('GET', `/businesses/${businessId}`),
  })

  if (error) return <ErrorNote error={error} />
  if (!business) return <Loading />
  if (business.role === 'cashier') {
    if (!atRoot) return <Navigate to={`/negocios/${businessId}`} replace />
    return (
      <p className="text-stone-700">
        Ya eres parte del equipo. Aquí vas a capturar los pedidos cuando esa sección esté lista.
      </p>
    )
  }
  if (atRoot) return <Navigate to="equipo" replace />
  return (
    <>
      <nav aria-label="Secciones del negocio" className="flex gap-1 border-b border-stone-200">
        <Tab to="equipo">Equipo</Tab>
        <Tab to="ajustes">Ajustes</Tab>
      </nav>
      {/* key: al cambiar de negocio, los formularios empiezan de cero. */}
      <Outlet key={business.id} context={business} />
    </>
  )
}

function Tab({ to, children }: { to: string; children: string }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `-mb-px flex min-h-11 items-center border-b-2 px-4 font-medium ${
          isActive ? 'border-emerald-700 text-emerald-800' : 'border-transparent text-stone-600'
        }`
      }
    >
      {children}
    </NavLink>
  )
}
