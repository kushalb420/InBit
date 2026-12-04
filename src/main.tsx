import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/fraunces/full.css'
import '@fontsource-variable/fraunces/full-italic.css'
import '@fontsource-variable/dm-sans/index.css'
import '@fontsource/dm-mono/400.css'
import '@fontsource/dm-mono/500.css'
import './styles.css'
import { App } from './App'
import { Handoff } from './components/Handoff'
import { UpdateBanner } from './components/UpdateBanner'
import { NATIVE, setUpApp } from './install'
import { appLink, captureReturn, listenForApp } from './lib/googleRedirect'
import { SocialProvider } from './social'
import { FirstSignIn } from './screens/FirstSignIn'
import { StoreProvider } from './store'

const root = createRoot(document.getElementById('root')!)
// A browser opened by the Android app to sign in only has to hand the answer back.
const back = NATIVE ? null : appLink(location.hash)

if (back) {
  history.replaceState(null, '', location.pathname)
  root.render(<Handoff link={back} />)
} else {
  setUpApp()
  captureReturn()
  if (NATIVE) listenForApp()
  root.render(
    <StrictMode>
      <StoreProvider>
        <SocialProvider>
          <FirstSignIn>
            <App />
          </FirstSignIn>
          <UpdateBanner />
        </SocialProvider>
      </StoreProvider>
    </StrictMode>,
  )
}
