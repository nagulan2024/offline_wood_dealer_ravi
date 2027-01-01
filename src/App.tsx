import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import type { ReactNode } from 'react'
import { AuthProvider, useAuth } from './lib/auth'
import { UiProvider } from './components/ui'
import { ErrorBoundary } from './components/ErrorBoundary'
import { Layout } from './components/Layout'
import { LoginPage, SetupPage } from './pages/Login'
import { Dashboard } from './pages/Dashboard'
import { PartiesPage } from './pages/Parties'
import { TradesPage } from './pages/Trades'
import { IncomePage } from './pages/Income'
import { PaymentsPage } from './pages/Payments'
import { ReportsPage } from './pages/Reports'
import { SettingsPage } from './pages/Settings'
import { CashPage } from './pages/Cash'
import { BusinessPage } from './pages/Business'

function Gate({ children }: { children: ReactNode }) {
  const { user, loading, needsSetup, serverDown, retry } = useAuth()
  if (loading)
    return (
      <div className="min-h-dvh grid place-items-center">
        <div className="size-10 rounded-full border-4 border-brand-200 border-t-brand-800 animate-spin" />
      </div>
    )
  if (serverDown)
    return (
      <div className="min-h-dvh grid place-items-center p-6 text-center">
        <div className="max-w-sm">
          <img src="./favicon.svg" className="size-14 rounded-2xl mx-auto mb-4" alt="" />
          <h1 className="text-xl font-bold text-slate-900">Cannot reach the server</h1>
          <p className="text-sm text-slate-500 mt-2">Start Wood Dealer Manager on the main computer (double-click the start file) and keep its window open. On a phone, use the same Wi-Fi as that computer.</p>
          <button className="btn-primary mt-5" onClick={retry}>
            Try again
          </button>
        </div>
      </div>
    )
  if (needsSetup) return <SetupPage />
  if (!user) return <LoginPage />
  return <>{children}</>
}

export default function App() {
  return (
    <ErrorBoundary>
    <UiProvider>
      <AuthProvider>
        <HashRouter>
          <Gate>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<Dashboard />} />
                <Route path="business" element={<BusinessPage />} />
                <Route path="purchases" element={<TradesPage kind="purchases" />} />
                <Route path="sales" element={<TradesPage kind="sales" />} />
                <Route path="income" element={<IncomePage />} />
                <Route path="payments" element={<PaymentsPage />} />
                <Route path="suppliers" element={<PartiesPage type="supplier" />} />
                <Route path="customers" element={<PartiesPage type="customer" />} />
                <Route path="cash" element={<CashPage />} />
                <Route path="reports" element={<ReportsPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Routes>
          </Gate>
        </HashRouter>
      </AuthProvider>
    </UiProvider>
    </ErrorBoundary>
  )
}
