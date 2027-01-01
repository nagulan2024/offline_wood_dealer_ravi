import { ErrorBoundary } from './ErrorBoundary'
import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  BarChart3, Briefcase, Building2, ChevronRight, Landmark, HandCoins, LayoutDashboard, LogOut, Menu, Settings, ShoppingCart, Truck, Users, Wallet, X, TrendingUp, WifiOff,
} from 'lucide-react'
import { useAuth } from '../lib/auth'
import { DEMO, DEMO_EMPTY } from '../lib/api'
import { useBusiness } from '../lib/store'
import { useOnline } from '../lib/hooks'

interface NavItem {
  to: string
  label: string
  icon: ReactNode
  group: string
  ownerOnly?: boolean
}

const NAV: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: <LayoutDashboard size={18} />, group: 'Overview' },
  { to: '/business', label: 'Business dashboard', icon: <Briefcase size={18} />, group: 'Business' },
  { to: '/sales', label: 'Sales', icon: <ShoppingCart size={18} />, group: 'Business' },
  { to: '/purchases', label: 'Purchases', icon: <Truck size={18} />, group: 'Business' },
  { to: '/income', label: 'Income', icon: <TrendingUp size={18} />, group: 'Business' },
  { to: '/payments', label: 'Outgoing Payments', icon: <HandCoins size={18} />, group: 'Business' },
  { to: '/suppliers', label: 'Suppliers', icon: <Building2 size={18} />, group: 'Masters' },
  { to: '/customers', label: 'Customers', icon: <Users size={18} />, group: 'Masters' },
  { to: '/cash', label: 'Cash & Capital', icon: <Landmark size={18} />, group: 'Personal', ownerOnly: true },
  { to: '/reports', label: 'Reports', icon: <BarChart3 size={18} />, group: 'Accounts' },
  { to: '/settings', label: 'Settings', icon: <Settings size={18} />, group: 'Accounts' },
]

const BOTTOM = ['/', '/business', '/sales', '/payments']

function Brand({ name }: { name: string }) {
  return (
    <div className="flex items-center gap-3 px-2">
      <img src="./favicon.svg" alt="" className="size-10 rounded-xl" />
      <div className="min-w-0">
        <div className="font-bold text-white leading-tight truncate">{name}</div>
        <div className="text-[11px] text-brand-200/70 font-medium">Wood Dealer Manager</div>
      </div>
    </div>
  )
}

function SideNav({ onNavigate }: { onNavigate?: () => void }) {
  const { isOwner } = useAuth()
  const items = NAV.filter((n) => isOwner || !n.ownerOnly)
  const groups = [...new Set(items.map((n) => n.group))]
  return (
    <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
      {groups.map((g) => (
        <div key={g}>
          <div className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-widest text-brand-200/50">{g}</div>
          <div className="space-y-0.5">
            {items.filter((n) => n.group === g).map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.to === '/'}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 h-10 rounded-xl text-sm font-medium transition ${isActive ? 'bg-white/12 text-white shadow-inner' : 'text-brand-100/80 hover:bg-white/6 hover:text-white'}`
                }
              >
                {n.icon}
                <span className="flex-1">{n.label}</span>
              </NavLink>
            ))}
          </div>
        </div>
      ))}
    </nav>
  )
}

function UserBox() {
  const { user, logout } = useAuth()
  return (
    <div className="p-3 border-t border-white/10">
      <div className="flex items-center gap-3 px-2 py-2">
        <div className="size-9 rounded-full bg-amber-400 text-brand-950 font-bold grid place-items-center text-sm">{user?.fullName?.[0]?.toUpperCase() || 'U'}</div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-white truncate">{user?.fullName}</div>
          <div className="text-[11px] text-brand-200/70 capitalize">{user?.role}</div>
        </div>
        <button onClick={logout} className="icon-btn text-brand-100/80 hover:bg-white/10 hover:text-white" title="Sign out" aria-label="Sign out">
          <LogOut size={18} />
        </button>
      </div>
    </div>
  )
}

export function Layout() {
  const [drawer, setDrawer] = useState(false)
  const loc = useLocation()
  // Close the mobile menu whenever the page changes.
  useEffect(() => setDrawer(false), [loc.pathname, loc.search])
  const online = useOnline()
  const biz = useBusiness()
  const current = NAV.find((n) => (n.to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(n.to)))
  return (
    <div className="min-h-dvh lg:pl-64">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-64 flex-col bg-gradient-to-b from-brand-900 to-brand-950 no-print">
        <div className="h-20 flex items-center px-4 border-b border-white/10">
          <Brand name={biz.name} />
        </div>
        <SideNav />
        <UserBox />
      </aside>

      {/* Mobile drawer */}
      {drawer && (
        <div className="lg:hidden fixed inset-0 z-40 no-print">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] flex flex-col bg-gradient-to-b from-brand-900 to-brand-950 shadow-2xl">
            <div className="h-20 flex items-center justify-between px-4 border-b border-white/10">
              <Brand name={biz.name} />
              <button className="icon-btn text-white hover:bg-white/10" onClick={() => setDrawer(false)} aria-label="Close menu">
                <X size={20} />
              </button>
            </div>
            <SideNav onNavigate={() => setDrawer(false)} />
            <UserBox />
          </aside>
        </div>
      )}

      {/* Top bar (mobile/tablet) */}
      <header className="lg:hidden sticky top-0 z-30 bg-brand-900 text-white no-print" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="h-14 flex items-center gap-2 px-2">
          <button className="icon-btn text-white hover:bg-white/10" onClick={() => setDrawer(true)} aria-label="Open menu">
            <Menu size={22} />
          </button>
          <div className="flex-1 min-w-0">
            <div className="text-[11px] text-brand-200/80 leading-none truncate">{biz.name}</div>
            <div className="font-semibold truncate">{current?.label || 'Wood Dealer'}</div>
          </div>
          {!online && (
            <span className="badge bg-white/10 text-amber-300 mr-2">
              <WifiOff size={12} /> Offline
            </span>
          )}
        </div>
      </header>

      <main className="px-4 sm:px-6 lg:px-8 py-5 lg:py-8 pb-28 lg:pb-10 max-w-[1400px] mx-auto">
        {!online && (
          <div className="hidden lg:flex mb-4 items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 no-print">
            <WifiOff size={14} /> You are offline. Everything still works and is saved on this device.
          </div>
        )}
        {DEMO && (
          <div className="mb-4 text-xs text-brand-900 bg-brand-50 border border-brand-200 rounded-xl px-3 py-2 no-print">
            {DEMO_EMPTY ? 'Online demo, starting empty like a new install.' : 'Online demo with sample data.'} You can add and change entries; they are cleared when the page reloads.
          </div>
        )}
        <ErrorBoundary at={loc.pathname + loc.search}>
          <Outlet />
        </ErrorBoundary>
      </main>

      {/* Bottom nav (phones) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 safe-bottom no-print">
        <div className="grid grid-cols-5">
          {BOTTOM.map((to) => {
            const n = NAV.find((x) => x.to === to)!
            return (
              <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 text-[10px] font-semibold ${isActive ? 'text-brand-800' : 'text-slate-500'}`}>
                {n.icon}
                <span>{n.label === 'Outgoing Payments' ? 'Payments' : n.label === 'Business dashboard' ? 'Business' : n.label}</span>
              </NavLink>
            )
          })}
          <button onClick={() => setDrawer(true)} className="flex flex-col items-center gap-0.5 py-2 text-[10px] font-semibold text-slate-500">
            <Wallet size={18} />
            <span>More</span>
          </button>
        </div>
      </nav>
    </div>
  )
}

export function SectionCard({ title, action, children, className = '' }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card overflow-hidden ${className}`}>
      {title && (
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-100">
          <h2 className="font-semibold text-slate-900">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function LinkMore({ to, children }: { to: string; children: ReactNode }) {
  return (
    <NavLink to={to} className="text-xs font-semibold text-brand-700 hover:text-brand-900 inline-flex items-center gap-0.5">
      {children} <ChevronRight size={14} />
    </NavLink>
  )
}
