import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import {
  api,
  REPORT_AREAS,
  REPORT_KINDS,
  type AdminReport,
  type Report,
  type ReportArea,
  type ReportKind,
} from '../api.ts'
import { ErrorNote, Icon, Loading, Select } from '../ui.tsx'
import { businessKey, useBusiness } from './BusinessPage.tsx'
import { PRIMARY_BUTTON, SettingsCard } from './TeamPage.tsx'

const TEXTAREA =
  'mt-1.5 block w-full rounded-xl border border-line bg-white px-4 py-3 text-base focus:outline-2 focus:outline-offset-1 focus:outline-leaf'
const SMALL_BUTTON =
  'press inline-flex min-h-11 items-center justify-center rounded-xl border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf disabled:opacity-60'

function formatWhen(iso: string) {
  return new Date(iso).toLocaleString('es-MX', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function StatusPill({ report }: { report: Report }) {
  return report.status === 'resolved' ? (
    <span className="rounded-full bg-brand-soft px-3 py-1 text-sm font-medium text-brand">
      Resuelto
    </span>
  ) : (
    <span className="rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-amber-900">
      En revisión
    </span>
  )
}

/** En Ajustes: el dueño cuenta qué pasó y ve las respuestas. */
export function ReportsSection() {
  const business = useBusiness()
  const queryClient = useQueryClient()
  const key = [...businessKey(business.id), 'reports']
  const reports = useQuery({
    queryKey: key,
    queryFn: () => api<Report[]>('GET', `/businesses/${business.id}/reports`),
  })
  const [kind, setKind] = useState<ReportKind>('problem')
  const [area, setArea] = useState<ReportArea>('caja')
  const [message, setMessage] = useState('')
  const send = useMutation({
    mutationFn: () =>
      api<Report>('POST', `/businesses/${business.id}/reports`, { kind, area, message }),
    onSuccess: () => {
      setMessage('')
      return queryClient.invalidateQueries({ queryKey: key })
    },
  })

  return (
    <SettingsCard
      title="Reportar un problema"
      subtitle="¿Algo no funciona, tienes una idea o una duda? Cuéntanos y te respondemos aquí."
    >
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault()
          send.mutate()
        }}
      >
        <fieldset>
          <legend className="mb-2 text-sm font-medium">¿Qué nos quieres contar?</legend>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(REPORT_KINDS) as ReportKind[]).map((value) => (
              <label
                key={value}
                className={`flex min-h-11 cursor-pointer items-center rounded-xl border-2 px-4 text-sm font-medium has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-leaf ${
                  kind === value
                    ? 'border-brand bg-brand-soft text-brand'
                    : 'border-line bg-white hover:bg-sand/60'
                }`}
              >
                <input
                  type="radio"
                  name="kind"
                  className="sr-only"
                  checked={kind === value}
                  onChange={() => {
                    setKind(value)
                    send.reset()
                  }}
                />
                {REPORT_KINDS[value]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="sm:max-w-xs">
          <Select
            label="¿En qué parte de la app?"
            value={area}
            onChange={(event) => setArea(event.target.value as ReportArea)}
          >
            {(Object.keys(REPORT_AREAS) as ReportArea[]).map((value) => (
              <option key={value} value={value}>
                {REPORT_AREAS[value]}
              </option>
            ))}
          </Select>
        </div>
        <label className="block">
          <span className="text-sm font-medium">Cuéntanos qué pasó</span>
          <textarea
            value={message}
            onChange={(event) => {
              setMessage(event.target.value)
              send.reset()
            }}
            rows={4}
            minLength={5}
            maxLength={2000}
            required
            placeholder={
              kind === 'problem'
                ? 'Ej. Al cobrar con tarjeta me sale un error y no se cierra el pedido.'
                : kind === 'idea'
                  ? 'Ej. Me gustaría poder imprimir el ticket del pedido.'
                  : 'Ej. ¿Cómo cambio el precio de un producto?'
            }
            className={TEXTAREA}
          />
        </label>
        <ErrorNote error={send.error} />
        <div className="flex flex-wrap items-center justify-end gap-4 border-t border-line pt-5">
          <p role="status" className="text-sm font-medium text-brand">
            {send.isSuccess && (
              <span className="animate-enter inline-block">¡Gracias! Recibimos tu reporte.</span>
            )}
          </p>
          <button type="submit" className={PRIMARY_BUTTON} disabled={send.isPending}>
            <Icon name="send" className="size-5" />
            {send.isPending ? 'Enviando…' : 'Enviar reporte'}
          </button>
        </div>
      </form>

      {reports.error && <ErrorNote error={reports.error} />}
      {reports.data && reports.data.length > 0 && (
        <div className="space-y-3 border-t border-line pt-5">
          <h3 className="font-semibold">Tus reportes</h3>
          <ul className="space-y-3">
            {reports.data.map((report) => (
              <li key={report.id} className="space-y-2 rounded-xl bg-sand/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-muted">
                    {REPORT_KINDS[report.kind]} · {REPORT_AREAS[report.area]} ·{' '}
                    {formatWhen(report.created_at)}
                  </p>
                  <StatusPill report={report} />
                </div>
                <p className="whitespace-pre-line wrap-break-word">{report.message}</p>
                {report.reply && (
                  <div className="rounded-lg border-l-4 border-brand bg-white p-3 text-sm">
                    <p className="font-semibold text-brand">Respuesta de Gusgear</p>
                    <p className="mt-1 whitespace-pre-line wrap-break-word">{report.reply}</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </SettingsCard>
  )
}

const ADMIN_REPORTS_KEY = ['admin', 'reports']

/** Panel de admin: reportes de todos los negocios, para responderlos. */
export function AdminReportsPage() {
  const [state, setState] = useState<'open' | 'resolved'>('open')
  const reports = useQuery({
    queryKey: [...ADMIN_REPORTS_KEY, state],
    queryFn: () => api<AdminReport[]>('GET', `/admin/reports?state=${state}`),
  })

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[28px] leading-tight font-bold lg:text-4xl">Reportes</h1>
          <p className="mt-1 text-sm text-muted">
            Problemas, ideas y dudas de los dueños. Lo que respondas lo ven en sus Ajustes.
          </p>
        </div>
        <div className="flex rounded-xl border border-line bg-sand p-1" role="group" aria-label="Estado">
          {(
            [
              ['open', 'Por atender'],
              ['resolved', 'Resueltos'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={state === value}
              onClick={() => setState(value)}
              className={`min-h-11 rounded-lg px-4 text-sm font-medium ${
                state === value ? 'bg-white shadow-sm' : 'text-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {reports.error ? (
        <ErrorNote error={reports.error} />
      ) : !reports.data ? (
        <Loading shape="list" />
      ) : reports.data.length === 0 ? (
        <p className="rounded-card border border-line bg-white p-8 text-center text-muted">
          {state === 'open' ? 'No hay reportes por atender. ¡Todo en orden!' : 'Aún no hay reportes resueltos.'}
        </p>
      ) : (
        <ul className="space-y-4">
          {reports.data.map((report) => (
            <AdminReportCard key={report.id} report={report} />
          ))}
        </ul>
      )}
    </div>
  )
}

function AdminReportCard({ report }: { report: AdminReport }) {
  const queryClient = useQueryClient()
  const [reply, setReply] = useState(report.reply)
  const update = useMutation({
    mutationFn: (status: 'open' | 'resolved') =>
      api<AdminReport>('PATCH', `/admin/reports/${report.id}`, { status, reply }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ADMIN_REPORTS_KEY }),
  })
  const open = report.status === 'open'

  return (
    <li className="space-y-4 rounded-card border border-line bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-display text-xl font-semibold">{report.business_name}</p>
          <p className="text-sm break-all text-muted">
            {report.author_name ?? 'Cuenta borrada'}
            {report.author_email && ` · ${report.author_email}`}
          </p>
        </div>
        <StatusPill report={report} />
      </div>
      <p className="text-sm text-muted">
        <span className="font-medium text-ink">{REPORT_KINDS[report.kind]}</span> ·{' '}
        {REPORT_AREAS[report.area] ?? report.area} · {formatWhen(report.created_at)}
      </p>
      <p className="rounded-xl bg-sand/60 p-4 whitespace-pre-line wrap-break-word">{report.message}</p>
      <label className="block">
        <span className="text-sm font-medium">Respuesta para el dueño (opcional)</span>
        <textarea
          value={reply}
          onChange={(event) => setReply(event.target.value)}
          rows={2}
          maxLength={1000}
          placeholder="Ej. Ya quedó corregido, gracias por avisar."
          className={TEXTAREA}
        />
      </label>
      <ErrorNote error={update.error} />
      <div className="flex flex-wrap justify-end gap-3">
        {open ? (
          <>
            {reply !== report.reply && (
              <button
                type="button"
                className={`${SMALL_BUTTON} border-line bg-white hover:bg-sand`}
                disabled={update.isPending}
                onClick={() => update.mutate('open')}
              >
                Guardar respuesta
              </button>
            )}
            <button
              type="button"
              className={`${SMALL_BUTTON} border-brand bg-brand text-white hover:bg-brand-dark`}
              disabled={update.isPending}
              onClick={() => update.mutate('resolved')}
            >
              Marcar como resuelto
            </button>
          </>
        ) : (
          <>
            {reply !== report.reply && (
              <button
                type="button"
                className={`${SMALL_BUTTON} border-line bg-white hover:bg-sand`}
                disabled={update.isPending}
                onClick={() => update.mutate('resolved')}
              >
                Guardar respuesta
              </button>
            )}
            <button
              type="button"
              className={`${SMALL_BUTTON} border-line bg-white hover:bg-sand`}
              disabled={update.isPending}
              onClick={() => update.mutate('open')}
            >
              Volver a abrir
            </button>
          </>
        )}
      </div>
    </li>
  )
}
