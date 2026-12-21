import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { api, type Me } from '../api.ts'
import { switchSession } from '../session.ts'
import { Button, ErrorNote } from '../ui.tsx'

export function Layout({ me }: { me: Me }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const queryClient = useQueryClient()
  const logout = useMutation({
    mutationFn: () => api('POST', '/auth/logout'),
    onSuccess: () => {
      switchSession(queryClient, null)
      void navigate('/', { replace: true })
    },
  })

  const places = [
    ...me.businesses
      .filter((business) => business.is_active)
      .map((business) => ({ path: `/negocios/${business.id}`, name: business.name })),
    ...(me.is_platform_admin ? [{ path: '/admin', name: 'Administración' }] : []),
  ]
  const current = places.find((place) => pathname.startsWith(place.path))

  return (
    <>
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-2">
          {places.length > 1 ? (
            <select
              aria-label="Cambiar de negocio"
              className="min-h-11 min-w-0 flex-1 truncate rounded-lg bg-white font-semibold"
              value={current?.path ?? ''}
              onChange={(event) => void navigate(event.target.value)}
            >
              {places.map((place) => (
                <option key={place.path} value={place.path}>
                  {place.name}
                </option>
              ))}
            </select>
          ) : (
            <p className="min-w-0 flex-1 truncate font-semibold">{current?.name ?? 'GusgearApp'}</p>
          )}
          <span className="hidden max-w-40 truncate text-sm text-stone-600 sm:block">
            {me.name}
          </span>
          <Button look="secondary" onClick={() => logout.mutate()} disabled={logout.isPending}>
            Salir
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-5 p-4">
        <ErrorNote error={logout.error} />
        <Outlet />
      </main>
    </>
  )
}
