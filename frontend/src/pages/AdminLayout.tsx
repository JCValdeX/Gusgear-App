import { NavLink, Outlet } from 'react-router'
import type { Me } from '../api.ts'
import { useLogout } from '../session.ts'
import { ErrorNote, Icon, Logo } from '../ui.tsx'

const SECTIONS = [
  { to: '/admin', label: 'Resumen', icon: 'dashboard', end: true },
  { to: '/admin/negocios', label: 'Negocios', icon: 'store', end: false },
] as const

/** Marco del panel: barra lateral en escritorio, barra inferior en celular. */
export function AdminLayout({ me }: { me: Me }) {
  const logout = useLogout()
  const myBusinesses = me.businesses.filter((business) => business.is_active)

  const logoutButton = (className: string) => (
    <button
      type="button"
      className={`flex min-h-12 items-center justify-center gap-2 rounded-xl font-medium hover:bg-sand focus-visible:outline-2 focus-visible:outline-leaf ${className}`}
      onClick={() => logout.mutate()}
      disabled={logout.isPending}
    >
      <Icon name="logout" className="size-5" />
      Salir
    </button>
  )

  return (
    <div className="min-h-dvh lg:flex">
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-line bg-white p-6 lg:flex">
        <div className="space-y-8">
          <Logo className="px-2" />
          <nav aria-label="Panel del administrador" className="space-y-1">
            {SECTIONS.map((section) => (
              <NavLink
                key={section.to}
                to={section.to}
                end={section.end}
                className={({ isActive }) =>
                  `flex min-h-12 items-center gap-3 rounded-xl px-4 font-medium ${
                    isActive ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-sand hover:text-ink'
                  }`
                }
              >
                <Icon name={section.icon} />
                {section.label}
              </NavLink>
            ))}
            <ReportsSoon className="flex min-h-12 items-center gap-3 px-4" />
          </nav>
          {myBusinesses.length > 0 && (
            <nav aria-label="Mis negocios" className="space-y-1 border-t border-line pt-4">
              {myBusinesses.map((business) => (
                <NavLink
                  key={business.id}
                  to={`/negocios/${business.id}`}
                  className="flex min-h-11 items-center rounded-xl px-4 text-sm text-muted hover:bg-sand hover:text-ink"
                >
                  <span className="truncate">Abrir {business.name}</span>
                </NavLink>
              ))}
            </nav>
          )}
        </div>
        <div className="space-y-3 border-t border-line pt-4">
          <div className="px-2">
            <p className="truncate font-medium">{me.name}</p>
            <p className="text-sm text-muted">Administración</p>
          </div>
          {logoutButton('w-full border border-line')}
        </div>
      </aside>

      <header className="flex items-center justify-between border-b border-line bg-white px-4 py-2 lg:hidden">
        <Logo />
        {logoutButton('px-3 text-muted')}
      </header>

      <main className="min-w-0 flex-1 px-4 pt-6 pb-28 lg:p-8">
        <div className="mx-auto max-w-6xl space-y-6 lg:space-y-8">
          <ErrorNote error={logout.error} />
          <Outlet />
        </div>
      </main>

      <nav
        aria-label="Panel del administrador"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 border-t border-line bg-white lg:hidden"
      >
        {SECTIONS.map((section) => (
          <NavLink
            key={section.to}
            to={section.to}
            end={section.end}
            className={({ isActive }) =>
              `flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium ${
                isActive ? 'text-brand' : 'text-muted'
              }`
            }
          >
            <Icon name={section.icon} />
            {section.label}
          </NavLink>
        ))}
        <ReportsSoon className="flex min-h-16 flex-col items-center justify-center gap-1 text-xs" />
      </nav>
    </div>
  )
}

/** Reportes todavía no existe: se muestra apagado para que se sepa que viene. */
function ReportsSoon({ className }: { className: string }) {
  return (
    <span className={`font-medium text-muted/60 ${className}`}>
      <Icon name="flag" />
      <span>
        Reportes <span className="text-xs">(pronto)</span>
      </span>
    </span>
  )
}
