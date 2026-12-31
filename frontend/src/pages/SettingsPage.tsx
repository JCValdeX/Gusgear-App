import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Navigate } from 'react-router'
import { api, type Business, type Me } from '../api.ts'
import { ME_KEY } from '../session.ts'
import { ErrorNote, formatMoney, Icon, Input, Select } from '../ui.tsx'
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
    // El servidor pide todos los datos: la comisión va como está para no borrarla.
    mutationFn: (form: FormData) =>
      api<Business>('PUT', `/businesses/${business.id}`, {
        card_fee_enabled: business.card_fee_enabled,
        card_fee_bp: business.card_fee_bp,
        card_fee_to_customer: business.card_fee_to_customer,
        ...Object.fromEntries(form),
      }),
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
          <Select
            label="Giro del negocio"
            name="business_type"
            defaultValue={business.business_type}
          >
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
            {save.isSuccess && (
              <span className="animate-enter inline-block">Cambios guardados</span>
            )}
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

/** Comisión que cobra la terminal por cada pago con tarjeta, y quién la paga. */
function CardFeeForm() {
  const business = useBusiness()
  const queryClient = useQueryClient()
  const [enabled, setEnabled] = useState(business.card_fee_enabled)
  const [percent, setPercent] = useState(String(business.card_fee_bp / 100))
  const [toCustomer, setToCustomer] = useState(business.card_fee_to_customer)
  const bp = Math.round(Number(percent) * 100)
  // Apagado se guarda el % que haya; si no es válido, el que ya estaba.
  const valid = !enabled || (percent.trim() !== '' && Number.isFinite(bp) && bp >= 0 && bp <= 1000)
  const savedBp =
    enabled || (Number.isFinite(bp) && bp >= 0 && bp <= 1000) ? bp : business.card_fee_bp
  const save = useMutation({
    mutationFn: () =>
      api<Business>('PUT', `/businesses/${business.id}`, {
        name: business.name,
        currency: business.currency,
        timezone: business.timezone,
        business_type: business.business_type,
        phone: business.phone,
        address: business.address,
        card_fee_enabled: enabled,
        card_fee_bp: savedBp,
        card_fee_to_customer: toCustomer,
      }),
    onSuccess: (updated) => queryClient.setQueryData(businessKey(business.id), updated),
  })
  // Ejemplo con una venta de $100, igual que lo calcula el servidor al cobrar.
  const sale = 10000
  const surcharge = toCustomer ? Math.round((sale * bp) / 10000) : 0
  const fee = Math.round(((sale + surcharge) * bp) / 10000)
  const money = (cents: number) => formatMoney(cents, business.currency)
  const choice = (value: boolean, title: string, text: string) => (
    <label
      className={`flex cursor-pointer gap-3 rounded-xl border p-4 transition-colors ${
        toCustomer === value ? 'border-brand bg-soft' : 'border-line'
      } ${enabled ? '' : 'cursor-not-allowed'}`}
    >
      <input
        type="radio"
        name="card_fee_to_customer"
        className="mt-1 accent-brand"
        checked={toCustomer === value}
        disabled={!enabled}
        onChange={() => {
          setToCustomer(value)
          save.reset()
        }}
      />
      <span>
        <span className="block font-medium">{title}</span>
        <span className="text-sm text-muted">{text}</span>
      </span>
    </label>
  )

  return (
    <SettingsCard
      title="Pagos con tarjeta"
      subtitle="Si tu terminal te cobra un porcentaje por cada venta, prende esta opción."
      action={
        <label className="flex cursor-pointer items-center gap-3">
          <span className="text-sm font-medium">{enabled ? 'Prendido' : 'Apagado'}</span>
          <input
            type="checkbox"
            role="switch"
            aria-label="Cobrar comisión de la terminal"
            className="peer sr-only"
            checked={enabled}
            onChange={(event) => {
              setEnabled(event.target.checked)
              save.reset()
            }}
          />
          <span
            aria-hidden="true"
            className="relative h-7 w-12 rounded-full bg-line transition-colors duration-200 peer-checked:bg-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-leaf after:absolute after:top-1 after:left-1 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform after:duration-200 after:ease-[var(--ease-out)] peer-checked:after:translate-x-5"
          />
        </label>
      }
    >
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault()
          if (valid) save.mutate()
        }}
      >
        <fieldset
          disabled={!enabled}
          className={`space-y-5 transition-opacity duration-200 ${enabled ? '' : 'opacity-50'}`}
        >
          <div className="max-w-xs">
            <Input
              label="Comisión de la terminal"
              name="card_fee_percent"
              type="number"
              inputMode="decimal"
              min={0}
              max={10}
              step={0.01}
              value={percent}
              onChange={(event) => {
                setPercent(event.target.value)
                save.reset()
              }}
              end={<span className="text-muted">%</span>}
              hint="Entre 0 y 10 %. Ej. 3.5"
              required
            />
          </div>
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <legend className="mb-2 text-sm font-medium">¿Quién paga la comisión?</legend>
            {choice(
              true,
              'Mi cliente',
              'Se suma al total cuando paga con tarjeta y aparece en su ticket.',
            )}
            {choice(
              false,
              'Mi negocio',
              'El cliente paga lo mismo; la comisión se descuenta en tu resumen.',
            )}
          </fieldset>
          {enabled && valid && bp > 0 && (
            <p className="rounded-xl bg-sand p-4 text-sm">
              Una venta de {money(sale)} con tarjeta: tu cliente paga{' '}
              <b>{money(sale + surcharge)}</b>, la terminal se queda <b>{money(fee)}</b> y a ti te
              llegan <b>{money(sale + surcharge - fee)}</b>.
            </p>
          )}
        </fieldset>
        {!enabled && (
          <p className="text-sm text-muted">
            Apagado: los pagos con tarjeta se cobran sin comisión.
          </p>
        )}
        <ErrorNote error={save.error} />
        <div className="flex flex-wrap items-center justify-end gap-4 border-t border-line pt-5">
          <p role="status" className="text-sm font-medium text-brand">
            {save.isSuccess && (
              <span className="animate-enter inline-block">Cambios guardados</span>
            )}
          </p>
          <button type="submit" className={PRIMARY_BUTTON} disabled={save.isPending || !valid}>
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
      <CardFeeForm />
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
