import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import App from './App.tsx'
import { ApiError } from './api/client'
import { ME } from './api/queries'
import '@fontsource-variable/dm-sans'
import './index.css'
import './overview.css'

// A 401 while signed in means the session ended: checking /me again brings up the login form.
function onError(error: Error) {
  const signedIn = queryClient.getQueryState(ME)?.status === 'success'
  if (signedIn && error instanceof ApiError && error.status === 401) {
    void queryClient.resetQueries({ queryKey: ME })
  }
}

const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: {
    queries: {
      retry: (count, error) => !(error instanceof ApiError && error.status >= 400) && count < 2,
    },
  },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
