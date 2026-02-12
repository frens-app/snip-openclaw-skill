import { notFound } from "next/navigation"
import { TestClient } from "./TestClient"

export default function TestPage() {
  if (process.env.NODE_ENV !== "development") {
    notFound()
  }

  return <TestClient />
}
