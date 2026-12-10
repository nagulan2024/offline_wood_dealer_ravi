import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import type { ReactNode } from 'react'
import { AuthProvider, useAuth } from './lib/auth'
import { UiProvider } from './components/ui'
import { Layout } from './components/Layout'
import { LoginPage, SetupPage } from './pages/Login'
import { Dashboard } from './pages/Dashboard'
import { PartiesPage } from './pages/Parties'
import { TradesPage } from './pages/Trades'
import { IncomePage } from './pages/Income'
import { PaymentsPage } from './pages/Payments'
import { ReportsPage } from './pages/Reports'
import { SettingsPage } from './pages/Settings'

function Gate({ children }: { children: ReactNode }) {
  const { user, loading, needsSetup } = useAuth()
  if (loading)
    return (
      <div className="min-h-dvh grid place-items-center">
        <div className="size-10 rounded-full border-4 border-brand-200 border-t-brand-800 animate-spin" />
      </div>
    )
  if (needsSetup) return <SetupPage />
  if (!user) return <LoginPage />
  return <>{children}</>
}

export default function App() {
  return (
    <UiProvider>
      <AuthProvider>
        <HashRouter>
          <Gate>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<Dashboard />} />
                <Route path="purchases" element={<TradesPage kind="purchases" />} />
                <Route path="sales" element={<TradesPage kind="sales" />} />
                <Route path="income" element={<IncomePage />} />
                <Route path="payments" element={<PaymentsPage />} />
                <Route path="suppliers" element={<PartiesPage type="supplier" />} />
                <Route path="customers" element={<PartiesPage type="customer" />} />
                <Route path="reports" element={<ReportsPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </Gate>
        </HashRouter>
      </AuthProvider>
    </UiProvider>
  )
}
