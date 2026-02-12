import { useEffect, useState } from "react"
import { RefreshControl, ScrollView, Text, View } from "react-native"
import { useApi } from "../../hooks/useApi"

type ActivityItem = {
  id: string
  method: string
  requestUrl: string
  result: string
  resultReason?: string | null
  durationMs?: number | null
  createdAt: string
  agentToken: {
    label: string
    platform?: string | null
  }
}

export default function ActivityScreen() {
  const { api } = useApi()
  const [items, setItems] = useState<ActivityItem[]>([])
  const [refreshing, setRefreshing] = useState(false)

  async function load() {
    const response = await api<{ data: ActivityItem[] }>("/activity?limit=100", { method: "GET" })
    setItems(response.data)
  }

  useEffect(() => {
    void load()
  }, [])

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: 16, gap: 10 }}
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
      <View style={{ backgroundColor: "#fff", borderRadius: 12, padding: 14 }}>
        <Text style={{ fontSize: 20, fontWeight: "800", color: "#111827" }}>Audit Log</Text>
      </View>

      {items.length ? (
        items.map((item) => (
          <View
            key={item.id}
            style={{ backgroundColor: "#fff", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "#e5e7eb", gap: 4 }}
          >
            <Text style={{ fontWeight: "700", color: "#0f172a" }}>
              {item.method} {item.requestUrl}
            </Text>
            <Text style={{ color: "#6b7280" }}>
              Agent: {item.agentToken.label} ({item.agentToken.platform ?? "custom"})
            </Text>
            <Text style={{ color: "#6b7280" }}>Result: {item.result}</Text>
            <Text style={{ color: "#6b7280" }}>Duration: {item.durationMs ?? 0} ms</Text>
            <Text style={{ color: "#6b7280", fontSize: 12 }}>
              {new Date(item.createdAt).toLocaleString()}
            </Text>
          </View>
        ))
      ) : (
        <View style={{ backgroundColor: "#fff", borderRadius: 12, padding: 14 }}>
          <Text style={{ color: "#6b7280" }}>No activity yet.</Text>
        </View>
      )}
    </ScrollView>
  )
}
