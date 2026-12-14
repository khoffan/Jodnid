import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { registerServiceWorker } from './common/lib/pwa'
import { listenForInstallPrompt } from './features/webapp/install/store/install.store'
import { BrowserRouter } from 'react-router'

registerServiceWorker()
listenForInstallPrompt()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
