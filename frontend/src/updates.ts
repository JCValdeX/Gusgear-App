import { useEffect } from 'react'
import { toast } from 'sonner'

const CHECK_EVERY_MS = 5 * 60 * 1000

/**
 * Avisa cuando se publicó una versión nueva mientras la app estaba abierta (por ejemplo, la
 * tablet de la caja que nunca se cierra). No recarga sola: podría haber un pedido a medias.
 */
export function useUpdateNotice() {
  useEffect(() => {
    if (import.meta.env.DEV) return
    let shown = false
    const check = async () => {
      if (shown || document.visibilityState !== 'visible') return
      try {
        const response = await fetch('/version.json', { cache: 'no-store' })
        if (!response.ok) return
        const { build } = (await response.json()) as { build?: string }
        if (!build || build === __APP_BUILD__) return
        shown = true
        toast('Hay una versión nueva de Gusgear', {
          id: 'nueva-version',
          description: 'Actualiza para ver lo más reciente.',
          duration: Infinity,
          action: { label: 'Actualizar', onClick: () => window.location.reload() },
        })
      } catch {
        // Sin internet: se vuelve a revisar en la siguiente vuelta.
      }
    }
    const timer = setInterval(check, CHECK_EVERY_MS)
    // Al volver a la pestaña o desbloquear la tablet, se revisa enseguida.
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
}
