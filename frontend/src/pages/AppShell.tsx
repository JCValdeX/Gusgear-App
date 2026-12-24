import type { ReactNode } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import type { Me } from '../api.ts'
import { useLogout } from '../session.ts'
import { ErrorNote, Icon, Logo, type IconName } from '../ui.tsx'

export type Section = {
  to: string
  label: string
  icon: IconName
  end?: boolean
  soon?: boolean
  /** Etiqueta chica a la derecha, como "Abierta" en Caja. */
  badge?: ReactNode
}

/** Marco de la app: barra lateral en escritorio, barras arriba y abajo en celular. */
export function AppShell({
  me,
  roleLabel,
  sections,
  top,
  mobileTitle,
  extra,
  children,
}: {
  me: Me
  roleLabel: string
  sections: Section[]
  /** Va debajo del logo, como el selector de negocio. */
  top?: ReactNode
  mobileTitle?: string
  /** Va debajo de las secciones en escritorio. */
  extra?: ReactNode
  children?: ReactNode
}) {
  const logout = useLogout()
  const { pathname } = useLocation()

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
      <aside className="hidden w-64 shrink-0 flex-col justify-between overflow-y-auto border-r border-line bg-white p-6 lg:sticky lg:top-0 lg:flex lg:h-dvh">
        <div className="space-y-6">
          <div className="space-y-4">
            <Logo className="px-2" />
            {top}
          </div>
          <nav aria-label="Secciones" className="space-y-1">
            {sections.map((section) =>
              section.soon ? (
                <span
                  key={section.label}
                  className="flex min-h-12 items-center gap-3 px-4 font-medium text-muted/60"
                >
                  <Icon name={section.icon} />
                  <span>
                    {section.label} <span className="text-xs">(pronto)</span>
                  </span>
                </span>
              ) : (
                <NavLink
                  key={section.to}
                  to={section.to}
                  end={section.end}
                  className={({ isActive }) =>
                    `flex min-h-12 items-center gap-3 rounded-xl px-4 font-medium ${
                      isActive
                        ? 'bg-brand-soft text-brand'
                        : 'text-muted hover:bg-sand hover:text-ink'
                    }`
                  }
                >
                  <Icon name={section.icon} />
                  <span className="flex-1">{section.label}</span>
                  {section.badge}
                </NavLink>
              ),
            )}
          </nav>
          {extra}
        </div>
        <div className="space-y-3 border-t border-line pt-4">
          <div className="px-2">
            <p className="truncate font-medium">{me.name}</p>
            <p className="text-sm text-muted">{roleLabel}</p>
          </div>
          {logoutButton('w-full border border-line')}
        </div>
      </aside>

      <header className="flex items-center gap-3 border-b border-line bg-white px-4 py-2 lg:hidden">
        <Logo />
        <p className="min-w-0 flex-1 truncate text-right text-sm font-medium text-muted">
          {mobileTitle}
        </p>
        {logoutButton('px-3 text-muted')}
      </header>
      {top && <div className="border-b border-line bg-white px-4 py-2 lg:hidden">{top}</div>}

      <main className="min-w-0 flex-1 px-4 pt-6 pb-28 lg:p-8">
        <div className="mx-auto max-w-6xl space-y-6 lg:space-y-8">
          <ErrorNote error={logout.error} />
          {/* key: al cambiar de pantalla, la nueva entra con un fundido corto. */}
          <div key={pathname} className="animate-screen space-y-6 lg:space-y-8">
            {children ?? <Outlet />}
          </div>
        </div>
      </main>

      {sections.length > 1 && (
        <nav
          aria-label="Secciones"
          className="glass-bar fixed inset-x-0 bottom-0 z-20 grid auto-cols-fr grid-flow-col border-t border-line/70 pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
          {sections.map((section) =>
            section.soon ? (
              <span
                key={section.label}
                className="flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-muted/60"
              >
                <Icon name={section.icon} />
                {section.label}
              </span>
            ) : (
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
            ),
          )}
        </nav>
      )}
    </div>
  )
}
