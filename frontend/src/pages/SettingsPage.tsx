import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api, type Business, type Me } from '../api.ts'
import { ME_KEY } from '../session.ts'
import { Button, Card, ErrorNote, Input, Select } from '../ui.tsx'
import { businessKey, useBusiness } from './BusinessPage.tsx'
import { TeamPage } from './TeamPage.tsx'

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

export function SettingsPage() {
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

  return (
    <Card title="Datos del negocio">
      <form
        className="space-y-4"
        onChange={() => save.reset()}
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate(new FormData(event.currentTarget))
        }}
      >
        <Input label="Nombre" name="name" defaultValue={business.name} maxLength={100} required />
        <Select label="Moneda" name="currency" defaultValue={business.currency}>
          <option value="MXN">Peso mexicano (MXN)</option>
          <option value="USD">Dólar estadounidense (USD)</option>
        </Select>
        <Select label="Zona horaria" name="timezone" defaultValue={business.timezone}>
          {Object.entries(timezones).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <ErrorNote error={save.error} />
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={save.isPending}>
            Guardar
          </Button>
          <p role="status" className="text-sm text-brand">
            {save.isSuccess && 'Cambios guardados'}
          </p>
        </div>
      </form>
    </Card>
  )
}

/** Sección Ajustes del dueño: datos del negocio y su equipo. */
export function SettingsSection({ me }: { me: Me }) {
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="font-display text-[28px] leading-tight font-bold lg:text-4xl">Ajustes</h1>
      <SettingsPage />
      <TeamPage me={me} />
    </div>
  )
}
