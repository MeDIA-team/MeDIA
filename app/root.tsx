import type { ReactNode } from "react"
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router"

import { ExportFrame } from "~/components/export-tsv"
import { useHydratedAttribute } from "~/hydrated"

import type { Route } from "./+types/root"

import "./app.css"

/** The title of a page that has no title of its own, for example the page of an error. */
export function meta() {
  return [{ title: "MeDIA" }]
}

export function Layout({ children }: { children: ReactNode }) {
  useHydratedAttribute()
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ExportFrame />
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  )
}

export default function App() {
  return <Outlet />
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : "The page failed to load."
  return (
    <main className="p-8">
      <h1 className="text-2xl font-bold">{message}</h1>
    </main>
  )
}
