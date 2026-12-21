import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import App from './App'
import ErreurInattendue from './pages/ErreurInattendue'
import './index.css'

// Routeur « data » de react-router : le seul qui permet de retenir le bouton « Retour » (useGardeSortie). Les adresses restent dans App.
const routeur = createBrowserRouter([{ path: '*', element: <App />, errorElement: <ErreurInattendue /> }])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={routeur} />
  </StrictMode>,
)
