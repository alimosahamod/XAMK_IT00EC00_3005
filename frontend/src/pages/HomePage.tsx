import { Link } from 'react-router-dom'

export function HomePage() {
  return (
    <div className="space-y-3">
      <section className="panel p-8">
        <h1 className="text-2xl font-semibold tracking-tight">
          Smart Greenhouse
        </h1>
        <p className="mt-3 max-w-2xl text-muted">
          A three-tier monitoring system for a smart greenhouse: a FastAPI
          backend, PostgreSQL with Alembic migrations, and this React dashboard
          with live sensor readings, actuator commands, automation and alerts.
        </p>
        <Link
          to="/dashboard"
          className="btn btn-primary mt-6"
        >
          Open dashboard
        </Link>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <InfoCard title="Backend" body="FastAPI + SQLAlchemy, docs at /scalar." />
        <InfoCard title="Database" body="PostgreSQL 16 with Alembic migrations." />
        <InfoCard title="Frontend" body="Vite + React + TypeScript + Tailwind." />
      </section>
    </div>
  )
}

function InfoCard({ title, body }: { title: string; body: string }) {
  return (
    <div className="panel">
      <h2 className="panel-title">{title}</h2>
      <p className="mt-1 text-sm text-muted">{body}</p>
    </div>
  )
}
