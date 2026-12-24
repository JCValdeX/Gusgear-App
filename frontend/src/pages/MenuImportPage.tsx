import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, type Category } from '../api.ts'
import { ErrorNote, Icon, Loading, type IconName } from '../ui.tsx'
import { useBusiness } from './BusinessPage.tsx'
import { categoriesKey, PRIMARY_LINK, productsKey, SECONDARY_LINK, useMenu } from './MenuPage.tsx'
import { parsePrice, shrinkPhoto } from './ProductPage.tsx'

type Detected = { name: string; category: string; price_cents: number | null; description: string }
type Row = { include: boolean; name: string; category: string; price: string; description: string }

const MAX_PDF_BYTES = 10 * 1024 * 1024
const FIELD =
  'block min-h-12 w-full rounded-xl border bg-white px-4 text-base focus:outline-2 focus:outline-offset-1 focus:outline-leaf'
const TIPS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'sun', title: 'Buena luz', text: 'Evita sombras sobre las letras.' },
  { icon: 'tag', title: 'Precios visibles', text: 'Que se distinga cada platillo y su precio.' },
  { icon: 'notes', title: 'Edita antes de guardar', text: 'Podrás corregir cualquier dato después.' },
]

/** Subir una foto o PDF del menú: la IA lo lee y la persona revisa antes de guardar. */
export function MenuImportPage() {
  const business = useBusiness()
  const { categories } = useMenu(business)
  const [file, setFile] = useState<File | null>(null)
  const [rows, setRows] = useState<Row[] | null>(null)

  const read = useMutation({
    mutationFn: async (chosen: File) => {
      let body: Blob = chosen
      if (chosen.type === 'application/pdf') {
        if (chosen.size > MAX_PDF_BYTES) throw new Error('El PDF pesa demasiado: máximo 10 MB.')
      } else if (chosen.type.startsWith('image/')) {
        // Más grande que las fotos de productos, para que se lean las letras chicas.
        body = await shrinkPhoto(chosen, 2000)
      } else {
        throw new Error('Elige una foto (JPG o PNG) o un archivo PDF.')
      }
      return api<Detected[]>('POST', `/businesses/${business.id}/menu-import/read`, body)
    },
    onSuccess: (detected) =>
      setRows(
        detected.map((d) => ({
          include: true,
          name: d.name,
          category: d.category,
          price: d.price_cents === null ? '' : (d.price_cents / 100).toFixed(2),
          description: d.description,
        })),
      ),
  })

  const start = (chosen: File) => {
    setFile(chosen)
    read.mutate(chosen)
  }
  const restart = () => {
    setRows(null)
    setFile(null)
    read.reset()
  }

  if (rows && file && categories.data) {
    return <Review fileName={file.name} rows={rows} setRows={setRows} categories={categories.data} onBack={restart} />
  }
  if (rows) return <Loading />
  if (read.isPending && file) return <Reading file={file} />
  if (read.isError) {
    return (
      <Shell back={<BackToMenu />} title="Subir menú con foto o PDF">
        <section className="flex flex-col items-center gap-4 rounded-card border border-line bg-white p-8 text-center shadow-sm">
          <span className="grid size-16 place-items-center rounded-full bg-red-50 text-red-800">
            <Icon name="photo" className="size-8" />
          </span>
          <div className="max-w-md space-y-1">
            <h2 className="font-display text-2xl font-semibold">No pudimos leer tu menú</h2>
            <p role="alert" className="text-sm text-pretty text-muted">
              {read.error.message}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <button type="button" className={PRIMARY_LINK} onClick={restart}>
              Intentar otra vez
            </button>
            <Link to="../nuevo" relative="path" className={SECONDARY_LINK}>
              <Icon name="add" className="size-5" />
              Agregar a mano
            </Link>
          </div>
        </section>
      </Shell>
    )
  }
  return <Pick onFile={start} />
}

function Shell({
  back,
  title,
  subtitle,
  children,
}: {
  back: ReactNode
  title: string
  subtitle?: string
  children: ReactNode
}) {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <header>
        <div className="flex flex-wrap items-center gap-3">
          {back}
          <h1 className="font-display text-[28px] leading-tight font-bold lg:text-4xl">{title}</h1>
        </div>
        {subtitle && <p className="mt-2 text-sm text-pretty text-muted">{subtitle}</p>}
      </header>
      {children}
    </div>
  )
}

function BackToMenu() {
  return (
    <Link to=".." relative="path" className={SECONDARY_LINK}>
      <Icon name="back" className="size-5" />
      Menú
    </Link>
  )
}

function Pick({ onFile }: { onFile: (file: File) => void }) {
  const fileInput = useRef<HTMLInputElement>(null)
  const cameraInput = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const take = (files: FileList | null) => {
    if (files?.[0]) onFile(files[0])
  }

  return (
    <Shell
      back={<BackToMenu />}
      title="Subir menú con foto o PDF"
      subtitle="Sube una foto de tu menú o un archivo PDF. Leemos tus productos y precios para que solo los revises."
    >
      <section
        onDragOver={(event) => {
          event.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setDragging(false)
          take(event.dataTransfer.files)
        }}
        className={`flex flex-col items-center gap-4 rounded-card border-2 border-dashed p-8 text-center lg:p-12 ${
          dragging ? 'border-leaf bg-brand-soft' : 'border-line bg-white'
        }`}
      >
        <span className="grid size-18 place-items-center rounded-full bg-brand-soft text-brand">
          <Icon name="upload" className="size-9" />
        </span>
        <div className="space-y-1">
          <h2 className="font-display text-2xl font-semibold">Elige una foto o PDF de tu menú</h2>
          <p className="text-sm text-muted">Aceptamos fotos JPG, PNG o archivos PDF de hasta 10 MB.</p>
        </div>
        <div className="flex flex-wrap justify-center gap-3">
          <button type="button" className={PRIMARY_LINK} onClick={() => fileInput.current?.click()}>
            <Icon name="folder" className="size-5" />
            Elegir archivo
          </button>
          <button type="button" className={SECONDARY_LINK} onClick={() => cameraInput.current?.click()}>
            <Icon name="camera" className="size-5" />
            Tomar foto
          </button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          hidden
          onChange={(event) => take(event.target.files)}
        />
        <input
          ref={cameraInput}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(event) => take(event.target.files)}
        />
      </section>

      <ul className="grid gap-3 sm:grid-cols-3">
        {TIPS.map((tip) => (
          <li key={tip.title} className="flex gap-3 rounded-card border border-line bg-white p-4">
            <Icon name={tip.icon} className="size-6 text-brand" />
            <span>
              <span className="block font-medium">{tip.title}</span>
              <span className="block text-sm text-muted">{tip.text}</span>
            </span>
          </li>
        ))}
      </ul>
    </Shell>
  )
}

function Reading({ file }: { file: File }) {
  const preview = usePreview(file.type.startsWith('image/') ? file : null)
  return (
    <Shell back={<BackToMenu />} title="Subir menú con foto o PDF">
      <section
        aria-live="polite"
        className="flex flex-col items-center gap-5 rounded-card border border-line bg-white p-8 text-center shadow-sm lg:p-12"
      >
        {preview ? (
          <img src={preview} alt="" className="h-40 rounded-xl border border-line object-cover" />
        ) : (
          <span className="flex items-center gap-2 rounded-xl bg-sand px-4 py-3 text-sm">
            <Icon name="upload" className="size-5 text-brand" />
            {file.name}
          </span>
        )}
        <span className="size-10 animate-spin rounded-full border-4 border-brand-soft border-t-brand" />
        <div className="space-y-1">
          <h2 className="font-display text-2xl font-semibold">Estamos leyendo tu menú…</h2>
          <p className="text-sm text-muted">Esto tarda unos segundos. No cierres esta página.</p>
        </div>
      </section>
    </Shell>
  )
}

function Review({
  fileName,
  rows,
  setRows,
  categories,
  onBack,
}: {
  fileName: string
  rows: Row[]
  setRows: (rows: Row[]) => void
  categories: Category[]
  onBack: () => void
}) {
  const business = useBusiness()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const ids = useId()
  const [checked, setChecked] = useState(false)

  // Primero las categorías que ya tiene el negocio; luego las nuevas que encontró la IA.
  const existing = categories.map((c) => c.name)
  const known = new Set(existing.map((name) => name.toLocaleLowerCase('es')))
  const options = [...existing]
  for (const row of rows) {
    const key = row.category.toLocaleLowerCase('es')
    if (row.category && !known.has(key)) {
      known.add(key)
      options.push(row.category)
    }
  }

  const selected = rows.filter((r) => r.include)
  const isWrong = (row: Row) => row.include && (!row.name.trim() || parsePrice(row.price) === null)
  const update = (index: number, change: Partial<Row>) =>
    setRows(rows.map((row, i) => (i === index ? { ...row, ...change } : row)))

  const save = useMutation({
    mutationFn: () =>
      api('POST', `/businesses/${business.id}/menu-import`, {
        products: selected.map((row) => ({
          name: row.name,
          category: row.category || null,
          price_cents: parsePrice(row.price),
          description: row.description,
        })),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: productsKey(business.id) })
      void queryClient.invalidateQueries({ queryKey: categoriesKey(business.id) })
      void navigate('..', { relative: 'path' })
    },
  })
  const wrongCount = rows.filter(isWrong).length

  return (
    <Shell
      back={
        <button type="button" className={SECONDARY_LINK} onClick={onBack}>
          <Icon name="back" className="size-5" />
          Volver
        </button>
      }
      title="Revisa tu menú"
      subtitle={`Encontramos ${rows.length} ${rows.length === 1 ? 'producto' : 'productos'} en ${fileName}. Corrige lo que haga falta antes de guardar.`}
    >
      <ul className="space-y-3">
        {rows.map((row, index) => {
          const wrongName = row.include && !row.name.trim()
          const wrongPrice = row.include && parsePrice(row.price) === null
          return (
            <li
              key={index}
              className={`flex gap-3 rounded-card border bg-white p-4 shadow-sm sm:gap-4 ${
                row.include ? 'border-line' : 'border-line opacity-60'
              }`}
            >
              <input
                type="checkbox"
                checked={row.include}
                onChange={(event) => update(index, { include: event.target.checked })}
                aria-label={`Incluir ${row.name || 'este producto'}`}
                className="mt-3 size-6 shrink-0 accent-brand"
              />
              <div className="min-w-0 flex-1 space-y-3">
                <div className="grid gap-3 sm:grid-cols-[2fr_1.5fr_1fr]">
                  <label>
                    <span className="sr-only">Nombre</span>
                    <input
                      value={row.name}
                      maxLength={100}
                      placeholder="Nombre del producto"
                      onChange={(event) => update(index, { name: event.target.value })}
                      aria-invalid={checked && wrongName}
                      className={`${FIELD} ${checked && wrongName ? 'border-amber-500' : 'border-line'}`}
                    />
                  </label>
                  <label>
                    <span className="sr-only">Categoría</span>
                    <select
                      value={row.category}
                      onChange={(event) => update(index, { category: event.target.value })}
                      className={`${FIELD} border-line`}
                    >
                      {options.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                      <option value="">Sin categoría</option>
                    </select>
                  </label>
                  <div>
                    <label className="relative block">
                      <span className="sr-only">Precio</span>
                      <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted">
                        $
                      </span>
                      <input
                        value={row.price}
                        inputMode="decimal"
                        placeholder="0.00"
                        onChange={(event) => update(index, { price: event.target.value })}
                        aria-invalid={wrongPrice}
                        aria-describedby={wrongPrice ? `${ids}-${index}-price` : undefined}
                        className={`${FIELD} pl-8 tabular-nums ${
                          wrongPrice ? 'border-amber-500 bg-amber-50' : 'border-line'
                        }`}
                      />
                    </label>
                    {wrongPrice && (
                      <p id={`${ids}-${index}-price`} className="mt-1 text-sm text-amber-800">
                        Revisa este precio
                      </p>
                    )}
                  </div>
                </div>
                <label className="block">
                  <span className="sr-only">Descripción</span>
                  <input
                    value={row.description}
                    maxLength={300}
                    placeholder="Descripción opcional (ej. ingredientes o porción)"
                    onChange={(event) => update(index, { description: event.target.value })}
                    className={`${FIELD} border-line bg-sand`}
                  />
                </label>
              </div>
            </li>
          )
        })}
      </ul>

      <footer className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-white p-4 shadow-md lg:bottom-6">
        <p className="font-semibold tabular-nums">
          {selected.length} {selected.length === 1 ? 'producto seleccionado' : 'productos seleccionados'}
        </p>
        <div className="flex flex-wrap gap-3">
          <Link to=".." relative="path" className={SECONDARY_LINK}>
            Cancelar
          </Link>
          <button
            type="button"
            className={`${PRIMARY_LINK} disabled:opacity-60`}
            disabled={selected.length === 0 || save.isPending}
            onClick={() => {
              setChecked(true)
              if (wrongCount === 0) save.mutate()
            }}
          >
            <Icon name="check" className="size-5" />
            {save.isPending ? 'Guardando…' : 'Guardar en mi menú'}
          </button>
        </div>
        {checked && wrongCount > 0 && (
          <p role="alert" className="w-full rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {wrongCount === 1
              ? 'A un producto le falta el nombre o el precio. Corrígelo o quítale la palomita.'
              : `A ${wrongCount} productos les falta el nombre o el precio. Corrígelos o quítales la palomita.`}
          </p>
        )}
        <div className="w-full empty:hidden">
          <ErrorNote error={save.error} />
        </div>
      </footer>
    </Shell>
  )
}

function usePreview(file: File | null) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!file) return setUrl(null)
    const objectUrl = URL.createObjectURL(file)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])
  return url
}
