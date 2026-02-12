import { Pressable, Text, View } from "react-native"
import { Link } from "expo-router"

interface Connection {
  id: string
  apiName: string
  apiSlug: string
  scopes: string[]
  isActive: boolean
}

export function ConnectionCard({
  connection,
  onDisconnect
}: {
  connection: Connection
  onDisconnect: (id: string) => void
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
      <Text style={{ fontSize: 16, fontWeight: "700", color: "#111827" }}>{connection.apiName}</Text>
      <Text style={{ color: "#4b5563" }}>Slug: {connection.apiSlug}</Text>
      <Text style={{ color: "#4b5563" }}>Scopes: {connection.scopes.join(", ") || "None"}</Text>
      <Text style={{ color: connection.isActive ? "#059669" : "#dc2626", fontWeight: "600" }}>
        {connection.isActive ? "Active" : "Inactive"}
      </Text>

      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Link href={`/connections/${connection.id}`} style={{ color: "#2563eb", fontWeight: "600" }}>
          Manage
        </Link>
        <Pressable onPress={() => onDisconnect(connection.id)}>
          <Text style={{ color: "#dc2626", fontWeight: "600" }}>Disconnect</Text>
        </Pressable>
      </View>
    </View>
  )
}
