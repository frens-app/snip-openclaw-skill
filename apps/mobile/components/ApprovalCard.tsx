import { Pressable, Text, View } from "react-native"
import { Link } from "expo-router"

interface Approval {
  id: string
  status: "PENDING" | "APPROVED" | "DENIED" | "EXPIRED"
  actionSummary: string
  createdAt: string
}

const statusColor: Record<Approval["status"], string> = {
  PENDING: "#d97706",
  APPROVED: "#059669",
  DENIED: "#dc2626",
  EXPIRED: "#6b7280"
}

export function ApprovalCard({
  approval,
  onDecision
}: {
  approval: Approval
  onDecision?: (id: string, decision: "APPROVED" | "DENIED") => void
}) {
  return (
    <View
      style={{
        backgroundColor: "#ffffff",
        borderRadius: 12,
        padding: 14,
        borderColor: "#e5e7eb",
        borderWidth: 1,
        gap: 8
      }}
    >
      <Text style={{ color: statusColor[approval.status], fontWeight: "700" }}>{approval.status}</Text>
      <Text style={{ fontSize: 15, color: "#111827" }}>{approval.actionSummary}</Text>
      <Text style={{ color: "#6b7280", fontSize: 12 }}>
        {new Date(approval.createdAt).toLocaleString()}
      </Text>

      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Link href={`/approvals/${approval.id}`} style={{ color: "#2563eb", fontWeight: "600" }}>
          View
        </Link>

        {approval.status === "PENDING" && onDecision ? (
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Pressable onPress={() => onDecision(approval.id, "APPROVED")}>
              <Text style={{ color: "#059669", fontWeight: "700" }}>Approve</Text>
            </Pressable>
            <Pressable onPress={() => onDecision(approval.id, "DENIED")}>
              <Text style={{ color: "#dc2626", fontWeight: "700" }}>Deny</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  )
}
