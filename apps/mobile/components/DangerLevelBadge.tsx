import { Text, View } from "react-native"

const colorByLevel: Record<string, string> = {
  READ: "#2563eb",
  WRITE: "#b45309",
  UPDATE: "#7c3aed",
  DELETE: "#dc2626"
}

export function DangerLevelBadge({ level }: { level: string }) {
  return (
    <View
      style={{
        backgroundColor: `${colorByLevel[level] ?? "#111827"}22`,
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 4
      }}
    >
      <Text
        style={{
          color: colorByLevel[level] ?? "#111827",
          fontSize: 12,
          fontWeight: "700"
        }}
      >
        {level}
      </Text>
    </View>
  )
}
