import { render } from 'preact'
import { registerServiceWorker } from './adapters/pwa/serviceWorker.ts'
import './ui/tokens.css'
import './ui/app.css'
import { App } from './ui/App.tsx'

const root = document.getElementById('app')
if (root !== null) render(<App />, root)

registerServiceWorker()
