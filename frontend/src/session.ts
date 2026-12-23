import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { api, ApiError, type Me } from './api.ts'

export const ME_KEY = ['me']

/** `null` significa que no hay sesión iniciada. */
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: () =>
      api<Me>('GET', '/auth/me').catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 401) return null
        throw error
      }),
  })
}

/** Cambia de persona y olvida los datos de la anterior. */
export function switchSession(queryClient: QueryClient, me: Me | null) {
  // No usar clear(): quitaría `me` mientras la pantalla lo está observando y no se actualizaría.
  queryClient.setQueryData(ME_KEY, me)
  queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== ME_KEY[0] })
}

export function useLogout() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return useMutation({
    mutationFn: () => api('POST', '/auth/logout'),
    onSuccess: () => {
      switchSession(queryClient, null)
      void navigate('/', { replace: true })
    },
  })
}
