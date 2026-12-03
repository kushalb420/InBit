import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/fraunces/full.css'
import '@fontsource-variable/fraunces/full-italic.css'
import '@fontsource-variable/dm-sans/index.css'
import '@fontsource/dm-mono/400.css'
import '@fontsource/dm-mono/500.css'
import './styles.css'
import { App } from './App'
import { setUpApp } from './install'
import { captureReturn } from './lib/googleRedirect'
import { SocialProvider } from './social'
import { FirstSignIn } from './screens/FirstSignIn'
import { StoreProvider } from './store'

setUpApp()
captureReturn()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <SocialProvider>
        <FirstSignIn>
          <App />
        </FirstSignIn>
      </SocialProvider>
    </StoreProvider>
  </StrictMode>,
)
