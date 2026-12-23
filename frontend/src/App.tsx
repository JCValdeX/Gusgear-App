import { Navigate, Route, Routes } from 'react-router'
import type { Me } from './api.ts'
import { AdminHome } from './pages/AdminHome.tsx'
import { AdminLayout } from './pages/AdminLayout.tsx'
import { AdminPage } from './pages/AdminPage.tsx'
import { BusinessPage } from './pages/BusinessPage.tsx'
import { InvitationPage } from './pages/InvitationPage.tsx'
import { Layout } from './pages/Layout.tsx'
import { LoginPage } from './pages/LoginPage.tsx'
import { SettingsPage } from './pages/SettingsPage.tsx'
import { TeamPage } from './pages/TeamPage.tsx'
import { useMe } from './session.ts'
import { ErrorNote, Loading, Welcome } from './ui.tsx'

export function App() {
  return (
    <Routes>
      <Route path="/invitacion" element={<InvitationPage />} />
      <Route path="*" element={<SignedIn />} />
    </Routes>
  )
}

function SignedIn() {
  const { data: me, error } = useMe()
  if (me === null) return <LoginPage />
  if (!me) {
    return error ? (
      <Welcome title="No pudimos abrir la app">
        <ErrorNote error={error} />
      </Welcome>
    ) : (
      <Loading />
    )
  }
  return (
    <Routes>
      {me.is_platform_admin && (
        <Route path="admin" element={<AdminLayout me={me} />}>
          <Route index element={<AdminHome me={me} />} />
          <Route path="negocios" element={<AdminPage />} />
        </Route>
      )}
      <Route element={<Layout me={me} />}>
        <Route index element={<Home me={me} />} />
        <Route path="negocios/:businessId" element={<BusinessPage />}>
          <Route path="equipo" element={<TeamPage me={me} />} />
          <Route path="ajustes" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

function Home({ me }: { me: Me }) {
  const first = me.businesses.find((business) => business.is_active)
  if (first) return <Navigate to={`/negocios/${first.id}`} replace />
  if (me.is_platform_admin) return <Navigate to="/admin" replace />
  return (
    <p className="text-stone-700">
      {me.businesses.length > 0
        ? 'Tu negocio está suspendido. Habla con quien administra GusgearApp.'
        : 'Tu cuenta no pertenece a ningún negocio. Pide una invitación al dueño.'}
    </p>
  )
}
