import { router } from "expo-router"
import { Pressable, Text, View } from "react-native"

export default function RegisterScreen() {
  return (
    <View style={{ flex: 1, justifyContent: "center", backgroundColor: "#f8fafc", padding: 24, gap: 12 }}>
      <Text style={{ fontSize: 26, fontWeight: "800", color: "#111827" }}>Registration Updated</Text>
      <Text style={{ color: "#475569" }}>
        Snip now uses Google and Apple OAuth sign-in only.
      </Text>
      <Pressable
        onPress={() => router.replace("/(auth)/login")}
        style={{ backgroundColor: "#1d4ed8", borderRadius: 10, padding: 12 }}
      >
        <Text style={{ color: "white", textAlign: "center", fontWeight: "700" }}>Go to Sign In</Text>
      </Pressable>
    </View>
  )
}
