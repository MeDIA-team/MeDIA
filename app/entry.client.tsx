import { startTransition, StrictMode } from "react"
import { hydrateRoot } from "react-dom/client"
import { HydratedRouter } from "react-router/dom"

// A view makes the address of each link from the state of the move to another URL. With
// `useTransitions`, the page gets this state at once, and renders the result of the move
// later. Without it, the page gets this state only with a transition, so a press during a
// long render uses an address that does not have the change from before.
startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <HydratedRouter useTransitions />
    </StrictMode>,
  )
})
