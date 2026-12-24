import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, type Category, type Product, type ProductInput } from '../api.ts'
import { Button, ErrorNote, Icon, Input, Loading, ConfirmDialog } from '../ui.tsx'
import { useBusiness } from './BusinessPage.tsx'
import {
  categoriesKey,
  photoUrl,
  ProductPhoto,
  productsKey,
  SECONDARY_LINK,
  useMenu,
} from './MenuPage.tsx'

const NEW_CATEGORY = '__new__'
const FIELD =
  'block min-h-12 w-full rounded-xl border border-line bg-white px-4 text-base focus:outline-2 focus:outline-offset-1 focus:outline-leaf'

/** Agregar un producto (sin productId) o editar uno. */
export function ProductPage() {
  const { productId } = useParams()
  const business = useBusiness()
  const { products, categories, error } = useMenu(business)

  if (error) return <ErrorNote error={error} />
  if (!products.data || !categories.data) return <Loading shape="form" />
  const product = productId ? products.data.find((p) => p.id === productId) : undefined
  if (productId && !product) {
    return (
      <Frame title="Producto no encontrado">
        <p className="text-muted">Este producto ya no existe. Quizá alguien más lo borró.</p>
      </Frame>
    )
  }
  return <ProductForm product={product} categories={categories.data} />
}

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mx-auto w-full max-w-lg space-y-6 rounded-card border border-line bg-white p-6 shadow-sm sm:p-8">
      <header className="flex flex-wrap items-center gap-3">
        <Link to=".." relative="path" className={SECONDARY_LINK}>
          <Icon name="back" className="size-5" />
          Menú
        </Link>
        <h1 className="font-display text-2xl font-semibold">{title}</h1>
      </header>
      {children}
    </section>
  )
}

function ProductForm({ product, categories }: { product?: Product; categories: Category[] }) {
  const business = useBusiness()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const ids = useId()
  const fileInput = useRef<HTMLInputElement>(null)
  const base = `/businesses/${business.id}`

  const [category, setCategory] = useState(product ? (product.category_id ?? '') : (categories[0]?.id ?? ''))
  // undefined: no cambia; null: quitar la foto; Blob: foto nueva.
  const [photo, setPhoto] = useState<Blob | null>()
  const [photoError, setPhotoError] = useState<Error | null>(null)
  // Si la foto falla después de crear el producto, reintentar no debe crearlo dos veces.
  const savedId = useRef(product?.id)
  const preview = usePreview(photo)
  const currentPhoto =
    photo === undefined
      ? product?.photo_id && photoUrl(business.id, product.photo_id)
      : preview

  const backToMenu = () => {
    void queryClient.invalidateQueries({ queryKey: productsKey(business.id) })
    void queryClient.invalidateQueries({ queryKey: categoriesKey(business.id) })
    void navigate('..', { relative: 'path' })
  }

  const save = useMutation({
    mutationFn: async (form: FormData) => {
      const price = parsePrice(String(form.get('price')))
      if (price === null) throw new Error('Escribe el precio con números, por ejemplo 25 o 25.50')
      let categoryId: string | null = category || null
      if (category === NEW_CATEGORY) {
        const created = await api<Category>('POST', `${base}/categories`, {
          name: form.get('new_category'),
        })
        categoryId = created.id
        setCategory(created.id)
        void queryClient.invalidateQueries({ queryKey: categoriesKey(business.id) })
      }
      const fields: ProductInput = {
        name: String(form.get('name')),
        description: String(form.get('description')),
        price_cents: price,
        category_id: categoryId,
        is_available: form.get('is_available') === 'on',
      }
      const saved = savedId.current
        ? await api<Product>('PUT', `${base}/products/${savedId.current}`, fields)
        : await api<Product>('POST', `${base}/products`, fields)
      savedId.current = saved.id
      if (photo) {
        await api('PUT', `${base}/products/${saved.id}/photo`, photo)
      } else if (photo === null && saved.photo_id) {
        await api('DELETE', `${base}/products/${saved.id}/photo`)
      }
    },
    onSuccess: backToMenu,
  })

  const [confirming, setConfirming] = useState(false)
  const remove = useMutation({
    mutationFn: () => api('DELETE', `${base}/products/${product?.id}`),
    onSuccess: backToMenu,
  })

  return (
    <Frame title={product ? 'Editar producto' : 'Agregar producto'}>
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate(new FormData(event.currentTarget))
        }}
      >
        <div className="flex items-center gap-4">
          <ProductPhoto src={currentPhoto || null} className="size-20" />
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Foto del producto</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={SECONDARY_LINK}
                onClick={() => fileInput.current?.click()}
              >
                <Icon name="camera" className="size-5" />
                {currentPhoto ? 'Cambiar foto' : 'Agregar foto'}
              </button>
              {currentPhoto && (
                <button
                  type="button"
                  className="min-h-12 rounded-xl px-3 text-sm font-medium text-muted hover:bg-sand"
                  onClick={() => setPhoto(null)}
                >
                  Quitar
                </button>
              )}
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={async (event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                setPhotoError(null)
                if (file) {
                  await shrinkPhoto(file).then(setPhoto, setPhotoError)
                }
              }}
            />
          </div>
        </div>

        <Input
          label="Nombre del producto"
          name="name"
          defaultValue={product?.name}
          placeholder="Taco al pastor"
          maxLength={100}
          required
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor={`${ids}-category`} className="text-sm font-medium">
              Categoría
            </label>
            <select
              id={`${ids}-category`}
              className={`mt-1.5 ${FIELD}`}
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              <option value="">Sin categoría</option>
              <option value={NEW_CATEGORY}>+ Nueva categoría…</option>
            </select>
          </div>
          <div>
            <label htmlFor={`${ids}-price`} className="text-sm font-medium">
              Precio
            </label>
            <div className="relative mt-1.5">
              <span
                aria-hidden="true"
                className="absolute top-1/2 left-4 -translate-y-1/2 text-muted"
              >
                $
              </span>
              <input
                id={`${ids}-price`}
                name="price"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                defaultValue={product && (product.price_cents / 100).toFixed(2)}
                required
                className={`${FIELD} pl-8 tabular-nums`}
              />
            </div>
          </div>
        </div>

        {category === NEW_CATEGORY && (
          <Input
            label="Nombre de la nueva categoría"
            name="new_category"
            placeholder="Por ejemplo: Postres"
            maxLength={60}
            required
            autoFocus
          />
        )}

        <div>
          <label htmlFor={`${ids}-description`} className="text-sm font-medium">
            Descripción corta (opcional)
          </label>
          <textarea
            id={`${ids}-description`}
            name="description"
            rows={2}
            maxLength={300}
            defaultValue={product?.description}
            placeholder="Carne al pastor con piña, cilantro y cebolla."
            className={`mt-1.5 ${FIELD} py-3`}
          />
        </div>

        <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-sand px-4 py-3">
          <span>
            <span className="block text-sm font-medium">Disponible para vender</span>
            <span className="block text-[13px] text-muted">Aparece activo en la caja</span>
          </span>
          <input
            type="checkbox"
            name="is_available"
            defaultChecked={product?.is_available ?? true}
            className="size-6 accent-brand"
          />
        </label>

        <ErrorNote error={photoError ?? save.error ?? remove.error} />

        <div className="space-y-2 pt-1">
          <Button
            type="submit"
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl font-semibold"
            disabled={save.isPending || remove.isPending}
          >
            <Icon name="done" className="size-5" />
            {save.isPending ? 'Guardando…' : product ? 'Guardar cambios' : 'Agregar producto'}
          </Button>
          {product && (
            <button
              type="button"
              disabled={save.isPending || remove.isPending}
              onClick={() => setConfirming(true)}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-red-50 font-medium text-red-800 hover:bg-red-100 disabled:opacity-60"
            >
              <Icon name="trash" className="size-5" />
              Eliminar producto
            </button>
          )}
          {product && confirming && (
            <ConfirmDialog
              title={`¿Eliminar “${product.name}”?`}
              message="Esto no se puede deshacer. Los pedidos anteriores lo conservan con su nombre y precio."
              confirmLabel="Sí, eliminar"
              busy={remove.isPending}
              onConfirm={() => remove.mutate(undefined, { onSettled: () => setConfirming(false) })}
              onCancel={() => setConfirming(false)}
            />
          )}
        </div>
      </form>
    </Frame>
  )
}

/** "25", "25.5", "$1,250.00" → centavos. */
export function parsePrice(text: string): number | null {
  const clean = text.replace(/[$,\s]/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null
  return Math.round(Number(clean) * 100)
}

function usePreview(photo: Blob | null | undefined) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!photo) return setUrl(null)
    const objectUrl = URL.createObjectURL(photo)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [photo])
  return url
}

/** Las fotos del celular pesan varios MB: se achican antes de subirlas. */
export async function shrinkPhoto(file: File, maxSide = 1200): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('No pudimos abrir esa foto. Prueba con otra en JPG o PNG.')
  })
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('No pudimos leer esa foto'))),
      'image/jpeg',
      0.85,
    ),
  )
}
