import { useCallback } from "react"
import { useAuth } from "./useAuth"
import { apiFetch } from "../lib/api"

type ApiOptions = Omit<RequestInit, "body"> & {
  body?: Record<string, unknown> | null
}

export function useApi() {
  const { token } = useAuth()

  const call = useCallback(
    async <T,>(path: string, options: ApiOptions = {}) => {
      return apiFetch<T>(path, {
        ...options,
        token
      })
    },
    [token]
  )

  return {
    api: call,
    token
  }
}
