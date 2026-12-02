import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import './styles/greenfield.css'
import '@fontsource-variable/inter'
import '@fontsource-variable/bricolage-grotesque'
import './styles/ems-theme.css'

// Campus Forest theme (src/styles/ems-theme.css); remove this line to fall back to the earlier look.
document.body.classList.add('gf-ems')
import { installSessionGuard } from './services/sessionGuard'

installSessionGuard()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
