import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App"
import { registerAppServiceWorker } from "./sw-client"
import "./styles/theme.css"

registerAppServiceWorker()

const rootEl = document.getElementById("root")
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
