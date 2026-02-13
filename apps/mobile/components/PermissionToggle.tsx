import { Pressable, Text, View } from "react-native"

const MODES = ["AUTO", "NOTIFY", "BLOCK"] as const

type Mode = (typeof MODES)[number]

export function PermissionToggle({
  modes = MODES,
  value,
  onChange
}: {
  modes?: readonly Mode[]
  value: Mode
  onChange: (mode: Mode) => void
}) {
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {modes.map((mode) => {
        const active = value === mode
        return (
          <Pressable
            key={mode}
            onPress={() => onChange(mode)}
            style={{
              backgroundColor: active ? "#0f766e" : "#e5e7eb",
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 8
            }}
          >
            <Text style={{ color: active ? "#ffffff" : "#111827", fontWeight: "600" }}>{mode}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}
