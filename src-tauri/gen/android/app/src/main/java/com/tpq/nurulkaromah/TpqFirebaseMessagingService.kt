package com.tpq.nurulkaromah

import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class TpqFirebaseMessagingService : FirebaseMessagingService() {

    companion object {
        const val CHANNEL_ID = "tpq_info_channel"
        const val CHANNEL_NAME = "Informasi TPQ Nurul Karomah"
    }

    override fun onNewToken(token: String) {
        super.onNewToken(token)
        TpqFcmBridge.saveAndForwardToken(applicationContext, token)
    }

    override fun onMessageReceived(remoteMessage: RemoteMessage) {
        super.onMessageReceived(remoteMessage)

        val category = remoteMessage.data["category"] ?: ""
        val title = remoteMessage.notification?.title
            ?: remoteMessage.data["title"]
            ?: "TPQ Nurul Karomah"
        val body = remoteMessage.notification?.body
            ?: remoteMessage.data["body"]
            ?: ""

        if (body.isBlank() && remoteMessage.notification == null) return

        if (category.equals("Pesan", ignoreCase = true)) {
            val senderName = remoteMessage.data["senderName"]
                ?.takeIf { it.isNotBlank() }
                ?: title.removePrefix("Pesan Baru dari ").ifBlank { "Grup TPQ" }
            val senderAvatar = remoteMessage.data["senderAvatar"] ?: ""
            TpqFcmBridge.showChatNotification(applicationContext, senderName, body, senderAvatar)
        } else {
            TpqFcmBridge.showLocalNotificationWithContext(applicationContext, title, body)
        }
    }
}
