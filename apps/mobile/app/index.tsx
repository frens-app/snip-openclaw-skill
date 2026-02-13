import { Link } from "expo-router"
import { useEffect, useMemo, useState } from "react"
import { Alert, Pressable, RefreshControl, ScrollView, Text, View } from "react-native"
import * as WebBrowser from "expo-web-browser"
import { ApprovalCard } from "../components/ApprovalCard"
import { ConnectionCard } from "../components/ConnectionCard"
import { useApi } from "../hooks/useApi"
import { useAuth } from "../hooks/useAuth"

interface DashboardStats {
  tokens: number
  pendingApprovals: number
}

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

type Approval = {
  id: string
  status: "PENDING" | "APPROVED" | "DENIED" | "EXPIRED"
  actionSummary: string
  createdAt: string
}

export default function DashboardScreen() {
  const { user, logout } = useAuth()
  const { api } = useApi()
  const [connections, setConnections] = useState<Connection[]>([])
  const [supportedApis, setSupportedApis] = useState<ApiWithEndpoints[]>([])
  const [pendingApprovals, setPendingApprovals] = useState<Approval[]>([])
  const [stats, setStats] = useState<DashboardStats>({
    tokens: 0,
    pendingApprovals: 0
  })
  const [refreshing, setRefreshing] = useState(false)

  async function loadData() {
    const [connections, supportedApis, tokens, approvals] = await Promise.all([
      api<Connection[]>("/connections", { method: "GET" }),
      api<ApiWithEndpoints[]>("/permissions/endpoints", { method: "GET" }),
      api<unknown[]>("/tokens", { method: "GET" }),
      api<{ data: Approval[] }>("/approvals?status=PENDING&limit=100", { method: "GET" })
    ])

    setConnections(connections)
    setSupportedApis(supportedApis)
    setPendingApprovals(approvals.data)
    setStats({
      tokens: tokens.length,
      pendingApprovals: approvals.data.length
    })
  }

  async function respondToApproval(id: string, decision: "APPROVED" | "DENIED") {
    try {
      await api(`/approvals/${id}/respond`, {
        method: "POST",
        body: { decision }
      })
      await loadData()
    } catch (error) {
      Alert.alert("Unable to respond", error instanceof Error ? error.message : "Unknown error")
    }
  }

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
    await loadData()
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
      await loadData()
    } catch (error) {
      Alert.alert("Unable to disconnect", error instanceof Error ? error.message : "Unknown error")
    }
  }

  useEffect(() => {
    void loadData()
  }, [])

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
              await loadData()
            } finally {
              setRefreshing(false)
            }
          }}
        />
      }
    >
      <View style={{ backgroundColor: "#ffffff", borderRadius: 14, padding: 16, gap: 8 }}>
        <Text style={{ fontSize: 24, fontWeight: "800", color: "#0f172a" }}>Snip Dashboard</Text>
        <Text style={{ color: "#475569" }}>{user?.email}</Text>
      </View>

      <View style={{ backgroundColor: "#ffffff", borderRadius: 14, padding: 16, gap: 8 }}>
        <Text style={{ fontSize: 18, fontWeight: "700", color: "#111827" }}>Overview</Text>
        <Text>Active Connections: {connections.length}</Text>
        <Text>Agent Tokens: {stats.tokens}</Text>
        <Text>Pending Approvals: {stats.pendingApprovals}</Text>
      </View>

      <View style={{ backgroundColor: "#ffffff", borderRadius: 14, padding: 16, gap: 8 }}>
        <Text style={{ fontSize: 18, fontWeight: "700", color: "#111827" }}>Pending API Requests</Text>
        {pendingApprovals.length ? (
          pendingApprovals.map((approval) => (
            <ApprovalCard key={approval.id} approval={approval} onDecision={respondToApproval} />
          ))
        ) : (
          <Text style={{ color: "#6b7280" }}>No pending approval requests.</Text>
        )}
      </View>

      <View style={{ backgroundColor: "#ffffff", borderRadius: 14, padding: 16, gap: 8 }}>
        <Text style={{ fontSize: 18, fontWeight: "700", color: "#111827" }}>API Connections</Text>
        {connections.length ? (
          connections.map((connection) => (
            <ConnectionCard key={connection.id} connection={connection} onDisconnect={disconnect} />
          ))
        ) : (
          <Text style={{ color: "#6b7280" }}>No API connections yet.</Text>
        )}
      </View>

      <View style={{ backgroundColor: "#ffffff", borderRadius: 14, padding: 16, gap: 8 }}>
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

      <View style={{ backgroundColor: "#ffffff", borderRadius: 14, padding: 16, gap: 10 }}>
        <Text style={{ fontSize: 18, fontWeight: "700", color: "#111827" }}>Quick Access</Text>
        <Link href="/approvals" style={{ color: "#2563eb", fontWeight: "600" }}>
          Approvals
        </Link>
        <Link href="/connections" style={{ color: "#2563eb", fontWeight: "600" }}>
          API Connections
        </Link>
        <Link href="/tokens" style={{ color: "#2563eb", fontWeight: "600" }}>
          Agent Tokens
        </Link>
        <Link href="/activity" style={{ color: "#2563eb", fontWeight: "600" }}>
          Activity Log
        </Link>
        <Text onPress={() => void logout()} style={{ color: "#dc2626", fontWeight: "700", marginTop: 4 }}>
          Log out
        </Text>
      </View>
    </ScrollView>
  )
}
