import { useLocalSearchParams } from "expo-router"
import { useEffect, useState } from "react"
import { Alert, Pressable, ScrollView, Text, View } from "react-native"
import { useApi } from "../../hooks/useApi"

type ApprovalDetail = {
  id: string
  status: "PENDING" | "APPROVED" | "DENIED" | "EXPIRED"
  actionSummary: string
  createdAt: string
  expiresAt: string
  respondedAt?: string | null
  proxiedRequest: {
    id: string
    method: string
    requestUrl: string
    requestBody?: Record<string, unknown> | null
    threadId?: string | null
    threadType?: string | null
    agentToken: {
      id: string
      label: string
      platform?: string | null
    }
  }
}

export default function ApprovalDetailScreen() {
  const { requestId } = useLocalSearchParams<{ requestId: string }>()
  const { api } = useApi()
  const [approval, setApproval] = useState<ApprovalDetail | null>(null)

  async function load() {
    const row = await api<ApprovalDetail>(`/approvals/${requestId}`, { method: "GET" })
    setApproval(row)
  }

  useEffect(() => {
    if (requestId) {
      void load()
    }
  }, [requestId])

  async function respond(decision: "APPROVED" | "DENIED") {
    if (!approval || approval.status !== "PENDING") {
      return
    }

    try {
      await api(`/approvals/${approval.id}/respond`, {
        method: "POST",
        body: { decision }
      })
      Alert.alert(decision === "APPROVED" ? "Approved" : "Denied")
      await load()
    } catch (error) {
      Alert.alert("Unable to respond", error instanceof Error ? error.message : "Unknown error")
    }
  }

  if (!approval) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <Text>Loading approval...</Text>
      </View>
    )
  }

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <View style={{ backgroundColor: "#fff", borderRadius: 12, padding: 14, gap: 6 }}>
        <Text style={{ fontSize: 22, fontWeight: "800", color: "#111827" }}>{approval.status}</Text>
        <Text style={{ color: "#0f172a" }}>{approval.actionSummary}</Text>
        <Text style={{ color: "#6b7280" }}>Agent: {approval.proxiedRequest.agentToken.label}</Text>
        <Text style={{ color: "#6b7280" }}>Action: {approval.proxiedRequest.method} {approval.proxiedRequest.requestUrl}</Text>
        <Text style={{ color: "#6b7280" }}>
          Expires: {new Date(approval.expiresAt).toLocaleString()}
        </Text>
      </View>

      <View style={{ backgroundColor: "#fff", borderRadius: 12, padding: 14, gap: 8 }}>
        <Text style={{ fontWeight: "700", color: "#111827" }}>Request Payload</Text>
        <Text selectable style={{ color: "#374151", fontSize: 12 }}>
          {approval.proxiedRequest.requestBody
            ? JSON.stringify(approval.proxiedRequest.requestBody, null, 2)
            : "No body"}
        </Text>
      </View>

      {approval.status === "PENDING" ? (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Pressable
            style={{ flex: 1, backgroundColor: "#059669", borderRadius: 10, padding: 12 }}
            onPress={() => void respond("APPROVED")}
          >
            <Text style={{ color: "#fff", textAlign: "center", fontWeight: "700" }}>Approve</Text>
          </Pressable>
          <Pressable
            style={{ flex: 1, backgroundColor: "#dc2626", borderRadius: 10, padding: 12 }}
            onPress={() => void respond("DENIED")}
          >
            <Text style={{ color: "#fff", textAlign: "center", fontWeight: "700" }}>Deny</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  )
}
