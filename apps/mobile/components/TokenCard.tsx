import { Pressable, Text, View } from "react-native"
import { Link } from "expo-router"

interface Token {
  id: string
  label: string
  platform?: string | null
  isRevoked: boolean
  expiresAt?: string | null
  requestCount: number
}

export function TokenCard({ token, onRevoke }: { token: Token; onRevoke: (id: string) => void }) {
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
      <Text style={{ fontSize: 16, fontWeight: "700", color: "#111827" }}>{token.label}</Text>
      <Text style={{ color: "#4b5563" }}>Platform: {token.platform ?? "custom"}</Text>
      <Text style={{ color: "#4b5563" }}>
        Expires: {token.expiresAt ? new Date(token.expiresAt).toLocaleString() : "Never"}
      </Text>
      <Text style={{ color: "#4b5563" }}>Requests: {token.requestCount}</Text>
      <Text style={{ color: token.isRevoked ? "#dc2626" : "#059669", fontWeight: "600" }}>
        {token.isRevoked ? "Revoked" : "Active"}
      </Text>

      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Link href={`/tokens/${token.id}`} style={{ color: "#2563eb", fontWeight: "600" }}>
          Detail
        </Link>
        {!token.isRevoked ? (
          <Pressable onPress={() => onRevoke(token.id)}>
            <Text style={{ color: "#dc2626", fontWeight: "600" }}>Revoke</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  )
}
