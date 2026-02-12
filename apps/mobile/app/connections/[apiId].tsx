import { useLocalSearchParams, router } from "expo-router"
import { useEffect, useState } from "react"
import { Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native"
import { useApi } from "../../hooks/useApi"

type Connection = {
  id: string
  apiName: string
  apiSlug: string
  scopes: string[]
  isActive: boolean
  userContext?: string | null
  createdAt: string
}

export default function ConnectionDetailScreen() {
  const { apiId } = useLocalSearchParams<{ apiId: string }>()
  const { api } = useApi()
  const [connection, setConnection] = useState<Connection | null>(null)
  const [contextText, setContextText] = useState("")

  async function load() {
    const rows = await api<Connection[]>("/connections", { method: "GET" })
    const current = rows.find((row) => row.id === apiId) ?? null
    setConnection(current)
    setContextText(current?.userContext ?? "")
  }

  useEffect(() => {
    if (apiId) {
      void load()
    }
  }, [apiId])

  async function saveContext() {
    if (!connection) {
      return
    }

    try {
      await api(`/connections/${connection.id}/context`, {
        method: "PUT",
        body: { userContext: contextText }
      })
      Alert.alert("Saved")
      await load()
    } catch (error) {
      Alert.alert("Unable to save", error instanceof Error ? error.message : "Unknown error")
    }
  }

  async function disconnect() {
    if (!connection) {
      return
    }

    try {
      await api(`/connections/${connection.id}`, {
        method: "DELETE"
      })
      router.replace("/connections")
    } catch (error) {
      Alert.alert("Unable to disconnect", error instanceof Error ? error.message : "Unknown error")
    }
  }

  if (!connection) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <Text>Connection not found</Text>
      </View>
    )
  }

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <View style={{ backgroundColor: "#fff", borderRadius: 12, padding: 14, gap: 8 }}>
        <Text style={{ fontSize: 22, fontWeight: "800", color: "#111827" }}>{connection.apiName}</Text>
        <Text style={{ color: "#6b7280" }}>{connection.apiSlug}</Text>
        <Text style={{ color: connection.isActive ? "#059669" : "#dc2626", fontWeight: "700" }}>
          {connection.isActive ? "Active" : "Inactive"}
        </Text>
        <Text style={{ color: "#374151" }}>Scopes: {connection.scopes.join(", ")}</Text>
        <Text style={{ color: "#6b7280" }}>Connected at {new Date(connection.createdAt).toLocaleString()}</Text>
      </View>

      <View style={{ backgroundColor: "#fff", borderRadius: 12, padding: 14, gap: 8 }}>
        <Text style={{ fontWeight: "700", color: "#111827" }}>User Context</Text>
        <TextInput
          multiline
          numberOfLines={4}
          value={contextText}
          onChangeText={setContextText}
          placeholder="Example: I like to proofread emails before sending."
          style={{
            minHeight: 96,
            backgroundColor: "#f8fafc",
            borderRadius: 10,
            borderColor: "#d1d5db",
            borderWidth: 1,
            padding: 12,
            textAlignVertical: "top"
          }}
        />
        <Pressable onPress={() => void saveContext()} style={{ backgroundColor: "#1d4ed8", borderRadius: 10, padding: 12 }}>
          <Text style={{ color: "#fff", textAlign: "center", fontWeight: "700" }}>Save Context</Text>
        </Pressable>
      </View>

      <Pressable onPress={() => void disconnect()} style={{ backgroundColor: "#dc2626", borderRadius: 10, padding: 12 }}>
        <Text style={{ color: "#fff", textAlign: "center", fontWeight: "700" }}>Disconnect API</Text>
      </Pressable>
    </ScrollView>
  )
}
