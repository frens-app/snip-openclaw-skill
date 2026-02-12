import { useEffect, useState } from "react"
import { Alert, Platform, Pressable, Text, View } from "react-native"
import * as AppleAuthentication from "expo-apple-authentication"
import {
  ResponseType,
  exchangeCodeAsync,
  makeRedirectUri,
  useAuthRequest
} from "expo-auth-session"
import * as WebBrowser from "expo-web-browser"
import { useAuth } from "../../hooks/useAuth"

WebBrowser.maybeCompleteAuthSession()
const authDebugEnabled = process.env.EXPO_PUBLIC_AUTH_DEBUG === "true"

function parseUnverifiedJwtClaims(token: string): Record<string, unknown> | null {
  try {
    const [, payload] = token.split(".")
    if (!payload) {
      return null
    }
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/")
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")
    const json = globalThis.atob(padded)
    return JSON.parse(json) as Record<string, unknown>
  } catch {
    return null
  }
}

export default function LoginScreen() {
  const { signInWithGoogleIdToken, signInWithAppleIdToken } = useAuth()
  const [loading, setLoading] = useState(false)
  const googleClientId =
    Platform.OS === "ios"
      ? process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID
      : process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID
  const googleRedirectUri = makeRedirectUri({
    ...(process.env.EXPO_PUBLIC_GOOGLE_IOS_REDIRECT_URI
      ? { native: process.env.EXPO_PUBLIC_GOOGLE_IOS_REDIRECT_URI }
      : { scheme: "snip", path: "oauthredirect" })
  })
  const googleDiscovery = {
    authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenEndpoint: "https://oauth2.googleapis.com/token"
  }

  const [googleRequest, googleResponse, promptGoogleAuth] = useAuthRequest(
    {
      clientId: googleClientId ?? "",
      redirectUri: googleRedirectUri,
      scopes: ["openid", "email", "profile"],
      responseType: ResponseType.Code,
      usePKCE: true
    },
    googleDiscovery
  )

  useEffect(() => {
    if (!googleRequest) {
      return
    }

    if (!authDebugEnabled) {
      return
    }

    console.log("[auth-debug] google client id", googleClientId)
    console.log("[auth-debug] google redirect uri", googleRedirectUri)
    console.log("[auth-debug] google auth url", googleRequest.url)
  }, [googleClientId, googleRedirectUri, googleRequest])

  useEffect(() => {
    async function handleGoogleResponse() {
      if (authDebugEnabled) {
        console.log("[auth-debug] google response type", googleResponse?.type)
      }
      if (googleResponse?.type !== "success") {
        return
      }

      if (!googleClientId) {
        Alert.alert("Google sign in failed", "Google client ID is not configured")
        return
      }

      const authCode = googleResponse.params.code
      if (!authCode) {
        Alert.alert("Google sign in failed", "No authorization code returned from Google")
        return
      }

      if (!googleRequest?.codeVerifier) {
        Alert.alert("Google sign in failed", "Missing PKCE code verifier")
        return
      }

      const tokenResponse = await exchangeCodeAsync(
        {
          clientId: googleClientId,
          code: authCode,
          redirectUri: googleRedirectUri,
          extraParams: {
            code_verifier: googleRequest.codeVerifier
          }
        },
        googleDiscovery
      )

      const idToken = tokenResponse.idToken
      if (!idToken) {
        Alert.alert("Google sign in failed", "No id_token returned from Google token exchange")
        return
      }

      if (authDebugEnabled) {
        const claims = parseUnverifiedJwtClaims(idToken)
        console.log("[auth-debug] google id token claims", {
          iss: claims?.iss,
          aud: claims?.aud,
          azp: claims?.azp,
          email: claims?.email
        })
      }

      setLoading(true)
      try {
        await signInWithGoogleIdToken(idToken)
      } catch (error) {
        Alert.alert("Google sign in failed", error instanceof Error ? error.message : "Unknown error")
      } finally {
        setLoading(false)
      }
    }

    void handleGoogleResponse()
  }, [googleClientId, googleRedirectUri, googleRequest?.codeVerifier, googleResponse, signInWithGoogleIdToken])

  async function continueWithGoogle() {
    if (!googleRequest) {
      Alert.alert("Google sign in unavailable", "Google auth request could not be initialized")
      return
    }

    try {
      await promptGoogleAuth()
    } catch (error) {
      if (authDebugEnabled) {
        console.log("[auth-debug] google prompt error", error)
      }
      Alert.alert("Google sign in failed", error instanceof Error ? error.message : "Unknown error")
    }
  }

  async function continueWithApple() {
    if (Platform.OS !== "ios") {
      Alert.alert("Apple sign in is only available on iOS")
      return
    }

    setLoading(true)
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL
        ]
      })

      if (!credential.identityToken) {
        throw new Error("No id_token returned from Apple")
      }

      const fullName = [credential.fullName?.givenName, credential.fullName?.familyName]
        .filter(Boolean)
        .join(" ")

      await signInWithAppleIdToken(credential.identityToken, fullName || undefined)
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "ERR_REQUEST_CANCELED"
      ) {
        return
      }

      Alert.alert("Apple sign in failed", error instanceof Error ? error.message : "Unknown error")
    } finally {
      setLoading(false)
    }
  }

  return (
    <View
      style={{
        flex: 1,
        justifyContent: "center",
        padding: 24,
        gap: 12,
        backgroundColor: "#f8fafc"
      }}
    >
      <Text style={{ fontSize: 28, fontWeight: "800", color: "#111827" }}>Snip</Text>
      <Text style={{ color: "#475569", marginBottom: 8 }}>
        Sign in with Google or Apple to access your gateway dashboard.
      </Text>

      <Pressable
        onPress={() => void continueWithGoogle()}
        disabled={loading}
        style={{ backgroundColor: "#1d4ed8", borderRadius: 10, padding: 12 }}
      >
        <Text style={{ color: "white", textAlign: "center", fontWeight: "700" }}>
          {loading ? "Signing in..." : "Continue with Google"}
        </Text>
      </Pressable>

      <Pressable
        onPress={() => void continueWithApple()}
        disabled={loading}
        style={{ backgroundColor: "#111827", borderRadius: 10, padding: 12 }}
      >
        <Text style={{ color: "white", textAlign: "center", fontWeight: "700" }}>
          {loading ? "Signing in..." : "Continue with Apple"}
        </Text>
      </Pressable>
    </View>
  )
}
