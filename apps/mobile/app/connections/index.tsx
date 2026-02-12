import { useEffect, useMemo, useState } from "react"
import { Alert, Pressable, RefreshControl, ScrollView, Text, View } from "react-native"
import * as WebBrowser from "expo-web-browser"
import { useApi } from "../../hooks/useApi"
import { ConnectionCard } from "../../components/ConnectionCard"

type Connection = {
  id: string
  apiId: string
  apiSlug: string
  apiName: string
  scopes: string[]
  isActive: boolean
}

type ApiWithEndpoints = {
  id: string
  slug: string
  name: string
  oauthScopes: string[]
}

export default function ConnectionsScreen() {
  const { api } = useApi()
  const [connections, setConnections] = useState<Connection[]>([])
  const [supportedApis, setSupportedApis] = useState<ApiWithEndpoints[]>([])
  const [refreshing, setRefreshing] = useState(false)

  async function load() {
    const [connectionRows, endpointRows] = await Promise.all([
      api<Connection[]>("/connections", { method: "GET" }),
      api<ApiWithEndpoints[]>("/permissions/endpoints", { method: "GET" })
    ])

    setConnections(connectionRows)
    setSupportedApis(endpointRows)
  }

  useEffect(() => {
    void load()
  }, [])

  const connectedApiSlugs = useMemo(() => new Set(connections.map((c) => c.apiSlug)), [connections])

  async function startOAuth(apiSlug: string) {
    const returnTo = "snip://oauth/callback"
    const response = await api<{ authorizationUrl: string }>(`/connections/${apiSlug}/initiate`, {
      method: "POST",
      body: { returnTo }
    })
    const result = await WebBrowser.openAuthSessionAsync(response.authorizationUrl, returnTo)
    if (result.type === "cancel") {
      return
    }
    await load()
  }

  function connectApi(item: ApiWithEndpoints) {
    const scopeList = item.oauthScopes.length ? item.oauthScopes.join("\n• ") : "Basic account access"
    Alert.alert(
      `Connect ${item.name}`,
      `Snip will request:\n• ${scopeList}`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Continue",
          onPress: () => {
            void (async () => {
              try {
                await startOAuth(item.slug)
              } catch (error) {
                Alert.alert(
                  "Unable to start OAuth",
                  error instanceof Error ? error.message : "Unknown error"
                )
              }
            })()
          }
        }
      ],
      { cancelable: true }
    )
  }

  async function disconnect(id: string) {
    try {
      await api<{ ok: boolean }>(`/connections/${id}`, {
        method: "DELETE"
      })
      await load()
    } catch (error) {
      Alert.alert("Unable to disconnect", error instanceof Error ? error.message : "Unknown error")
    }
  }

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true)
            try {
              await load()
            } finally {
              setRefreshing(false)
            }
          }}
        />
      }
    >
      <View style={{ backgroundColor: "#fff", borderRadius: 12, padding: 14, gap: 8 }}>
        <Text style={{ fontSize: 20, fontWeight: "800", color: "#111827" }}>Connected APIs</Text>
        {connections.length ? (
          connections.map((connection) => (
            <ConnectionCard key={connection.id} connection={connection} onDisconnect={disconnect} />
          ))
        ) : (
          <Text style={{ color: "#6b7280" }}>No API connections yet.</Text>
        )}
      </View>

      <View style={{ backgroundColor: "#fff", borderRadius: 12, padding: 14, gap: 8 }}>
        <Text style={{ fontSize: 18, fontWeight: "700", color: "#111827" }}>Available APIs</Text>
        {supportedApis.map((item) => {
          const connected = connectedApiSlugs.has(item.slug)
          return (
            <View
              key={item.id}
              style={{
                borderWidth: 1,
                borderColor: "#e5e7eb",
                borderRadius: 10,
                padding: 12,
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center"
              }}
            >
              <View>
                <Text style={{ fontWeight: "700", color: "#111827" }}>{item.name}</Text>
                <Text style={{ color: "#6b7280" }}>{item.slug}</Text>
              </View>

              <Pressable
                disabled={connected}
                onPress={() => connectApi(item)}
                style={{
                  backgroundColor: connected ? "#e5e7eb" : "#2563eb",
                  borderRadius: 8,
                  paddingHorizontal: 12,
                  paddingVertical: 8
                }}
              >
                <Text style={{ color: connected ? "#6b7280" : "#fff", fontWeight: "700" }}>
                  {connected ? "Connected" : "Connect"}
                </Text>
              </Pressable>
            </View>
          )
        })}
      </View>
    </ScrollView>
  )
}
