import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Navigate } from 'react-router'
import { api, type Business, type Me } from '../api.ts'
import { ME_KEY } from '../session.ts'
import { ErrorNote, Icon, Input, Select } from '../ui.tsx'
import { businessKey, useBusiness } from './BusinessPage.tsx'
import { ReportsSection } from './ReportsPages.tsx'
import { VERSIONS } from '../versions.ts'
import { PRIMARY_BUTTON, SettingsCard, TeamSection } from './TeamPage.tsx'

const TIMEZONES: Record<string, string> = {
  'America/Monterrey': 'Monterrey',
  'America/Mexico_City': 'Ciudad de México (centro)',
  'America/Cancun': 'Cancún (sureste)',
  'America/Chihuahua': 'Chihuahua',
  'America/Ciudad_Juarez': 'Ciudad Juárez',
  'America/Mazatlan': 'Mazatlán (Pacífico)',
  'America/Hermosillo': 'Hermosillo (Sonora)',
  'America/Tijuana': 'Tijuana (noroeste)',
}

const BUSINESS_TYPES = [
  'Taquería',
  'Restaurante',
  'Cafetería',
  'Panadería',
  'Antojitos',
  'Mariscos',
  'Pizzería',
  'Hamburguesas',
  'Food truck',
  'Postres y nieves',
  'Otro',
]

function BusinessForm() {
  const business = useBusiness()
  const queryClient = useQueryClient()
  const save = useMutation({
    mutationFn: (form: FormData) =>
      api<Business>('PUT', `/businesses/${business.id}`, Object.fromEntries(form)),
    onSuccess: (updated) => {
      queryClient.setQueryData(businessKey(business.id), updated)
      return queryClient.invalidateQueries({ queryKey: ME_KEY })
    },
  })
  const timezones = { [business.timezone]: business.timezone, ...TIMEZONES }
  const types =
    business.business_type && !BUSINESS_TYPES.includes(business.business_type)
      ? [business.business_type, ...BUSINESS_TYPES]
      : BUSINESS_TYPES

  return (
    <SettingsCard
      title="Datos del negocio"
      subtitle="Esta información aparece en tus cortes de caja y tickets."
    >
      <form
        className="space-y-5"
        onChange={() => save.reset()}
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate(new FormData(event.currentTarget))
        }}
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <Input
            label="Nombre del negocio"
            name="name"
            defaultValue={business.name}
            maxLength={100}
            required
          />
          <Select label="Giro del negocio" name="business_type" defaultValue={business.business_type}>
            <option value="">Elige uno</option>
            {types.map((type) => (
              <option key={type}>{type}</option>
            ))}
          </Select>
          <Input
            label="Teléfono de contacto"
            name="phone"
            type="tel"
            autoComplete="tel"
            placeholder="Ej. 55 4123 8910"
            defaultValue={business.phone}
            maxLength={30}
          />
          <Input
            label="Dirección"
            name="address"
            autoComplete="street-address"
            placeholder="Calle, número, colonia y ciudad"
            defaultValue={business.address}
            maxLength={200}
          />
          <Select label="Zona horaria" name="timezone" defaultValue={business.timezone}>
            {Object.entries(timezones).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Select label="Moneda" name="currency" defaultValue={business.currency}>
            <option value="MXN">Peso mexicano (MXN)</option>
            <option value="USD">Dólar estadounidense (USD)</option>
          </Select>
        </div>
        <ErrorNote error={save.error} />
        <div className="flex flex-wrap items-center justify-end gap-4 border-t border-line pt-5">
          <p role="status" className="text-sm font-medium text-brand">
            {save.isSuccess && <span className="animate-enter inline-block">Cambios guardados</span>}
          </p>
          <button type="submit" className={PRIMARY_BUTTON} disabled={save.isPending}>
            <Icon name="save" className="size-5" />
            {save.isPending ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </div>
      </form>
    </SettingsCard>
  )
}

/** Ajustes del dueño: datos del negocio y su equipo. */
export function SettingsSection({ me }: { me: Me }) {
  const business = useBusiness()
  if (business.role !== 'owner') return <Navigate to=".." relative="path" replace />
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="font-display text-[28px] leading-tight font-bold lg:text-4xl">Ajustes</h1>
        <p className="mt-1 text-sm text-muted">
          Actualiza los datos de tu negocio y administra quién puede entrar a la caja.
        </p>
      </header>
      <BusinessForm />
      <TeamSection me={me} />
      <ReportsSection />
      <VersionSection />
    </div>
  )
}

function formatReleaseDate(date: string) {
  return new Date(`${date}T12:00:00`).toLocaleDateString('es-MX', { dateStyle: 'long' })
}

/** Qué versión de Gusgear está abierta y qué trae de nuevo. */
export function VersionSection() {
  const [current, ...older] = VERSIONS
  return (
    <SettingsCard
      title="Versión"
      subtitle={`Gusgear ${current.version} · publicada el ${formatReleaseDate(current.date)}`}
    >
      <div className="space-y-2">
        <h3 className="font-semibold">Qué hay de nuevo</h3>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {current.changes.map((change) => (
            <li key={change}>{change}</li>
          ))}
        </ul>
      </div>
      {older.length > 0 && (
        <details className="group text-sm">
          <summary className="cursor-pointer font-medium text-muted hover:text-ink">
            Versiones anteriores
          </summary>
          <div className="mt-3 space-y-4">
            {older.map((release) => (
              <div key={release.version} className="space-y-1">
                <p className="font-semibold">
                  {release.version}{' '}
                  <span className="font-normal text-muted">
                    · {formatReleaseDate(release.date)}
                  </span>
                </p>
                <ul className="list-disc space-y-1 pl-5">
                  {release.changes.map((change) => (
                    <li key={change}>{change}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </details>
      )}
    </SettingsCard>
  )
}
