import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { Toaster } from 'sonner'
import { ApiError } from './api.ts'
import { App } from './App.tsx'
import './index.css'
import { ME_KEY } from './session.ts'

// Si la sesión vence a media tarea, `me` se vuelve a consultar y la app pide iniciar sesión.
function onError(error: Error) {
  if (error instanceof ApiError && error.status === 401) {
    void queryClient.invalidateQueries({ queryKey: ME_KEY })
  }
}

const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: {
    queries: {
      // Reintenta fallas de red, no respuestas claras como "sin permiso".
      retry: (failures, error) =>
        failures < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
      {/* Avisos flotantes (por ejemplo, "Pedido cobrado"). Abajo al centro, arriba de la barra del celular. */}
      <Toaster
        position="bottom-center"
        mobileOffset={{ bottom: 'calc(5.5rem + env(safe-area-inset-bottom))' }}
        toastOptions={{
          style: {
            fontFamily: 'inherit',
            borderRadius: 'var(--radius-card)',
            borderColor: 'var(--color-line)',
            color: 'var(--color-ink)',
          },
          classNames: {
            description: '!text-muted',
            icon: '!text-leaf',
            actionButton: '!bg-brand !text-white',
          },
        }}
      />
    </QueryClientProvider>
  </StrictMode>,
)
