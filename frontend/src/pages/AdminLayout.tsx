import { NavLink } from 'react-router'
import type { Me } from '../api.ts'
import { AppShell } from './AppShell.tsx'

export function AdminLayout({ me }: { me: Me }) {
  const myBusinesses = me.businesses.filter((business) => business.is_active)
  return (
    <AppShell
      me={me}
      roleLabel="Administración"
      sections={[
        { to: '/admin', label: 'Resumen', icon: 'dashboard', end: true },
        { to: '/admin/negocios', label: 'Negocios', icon: 'store' },
        { to: '/admin/reportes', label: 'Reportes', icon: 'flag', soon: true },
      ]}
      extra={
        myBusinesses.length > 0 && (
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
        )
      }
    />
  )
}
