import { Link } from "expo-router"
import { useEffect, useState } from "react"
import { Alert, RefreshControl, ScrollView, Text, View } from "react-native"
import { useApi } from "../../hooks/useApi"
import { TokenCard } from "../../components/TokenCard"

type Token = {
  id: string
  label: string
  platform?: string | null
  isRevoked: boolean
  expiresAt?: string | null
  requestCount: number
}

export default function TokensScreen() {
  const { api } = useApi()
  const [tokens, setTokens] = useState<Token[]>([])
  const [refreshing, setRefreshing] = useState(false)

  async function load() {
    const rows = await api<Token[]>("/tokens", { method: "GET" })
    setTokens(rows)
  }

  useEffect(() => {
    void load()
  }, [])

  async function revoke(id: string) {
    try {
      await api(`/tokens/${id}`, { method: "DELETE" })
      await load()
    } catch (error) {
      Alert.alert("Unable to revoke", error instanceof Error ? error.message : "Unknown error")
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
        <Text style={{ fontSize: 20, fontWeight: "800", color: "#111827" }}>Agent Tokens</Text>
        <Link href="/tokens/create" style={{ color: "#2563eb", fontWeight: "700" }}>
          Create New Token
        </Link>
      </View>

      {tokens.length ? (
        tokens.map((token) => <TokenCard key={token.id} token={token} onRevoke={revoke} />)
      ) : (
        <View style={{ backgroundColor: "#fff", borderRadius: 12, padding: 14 }}>
          <Text style={{ color: "#6b7280" }}>No tokens created yet.</Text>
        </View>
      )}
    </ScrollView>
  )
}
