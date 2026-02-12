import { Stack, router, useSegments } from "expo-router"
import { useEffect } from "react"
import { ActivityIndicator, View } from "react-native"
import { AuthProvider, useAuth } from "../hooks/useAuth"
import { usePushNotifications } from "../hooks/usePushNotifications"

function RootNavigator() {
  const { token, loading } = useAuth()
  const segments = useSegments()

  usePushNotifications()

  useEffect(() => {
    if (loading) {
      return
    }

    const inAuthGroup = segments[0] === "(auth)"

    if (!token && !inAuthGroup) {
      router.replace("/(auth)/login")
    }

    if (token && inAuthGroup) {
      router.replace("/")
    }
  }, [loading, segments, token])

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator size="large" />
      </View>
    )
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: "#ffffff" },
        headerTintColor: "#111827",
        contentStyle: { backgroundColor: "#f8fafc" }
      }}
    >
      <Stack.Screen name="index" options={{ title: "Snip" }} />
      <Stack.Screen name="(auth)/login" options={{ title: "Login", headerShown: false }} />
      <Stack.Screen name="(auth)/register" options={{ title: "Register" }} />
      <Stack.Screen name="connections/index" options={{ title: "Connections" }} />
      <Stack.Screen name="connections/[apiId]" options={{ title: "Connection" }} />
      <Stack.Screen name="tokens/index" options={{ title: "Tokens" }} />
      <Stack.Screen name="tokens/create" options={{ title: "Create Token" }} />
      <Stack.Screen name="tokens/[tokenId]" options={{ title: "Token Detail" }} />
      <Stack.Screen name="approvals/index" options={{ title: "Approvals" }} />
      <Stack.Screen name="approvals/[requestId]" options={{ title: "Approval Detail" }} />
      <Stack.Screen name="activity/index" options={{ title: "Activity" }} />
    </Stack>
  )
}

export default function Layout() {
  return (
    <AuthProvider>
      <RootNavigator />
    </AuthProvider>
  )
}
