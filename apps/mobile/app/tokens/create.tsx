import * as Clipboard from "expo-clipboard"
import { useEffect, useMemo, useState } from "react"
import { Alert, Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native"
import { useApi } from "../../hooks/useApi"
import { PermissionToggle } from "../../components/PermissionToggle"
import { DangerLevelBadge } from "../../components/DangerLevelBadge"

type Endpoint = {
  id: string
  slug: string
  method: string
  pathPattern: string
  dangerLevel: string
  description?: string | null
}

type ApiWithEndpoints = {
  id: string
  slug: string
  name: string
  endpoints: Endpoint[]
}

type Selection = {
  enabled: boolean
  approvalMode: "AUTO" | "NOTIFY" | "BLOCK"
}

export default function CreateTokenScreen() {
  const { api } = useApi()
  const [label, setLabel] = useState("")
  const [platform, setPlatform] = useState("chatgpt")
  const [expiresAt, setExpiresAt] = useState("")
  const [apis, setApis] = useState<ApiWithEndpoints[]>([])
  const [selected, setSelected] = useState<Record<string, Selection>>({})
  const [createdToken, setCreatedToken] = useState<string | null>(null)

  useEffect(() => {
    async function load() {
      const rows = await api<ApiWithEndpoints[]>("/permissions/endpoints", { method: "GET" })
      setApis(rows)
    }

    void load()
  }, [])

  const selectedPermissions = useMemo(() => {
    return Object.entries(selected)
      .filter(([, selection]) => selection.enabled)
      .map(([endpointId, selection]) => ({
        endpointId,
        approvalMode: selection.approvalMode
      }))
  }, [selected])

  async function create() {
    if (!label.trim()) {
      Alert.alert("Label is required")
      return
    }

    if (!selectedPermissions.length) {
      Alert.alert("Select at least one endpoint")
      return
    }

    try {
      const response = await api<{ token: string }>("/tokens", {
        method: "POST",
        body: {
          label: label.trim(),
          platform: platform.trim() || null,
          expiresAt: expiresAt.trim() || null,
          permissions: selectedPermissions
        }
      })

      setCreatedToken(response.token)
      Alert.alert("Token created")
    } catch (error) {
      Alert.alert("Unable to create token", error instanceof Error ? error.message : "Unknown error")
    }
  }

  async function copyToken() {
    if (!createdToken) {
      return
    }

    await Clipboard.setStringAsync(createdToken)
    Alert.alert("Copied", "Token copied to clipboard")
  }

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <View style={{ backgroundColor: "#fff", borderRadius: 12, padding: 14, gap: 8 }}>
        <Text style={{ fontSize: 20, fontWeight: "800", color: "#111827" }}>Create Agent Token</Text>
        <TextInput
          placeholder="Label (e.g., Claude work assistant)"
          value={label}
          onChangeText={setLabel}
          style={{ backgroundColor: "#f8fafc", borderColor: "#d1d5db", borderWidth: 1, borderRadius: 10, padding: 12 }}
        />
        <TextInput
          placeholder="Platform (chatgpt / claude / custom)"
          value={platform}
          onChangeText={setPlatform}
          style={{ backgroundColor: "#f8fafc", borderColor: "#d1d5db", borderWidth: 1, borderRadius: 10, padding: 12 }}
        />
        <TextInput
          placeholder="Expiry ISO datetime (optional)"
          value={expiresAt}
          onChangeText={setExpiresAt}
          style={{ backgroundColor: "#f8fafc", borderColor: "#d1d5db", borderWidth: 1, borderRadius: 10, padding: 12 }}
        />
      </View>

      <View style={{ backgroundColor: "#fff", borderRadius: 12, padding: 14, gap: 10 }}>
        <Text style={{ fontSize: 18, fontWeight: "700", color: "#111827" }}>Endpoint Permissions</Text>

        {apis.map((apiGroup) => (
          <View key={apiGroup.id} style={{ gap: 8 }}>
            <Text style={{ fontWeight: "700", color: "#111827" }}>{apiGroup.name}</Text>

            {apiGroup.endpoints.map((endpoint) => {
              const current = selected[endpoint.id] ?? { enabled: false, approvalMode: "AUTO" as const }
              return (
                <View
                  key={endpoint.id}
                  style={{
                    borderWidth: 1,
                    borderColor: "#e5e7eb",
                    borderRadius: 10,
                    padding: 10,
                    gap: 8
                  }}
                >
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={{ fontWeight: "700", color: "#0f172a" }}>
                        {endpoint.method} {endpoint.slug}
                      </Text>
                      <Text style={{ color: "#6b7280", fontSize: 12 }}>{endpoint.pathPattern}</Text>
                    </View>

                    <Switch
                      value={current.enabled}
                      onValueChange={(enabled) => {
                        setSelected((prev) => ({
                          ...prev,
                          [endpoint.id]: {
                            enabled,
                            approvalMode: prev[endpoint.id]?.approvalMode ?? "AUTO"
                          }
                        }))
                      }}
                    />
                  </View>

                  <DangerLevelBadge level={endpoint.dangerLevel} />

                  {current.enabled ? (
                    <PermissionToggle
                      value={current.approvalMode}
                      onChange={(mode) => {
                        setSelected((prev) => ({
                          ...prev,
                          [endpoint.id]: {
                            enabled: true,
                            approvalMode: mode
                          }
                        }))
                      }}
                    />
                  ) : null}
                </View>
              )
            })}
          </View>
        ))}
      </View>

      <Pressable onPress={() => void create()} style={{ backgroundColor: "#059669", borderRadius: 10, padding: 12 }}>
        <Text style={{ color: "#fff", textAlign: "center", fontWeight: "700" }}>Create Token</Text>
      </Pressable>

      {createdToken ? (
        <View style={{ backgroundColor: "#fff", borderRadius: 12, padding: 14, gap: 8 }}>
          <Text style={{ fontWeight: "700", color: "#111827" }}>Token (save this now)</Text>
          <Text selectable style={{ color: "#1f2937", fontSize: 13 }}>
            {createdToken}
          </Text>
          <Pressable onPress={() => void copyToken()} style={{ backgroundColor: "#1d4ed8", borderRadius: 10, padding: 10 }}>
            <Text style={{ color: "#fff", textAlign: "center", fontWeight: "700" }}>Copy Token</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  )
}
