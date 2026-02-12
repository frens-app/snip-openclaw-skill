import { useEffect } from "react"
import * as Device from "expo-device"
import * as Notifications from "expo-notifications"
import { router } from "expo-router"
import { useApi } from "./useApi"

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false
  })
})

export function usePushNotifications() {
  const { api, token } = useApi()

  useEffect(() => {
    if (!token) {
      return
    }

    let receivedSubscription: Notifications.EventSubscription | null = null
    let responseSubscription: Notifications.EventSubscription | null = null

    async function register() {
      if (!Device.isDevice) {
        return
      }

      const { status: existingStatus } = await Notifications.getPermissionsAsync()
      let finalStatus = existingStatus

      if (existingStatus !== "granted") {
        const { status } = await Notifications.requestPermissionsAsync()
        finalStatus = status
      }

      if (finalStatus !== "granted") {
        return
      }

      const pushToken = await Notifications.getExpoPushTokenAsync()

      await api<{ id: string }>("/devices/register", {
        method: "POST",
        body: {
          name: Device.deviceName ?? "Unknown Device",
          expoPushToken: pushToken.data
        }
      })
    }

    receivedSubscription = Notifications.addNotificationReceivedListener(() => {
      // Intentionally no-op for MVP; native notification tray handles presentation.
    })

    responseSubscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as { approvalRequestId?: string }
      if (data.approvalRequestId) {
        router.push(`/approvals/${data.approvalRequestId}`)
      }
    })

    void register()

    return () => {
      receivedSubscription?.remove()
      responseSubscription?.remove()
    }
  }, [api, token])
}
