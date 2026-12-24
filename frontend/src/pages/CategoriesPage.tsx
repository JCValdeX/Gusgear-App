import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, type Category } from '../api.ts'
import { Button, ErrorNote, Icon, Input, Loading, ConfirmDialog } from '../ui.tsx'
import { useBusiness } from './BusinessPage.tsx'
import { categoriesKey, productsKey, SECONDARY_LINK, useMenu } from './MenuPage.tsx'

/** El dueño crea, renombra, ordena y borra sus categorías. */
export function CategoriesPage() {
  const business = useBusiness()
  const { products, categories, error } = useMenu(business)
  const queryClient = useQueryClient()
  const base = `/businesses/${business.id}`
  const refresh = () => queryClient.invalidateQueries({ queryKey: categoriesKey(business.id) })

  const create = useMutation({
    mutationFn: (name: string) => api<Category>('POST', `${base}/categories`, { name }),
    onSuccess: refresh,
  })
  const reorder = useMutation({
    mutationFn: (ids: string[]) => api<Category[]>('PUT', `${base}/category-order`, { ids }),
    onMutate: (ids) => {
      // Se mueve al instante; si falla, se vuelve a cargar el orden real.
      const byId = new Map(categories.data?.map((c) => [c.id, c]))
      queryClient.setQueryData(
        categoriesKey(business.id),
        ids.map((id) => byId.get(id)),
      )
    },
    onSettled: refresh,
  })

  if (error) return <ErrorNote error={error} />
  if (!products.data || !categories.data) return <Loading shape="list" />
  const list = categories.data
  const counts = new Map<string, number>()
  for (const product of products.data) {
    if (product.category_id) counts.set(product.category_id, (counts.get(product.category_id) ?? 0) + 1)
  }

  const move = (index: number, step: number) => {
    const ids = list.map((c) => c.id)
    const [moved] = ids.splice(index, 1)
    ids.splice(index + step, 0, moved!)
    reorder.mutate(ids)
  }

  return (
    <section className="mx-auto w-full max-w-lg space-y-6 rounded-card border border-line bg-white p-6 shadow-sm sm:p-8">
      <header className="flex flex-wrap items-center gap-3">
        <Link to=".." relative="path" className={SECONDARY_LINK}>
          <Icon name="back" className="size-5" />
          Menú
        </Link>
        <h1 className="font-display text-2xl font-semibold">Categorías</h1>
      </header>
      <p className="text-sm text-muted">
        Agrupan tus productos en el menú y en la caja, por ejemplo Tacos, Bebidas o Postres. Usa
        las flechas para cambiar el orden.
      </p>

      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          const form = event.currentTarget
          const name = String(new FormData(form).get('name'))
          create.mutate(name, { onSuccess: () => form.reset() })
        }}
      >
        <div className="flex-1">
          <Input label="Nueva categoría" name="name" placeholder="Postres" maxLength={60} required />
        </div>
        <Button type="submit" className="min-h-12 rounded-xl" disabled={create.isPending}>
          Agregar
        </Button>
      </form>
      <ErrorNote error={create.error ?? reorder.error} />

      {list.length === 0 ? (
        <p className="rounded-xl bg-sand p-4 text-center text-sm text-muted">
          Todavía no tienes categorías.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {list.map((category, index) => (
            <CategoryRow
              key={category.id}
              category={category}
              products={counts.get(category.id) ?? 0}
              onUp={index > 0 ? () => move(index, -1) : undefined}
              onDown={index < list.length - 1 ? () => move(index, 1) : undefined}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

function CategoryRow({
  category,
  products,
  onUp,
  onDown,
}: {
  category: Category
  products: number
  onUp?: () => void
  onDown?: () => void
}) {
  const business = useBusiness()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const url = `/businesses/${business.id}/categories/${category.id}`
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: productsKey(business.id) })
    return queryClient.invalidateQueries({ queryKey: categoriesKey(business.id) })
  }
  const rename = useMutation({
    mutationFn: (name: string) => api<Category>('PUT', url, { name }),
    onSuccess: () => {
      setEditing(false)
      return refresh()
    },
  })
  const [confirming, setConfirming] = useState(false)
  const remove = useMutation({ mutationFn: () => api('DELETE', url), onSuccess: refresh })

  const iconButton =
    'grid size-11 place-items-center rounded-xl text-muted hover:bg-sand hover:text-ink disabled:invisible'

  return (
    <li className="space-y-2 py-3">
      {editing ? (
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            rename.mutate(String(new FormData(event.currentTarget).get('name')))
          }}
        >
          <div className="flex-1">
            <Input
              label={`Nuevo nombre para ${category.name}`}
              name="name"
              defaultValue={category.name}
              maxLength={60}
              required
              autoFocus
            />
          </div>
          <Button type="submit" className="min-h-12 rounded-xl" disabled={rename.isPending}>
            Guardar
          </Button>
          <Button look="secondary" className="min-h-12 rounded-xl" onClick={() => setEditing(false)}>
            Cancelar
          </Button>
        </form>
      ) : (
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <p className="font-medium wrap-break-word">{category.name}</p>
            <p className="text-[13px] text-muted">
              {products === 1 ? '1 producto' : `${products} productos`}
            </p>
          </div>
          <button type="button" className={iconButton} disabled={!onUp} onClick={onUp} aria-label={`Subir ${category.name}`}>
            <Icon name="up" className="size-5" />
          </button>
          <button type="button" className={iconButton} disabled={!onDown} onClick={onDown} aria-label={`Bajar ${category.name}`}>
            <Icon name="down" className="size-5" />
          </button>
          <button type="button" className={iconButton} onClick={() => setEditing(true)} aria-label={`Renombrar ${category.name}`}>
            <Icon name="edit" className="size-5" />
          </button>
          <button
            type="button"
            className={`${iconButton} hover:text-red-800`}
            disabled={remove.isPending}
            aria-label={`Borrar ${category.name}`}
            onClick={() => setConfirming(true)}
          >
            <Icon name="trash" className="size-5" />
          </button>
        </div>
      )}
      {confirming && (
        <ConfirmDialog
          title={`¿Borrar la categoría “${category.name}”?`}
          message={
            products > 0
              ? `Sus ${products === 1 ? 'producto quedará' : `${products} productos quedarán`} en “Sin categoría”.`
              : 'No tiene productos.'
          }
          confirmLabel="Sí, borrar"
          busy={remove.isPending}
          onConfirm={() => remove.mutate(undefined, { onSettled: () => setConfirming(false) })}
          onCancel={() => setConfirming(false)}
        />
      )}
      <ErrorNote error={rename.error ?? remove.error} />
    </li>
  )
}
