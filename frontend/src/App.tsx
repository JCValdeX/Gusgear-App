import { Navigate, Route, Routes } from 'react-router'
import type { Me } from './api.ts'
import { AdminHome } from './pages/AdminHome.tsx'
import { AdminLayout } from './pages/AdminLayout.tsx'
import { AdminPage } from './pages/AdminPage.tsx'
import { BusinessPage } from './pages/BusinessPage.tsx'
import { CategoriesPage } from './pages/CategoriesPage.tsx'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage.tsx'
import { InvitationPage } from './pages/InvitationPage.tsx'
import { Layout } from './pages/Layout.tsx'
import { LoginPage } from './pages/LoginPage.tsx'
import { CashCutDetailPage, CashCutsPage, CloseRegisterPage } from './pages/CashCutPages.tsx'
import { DashboardPage } from './pages/DashboardPage.tsx'
import { useUpdateNotice } from './updates.ts'
import { TicketPage } from './pages/TicketPage.tsx'
import { OrderDetailPage } from './pages/OrderDetailPage.tsx'
import { OrderPage } from './pages/OrderPage.tsx'
import { RegisterPage } from './pages/RegisterPage.tsx'
import { MenuImportPage } from './pages/MenuImportPage.tsx'
import { MenuPage } from './pages/MenuPage.tsx'
import { ProductPage } from './pages/ProductPage.tsx'
import { AdminReportsPage } from './pages/ReportsPages.tsx'
import { SettingsSection } from './pages/SettingsPage.tsx'
import { InvitePage } from './pages/TeamPage.tsx'
import { useMe } from './session.ts'
import { ErrorNote, Loading, Welcome } from './ui.tsx'

export function App() {
  return (
    <Routes>
      <Route path="/invitacion" element={<InvitationPage />} />
      <Route path="/recuperar" element={<ForgotPasswordPage />} />
      <Route path="/t/:token" element={<TicketPage />} />
      <Route path="*" element={<SignedIn />} />
    </Routes>
  )
}

function SignedIn() {
  useUpdateNotice()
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
          <Route path="reportes" element={<AdminReportsPage />} />
        </Route>
      )}
      <Route path="negocios/:businessId" element={<BusinessPage me={me} />}>
        <Route index element={<DashboardPage me={me} />} />
        <Route path="caja" element={<RegisterPage />} />
        <Route path="caja/nuevo" element={<OrderPage />} />
        <Route path="caja/cerrar" element={<CloseRegisterPage />} />
        <Route path="caja/cortes" element={<CashCutsPage />} />
        <Route path="caja/cortes/:cutId" element={<CashCutDetailPage />} />
        <Route path="caja/:orderId" element={<OrderDetailPage />} />
        <Route path="caja/:orderId/editar" element={<OrderPage />} />
        <Route path="menu" element={<MenuPage />} />
        <Route path="menu/nuevo" element={<ProductPage />} />
        <Route path="menu/categorias" element={<CategoriesPage />} />
        <Route path="menu/subir" element={<MenuImportPage />} />
        <Route path="menu/:productId" element={<ProductPage />} />
        <Route path="ajustes" element={<SettingsSection me={me} />} />
        <Route path="ajustes/invitar" element={<InvitePage />} />
        <Route path="equipo" element={<Navigate to="../ajustes" relative="path" replace />} />
      </Route>
      <Route element={<Layout me={me} />}>
        <Route index element={<Home me={me} />} />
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
