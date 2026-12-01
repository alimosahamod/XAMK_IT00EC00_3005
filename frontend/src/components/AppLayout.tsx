import { NavLink, Outlet } from 'react-router-dom'
import { HealthStatus } from './HealthStatus'
import { RealtimeStatus } from './RealtimeStatus'

const navItems = [
  { to: '/', label: 'Home', end: true },
  { to: '/dashboard', label: 'Dashboard', end: false },
]

// Produktmarke: ein Spross (Stiel + zwei Blaetter) in der Daten-Farbe.
function SproutMark() {
  return (
    <svg viewBox="0 0 20 20" className="h-5 w-5 text-data" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M10 18V9" strokeLinecap="round" />
      <path d="M10 11C10 7 7.5 5 3.5 5c0 4 2.5 6 6.5 6Z" fill="currentColor" fillOpacity=".15" strokeLinejoin="round" />
      <path d="M10 9c0-3.5 2.2-5.5 6.5-5.5 0 3.8-2.4 5.5-6.5 5.5Z" fill="currentColor" fillOpacity=".15" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * Shell: eine schlichte 56px-Leiste auf dem Untergrund (Marke, zwei Ziele, Live-Status).
 * Bei nur zwei Zielen gibt es keine Sidebar; die Seite nutzt die volle Breite.
 */
export function AppLayout() {
  return (
    <div className="min-h-screen bg-ground text-ink">
      <header className="sticky top-0 z-10 border-b border-border bg-ground">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-3 px-4 sm:gap-6 sm:px-8">
          <NavLink to="/" className="flex items-center gap-2 rounded-md focus-visible:outline-2 focus-visible:outline-ink">
            <SproutMark />
            <span className="text-[15px] font-semibold">Smart Greenhouse</span>
          </NavLink>

          <nav className="flex items-center gap-1" aria-label="Primary">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-md px-3 py-1.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ink ${
                    isActive ? 'bg-active text-ink' : 'text-muted hover:text-ink'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-5">
            <RealtimeStatus />
            <div className="hidden sm:flex">
              <HealthStatus />
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 pb-16 pt-8 sm:px-8">
        <Outlet />
      </main>
    </div>
  )
}
