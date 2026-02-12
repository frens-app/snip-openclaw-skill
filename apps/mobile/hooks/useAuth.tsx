import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from "react"
import * as SecureStore from "expo-secure-store"
import { ApiError, apiFetch } from "../lib/api"

type User = {
  id: string
  email: string
  name?: string | null
}

type AuthContextValue = {
  token: string | null
  user: User | null
  loading: boolean
  signInWithGoogleIdToken: (idToken: string, name?: string) => Promise<void>
  signInWithAppleIdToken: (idToken: string, name?: string) => Promise<void>
  refreshUser: () => Promise<void>
  logout: () => Promise<void>
}

const SESSION_KEY = "snip_session_token"
const authDebugEnabled = process.env.EXPO_PUBLIC_AUTH_DEBUG === "true"

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  const refreshUser = useCallback(async () => {
    if (!token) {
      setUser(null)
      return
    }

    try {
      const me = await apiFetch<User>("/auth/me", {
        method: "GET",
        token
      })
      setUser(me)
    } catch {
      setUser(null)
      setToken(null)
      await SecureStore.deleteItemAsync(SESSION_KEY)
    }
  }, [token])

  useEffect(() => {
    async function bootstrap() {
      try {
        const stored = await SecureStore.getItemAsync(SESSION_KEY)
        if (stored) {
          setToken(stored)
        }
      } finally {
        setLoading(false)
      }
    }

    void bootstrap()
  }, [])

  useEffect(() => {
    if (!loading) {
      void refreshUser()
    }
  }, [loading, refreshUser])

  const signInWithGoogleIdToken = useCallback(async (idToken: string, name?: string) => {
    try {
      const response = await apiFetch<{ token: string; user: User }>("/auth/oauth/google", {
        method: "POST",
        body: {
          idToken,
          ...(name ? { name } : {})
        }
      })

      setToken(response.token)
      setUser(response.user)
      await SecureStore.setItemAsync(SESSION_KEY, response.token)
    } catch (error) {
      if (authDebugEnabled) {
        if (error instanceof ApiError) {
          console.log("[auth-debug] /auth/oauth/google failed", {
            status: error.status,
            payload: error.payload
          })
        } else {
          console.log("[auth-debug] /auth/oauth/google failed", error)
        }
      }
      throw error
    }
  }, [])

  const signInWithAppleIdToken = useCallback(async (idToken: string, name?: string) => {
    const response = await apiFetch<{ token: string; user: User }>("/auth/oauth/apple", {
      method: "POST",
      body: {
        idToken,
        ...(name ? { name } : {})
      }
    })

    setToken(response.token)
    setUser(response.user)
    await SecureStore.setItemAsync(SESSION_KEY, response.token)
  }, [])

  const logout = useCallback(async () => {
    setToken(null)
    setUser(null)
    await SecureStore.deleteItemAsync(SESSION_KEY)
  }, [])

  const value = useMemo(
    () => ({
      token,
      user,
      loading,
      signInWithGoogleIdToken,
      signInWithAppleIdToken,
      refreshUser,
      logout
    }),
    [loading, logout, refreshUser, signInWithAppleIdToken, signInWithGoogleIdToken, token, user]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider")
  }
  return context
}
