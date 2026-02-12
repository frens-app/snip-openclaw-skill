import { useLocalSearchParams, router } from "expo-router"
import { useEffect, useState } from "react"
import { Alert, Pressable, ScrollView, Text, View } from "react-native"
import { useApi } from "../../hooks/useApi"

type Permission = {
  id: string
  endpointSlug: string
  endpointDescription?: string | null
  apiSlug: string
  apiName: string
  method: string
  approvalMode: "AUTO" | "NOTIFY" | "BLOCK"
  expiresAt?: string | null
}

type TokenDetail = {
  id: string
  token: string
  label: string
  platform?: string | null
  isRevoked: boolean
  expiresAt?: string | null
  permissions: Permission[]
  recentRequests: {
    id: string
    createdAt: string
    requestUrl: string
    result: string
  }[]
}

export default function TokenDetailScreen() {
  const { tokenId } = useLocalSearchParams<{ tokenId: string }>()
  const { api } = useApi()
  const [token, setToken] = useState<TokenDetail | null>(null)

  async function load() {
    const row = await api<TokenDetail>(`/tokens/${tokenId}`, { method: "GET" })
    setToken(row)
  }

  useEffect(() => {
    if (tokenId) {
      void load()
    }
  }, [tokenId])

  async function revoke() {
    if (!token) {
      return
    }

    try {
      await api(`/tokens/${token.id}`, { method: "DELETE" })
      Alert.alert("Token revoked")
      router.replace("/tokens")
    } catch (error) {
      Alert.alert("Unable to revoke", error instanceof Error ? error.message : "Unknown error")
    }
  }

  if (!token) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <Text>Loading token...</Text>
      </View>
    )
  }

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <View style={{ backgroundColor: "#fff", borderRadius: 12, padding: 14, gap: 8 }}>
        <Text style={{ fontSize: 22, fontWeight: "800", color: "#111827" }}>{token.label}</Text>
        <Text style={{ color: "#6b7280" }}>Platform: {token.platform ?? "custom"}</Text>
        <Text style={{ color: token.isRevoked ? "#dc2626" : "#059669", fontWeight: "700" }}>
          {token.isRevoked ? "Revoked" : "Active"}
        </Text>
        <Text style={{ color: "#6b7280" }}>
          Expires: {token.expiresAt ? new Date(token.expiresAt).toLocaleString() : "Never"}
        </Text>
        <Text selectable style={{ color: "#1f2937", fontSize: 12 }}>
          {token.token}
        </Text>
      </View>

      <View style={{ backgroundColor: "#fff", borderRadius: 12, padding: 14, gap: 8 }}>
        <Text style={{ fontSize: 18, fontWeight: "700", color: "#111827" }}>Permissions</Text>
        {token.permissions.map((permission) => (
          <View key={permission.id} style={{ borderWidth: 1, borderColor: "#e5e7eb", borderRadius: 10, padding: 10, gap: 4 }}>
            <Text style={{ fontWeight: "700", color: "#111827" }}>
              {permission.method} {permission.endpointSlug}
            </Text>
            <Text style={{ color: "#6b7280" }}>{permission.apiName}</Text>
            <Text style={{ color: "#6b7280" }}>Mode: {permission.approvalMode}</Text>
          </View>
        ))}
      </View>

      <View style={{ backgroundColor: "#fff", borderRadius: 12, padding: 14, gap: 8 }}>
        <Text style={{ fontSize: 18, fontWeight: "700", color: "#111827" }}>Recent Requests</Text>
        {token.recentRequests.length ? (
          token.recentRequests.map((request) => (
            <View key={request.id} style={{ borderBottomWidth: 1, borderBottomColor: "#f1f5f9", paddingVertical: 8 }}>
              <Text style={{ color: "#0f172a", fontWeight: "600" }}>{request.requestUrl}</Text>
              <Text style={{ color: "#6b7280" }}>{request.result}</Text>
              <Text style={{ color: "#6b7280", fontSize: 12 }}>
                {new Date(request.createdAt).toLocaleString()}
              </Text>
            </View>
          ))
        ) : (
          <Text style={{ color: "#6b7280" }}>No requests yet.</Text>
        )}
      </View>

      {!token.isRevoked ? (
        <Pressable onPress={() => void revoke()} style={{ backgroundColor: "#dc2626", borderRadius: 10, padding: 12 }}>
          <Text style={{ color: "#fff", textAlign: "center", fontWeight: "700" }}>Revoke Token</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  )
}
