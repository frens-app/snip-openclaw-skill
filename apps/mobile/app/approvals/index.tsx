import { useEffect, useState } from "react"
import { Alert, RefreshControl, ScrollView, Text, View } from "react-native"
import { ApprovalCard } from "../../components/ApprovalCard"
import { useApi } from "../../hooks/useApi"

type Approval = {
  id: string
  status: "PENDING" | "APPROVED" | "DENIED" | "EXPIRED"
  actionSummary: string
  createdAt: string
}

export default function ApprovalsScreen() {
  const { api } = useApi()
  const [approvals, setApprovals] = useState<Approval[]>([])
  const [refreshing, setRefreshing] = useState(false)

  async function load() {
    const response = await api<{ data: Approval[] }>("/approvals?limit=50", { method: "GET" })
    setApprovals(response.data)
  }

  useEffect(() => {
    void load()
  }, [])

  async function respond(id: string, decision: "APPROVED" | "DENIED") {
    try {
      await api(`/approvals/${id}/respond`, {
        method: "POST",
        body: { decision }
      })
      await load()
    } catch (error) {
      Alert.alert("Unable to respond", error instanceof Error ? error.message : "Unknown error")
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
        <Text style={{ fontSize: 20, fontWeight: "800", color: "#111827" }}>Approval Requests</Text>
      </View>

      {approvals.length ? (
        approvals.map((approval) => (
          <ApprovalCard key={approval.id} approval={approval} onDecision={respond} />
        ))
      ) : (
        <View style={{ backgroundColor: "#fff", borderRadius: 12, padding: 14 }}>
          <Text style={{ color: "#6b7280" }}>No approval requests yet.</Text>
        </View>
      )}
    </ScrollView>
  )
}
