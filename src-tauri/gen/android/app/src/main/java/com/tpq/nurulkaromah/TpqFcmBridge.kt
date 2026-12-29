package com.tpq.nurulkaromah

import android.Manifest
import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.widget.Toast
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.core.app.RemoteInput
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.graphics.drawable.IconCompat
import java.lang.ref.WeakReference
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.atomic.AtomicInteger

object TpqFcmBridge {
    private const val PREFS_NAME = "tpq_fcm_prefs"
    private const val KEY_FCM_TOKEN = "fcm_token"
    private const val KEY_CHAT_HISTORY = "chat_notif_history"
    private const val KEY_PENDING_REPLIES = "pending_chat_replies"
    private const val KEY_SENDER_ID = "chat_sender_id"
    private const val KEY_SENDER_NAME = "chat_sender_name"
    private const val KEY_SENDER_ROLE = "chat_sender_role"
    private const val KEY_SENDER_CLASS = "chat_sender_class"
    private const val KEY_RELAY_URL = "chat_relay_url"
    private const val KEY_RELAY_SECRET = "chat_relay_secret"
    private const val PROJECT_ID = "tpqnurulkaromahvsj"

    const val KEY_TEXT_REPLY = "key_text_reply"
    const val CHAT_NOTIFICATION_ID = 7701
    private const val DOWNLOAD_CHANNEL_ID = "tpq_download_channel"
    private const val DOWNLOAD_CHANNEL_NAME = "Unduhan Dokumen"
    private val downloadNotifCounter = AtomicInteger(8800)

    @Volatile
    private var appContext: Context? = null

    @Volatile
    private var currentActivityRef: WeakReference<Activity>? = null

    fun setCurrentActivity(activity: Activity?) {
        currentActivityRef = if (activity != null) WeakReference(activity) else null
    }

    @JvmStatic
    fun requestAttendancePermissions(needCamera: Boolean, needLocation: Boolean): Boolean {
        val ctx = appContext ?: return false
        val missing = mutableListOf<String>()
        if (needCamera && ContextCompat.checkSelfPermission(ctx, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            missing.add(Manifest.permission.CAMERA)
        }
        if (needLocation) {
            if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                missing.add(Manifest.permission.ACCESS_FINE_LOCATION)
            }
            if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                missing.add(Manifest.permission.ACCESS_COARSE_LOCATION)
            }
        }
        if (missing.isEmpty()) return true

        val act = currentActivityRef?.get() ?: return false
        Handler(Looper.getMainLooper()).post {
            try {
                ActivityCompat.requestPermissions(act, missing.toTypedArray(), 1002)
            } catch (_: Throwable) {
            }
        }
        return false
    }

    @JvmStatic
    external fun nativeInitBridge()

    @JvmStatic
    external fun nativeOnNewToken(token: String)

    @JvmStatic
    external fun nativeOnChatReply(replyText: String)

    @JvmStatic
    external fun nativeOnOpenRoute(route: String)

    @JvmStatic
    external fun nativeOnApkUpdateProgress(payloadJson: String)

    fun init(context: Context) {
        appContext = context.applicationContext
        try {
            nativeInitBridge()
        } catch (_: Throwable) {
        }
        flushPendingRepliesToRust(context.applicationContext)
    }

    @JvmStatic
    fun setChatUserContext(
        senderId: String,
        senderName: String,
        senderRole: String,
        senderClass: String,
        relayUrl: String,
        relaySecret: String
    ) {
        val ctx = appContext ?: return
        ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_SENDER_ID, senderId)
            .putString(KEY_SENDER_NAME, senderName)
            .putString(KEY_SENDER_ROLE, senderRole)
            .putString(KEY_SENDER_CLASS, senderClass)
            .putString(KEY_RELAY_URL, relayUrl)
            .putString(KEY_RELAY_SECRET, relaySecret)
            .apply()
    }

    fun saveAndForwardToken(context: Context, token: String) {
        appContext = context.applicationContext
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_FCM_TOKEN, token)
            .apply()
        forwardTokenToRust(token)
    }

    fun forwardTokenToRust(token: String) {
        try {
            nativeOnNewToken(token)
        } catch (_: Throwable) {
        }
    }

    fun notifyOpenRoute(route: String) {
        try {
            nativeOnOpenRoute(route)
        } catch (_: Throwable) {
        }
    }

    fun getSavedToken(context: Context): String? {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_FCM_TOKEN, null)
    }

    private fun ensureChannel(context: Context): NotificationManager {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                TpqFirebaseMessagingService.CHANNEL_ID,
                TpqFirebaseMessagingService.CHANNEL_NAME,
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Notifikasi informasi absensi, pembayaran, pesan, dan pengumuman TPQ Nurul Karomah"
                enableVibration(true)
            }
            manager.createNotificationChannel(channel)
        }
        return manager
    }

    @JvmStatic
    fun showLocalNotification(title: String, body: String) {
        val ctx = appContext ?: return
        showLocalNotificationWithContext(ctx, title, body)
    }

    fun showLocalNotificationWithContext(context: Context, title: String, body: String) {
        val manager = ensureChannel(context)
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_ONE_SHOT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_ONE_SHOT
        }
        val pendingIntent = PendingIntent.getActivity(context, 0, intent, flags)

        val notification = NotificationCompat.Builder(context, TpqFirebaseMessagingService.CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        val notificationId = (System.currentTimeMillis() % 100000).toInt() + 1000
        manager.notify(notificationId, notification)
    }

    @JvmStatic
    fun showChatNotificationFromRust(sender: String, body: String) {
        val ctx = appContext ?: return
        showChatNotification(ctx, sender, body, "")
    }

    fun showChatNotification(
        context: Context,
        senderName: String,
        messageText: String,
        senderAvatar: String = ""
    ) {
        appContext = context.applicationContext
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_CHAT_HISTORY, "[]") ?: "[]"
        val arr = try { JSONArray(raw) } catch (_: Throwable) { JSONArray() }

        val entry = JSONObject().apply {
            put("sender", senderName.ifBlank { "Grup TPQ" })
            put("text", messageText)
            put("avatar", senderAvatar)
            put("time", System.currentTimeMillis())
        }
        arr.put(entry)

        val trimmed = JSONArray()
        val startIdx = maxOf(0, arr.length() - 8)
        for (i in startIdx until arr.length()) {
            trimmed.put(arr.getJSONObject(i))
        }
        prefs.edit().putString(KEY_CHAT_HISTORY, trimmed.toString()).apply()

        renderGroupedChatNotification(context, trimmed)
    }

    /**
     * Immediately sends inline reply directly to Firestore REST API + FCM Relay in background
     * so it works reliably even when the app is completely closed/backgrounded.
     */
    fun handleInlineChatReplyBlocking(context: Context, replyText: String) {
        appContext = context.applicationContext
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

        // 1. Update MessagingStyle notification immediately so Android clears the loading spinner
        val raw = prefs.getString(KEY_CHAT_HISTORY, "[]") ?: "[]"
        val arr = try { JSONArray(raw) } catch (_: Throwable) { JSONArray() }
        arr.put(
            JSONObject().apply {
                put("sender", "Anda")
                put("text", replyText)
                put("time", System.currentTimeMillis())
            }
        )
        prefs.edit().putString(KEY_CHAT_HISTORY, arr.toString()).apply()
        renderGroupedChatNotification(context, arr)

        // 2. Try direct native HTTP write to Firestore REST API
        val senderId = prefs.getString(KEY_SENDER_ID, "") ?: ""
        val senderName = prefs.getString(KEY_SENDER_NAME, "") ?: ""
        val senderRole = prefs.getString(KEY_SENDER_ROLE, "parent") ?: "parent"
        val senderClass = prefs.getString(KEY_SENDER_CLASS, "") ?: ""
        val relayUrl = prefs.getString(KEY_RELAY_URL, "") ?: ""
        val relaySecret = prefs.getString(KEY_RELAY_SECRET, "") ?: ""

        var sentDirectly = false
        if (senderId.isNotBlank()) {
            sentDirectly = postMessageToFirestoreRest(
                senderId = senderId,
                senderName = senderName.ifBlank { senderId },
                senderRole = senderRole,
                senderClass = senderClass,
                text = replyText
            )
            if (sentDirectly && relayUrl.isNotBlank()) {
                triggerRelayPushForReply(
                    relayUrl = relayUrl,
                    relaySecret = relaySecret,
                    senderId = senderId,
                    senderName = senderName.ifBlank { senderId },
                    text = replyText
                )
            }
        }

        // 3. Fallback: if offline or no saved user context yet, queue for WebView
        if (!sentDirectly) {
            val pendingRaw = prefs.getString(KEY_PENDING_REPLIES, "[]") ?: "[]"
            val pendingArr = try { JSONArray(pendingRaw) } catch (_: Throwable) { JSONArray() }
            pendingArr.put(replyText)
            prefs.edit().putString(KEY_PENDING_REPLIES, pendingArr.toString()).apply()

            try {
                nativeOnChatReply(replyText)
            } catch (_: Throwable) {
            }
        }
    }

    private fun postMessageToFirestoreRest(
        senderId: String,
        senderName: String,
        senderRole: String,
        senderClass: String,
        text: String
    ): Boolean {
        return try {
            val nowMs = System.currentTimeMillis()
            val rand = (10000..99999).random()
            val docId = "gmsg_${nowMs}_$rand"

            val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
            sdf.timeZone = TimeZone.getTimeZone("UTC")
            val createdAtIso = sdf.format(Date(nowMs))

            val fields = JSONObject().apply {
                put("senderId", JSONObject().put("stringValue", senderId))
                put("senderName", JSONObject().put("stringValue", senderName))
                put("senderRole", JSONObject().put("stringValue", senderRole))
                if (senderClass.isNotBlank()) {
                    put("senderClass", JSONObject().put("stringValue", senderClass))
                }
                put("text", JSONObject().put("stringValue", text))
                put("createdAt", JSONObject().put("stringValue", createdAtIso))
            }
            val bodyJson = JSONObject().put("fields", fields).toString()

            val url = URL("https://firestore.googleapis.com/v1/projects/$PROJECT_ID/databases/(default)/documents/group_messages?documentId=$docId")
            val conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 10000
                readTimeout = 10000
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
            }
            conn.outputStream.use { it.write(bodyJson.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            conn.disconnect()
            code in 200..299
        } catch (_: Throwable) {
            false
        }
    }

    private fun triggerRelayPushForReply(
        relayUrl: String,
        relaySecret: String,
        senderId: String,
        senderName: String,
        text: String
    ) {
        try {
            val tokensUrl = URL("https://firestore.googleapis.com/v1/projects/$PROJECT_ID/databases/(default)/documents/fcmTokens?pageSize=500")
            val tConn = (tokensUrl.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 8000
                readTimeout = 8000
            }
            if (tConn.responseCode !in 200..299) {
                tConn.disconnect()
                return
            }
            val respText = tConn.inputStream.bufferedReader().use { it.readText() }
            tConn.disconnect()

            val docs = JSONObject(respText).optJSONArray("documents") ?: return
            val targetTokens = JSONArray()
            val seen = HashSet<String>()
            for (i in 0 until docs.length()) {
                val fields = docs.optJSONObject(i)?.optJSONObject("fields") ?: continue
                val uname = fields.optJSONObject("username")?.optString("stringValue") ?: ""
                val tok = fields.optJSONObject("token")?.optString("stringValue") ?: ""
                if (tok.isNotBlank() && uname != senderId && seen.add(tok)) {
                    targetTokens.put(tok)
                }
            }
            if (targetTokens.length() == 0) return

            val payload = JSONObject().apply {
                put("tokens", targetTokens)
                put("title", "Pesan Baru dari $senderName")
                put("body", text)
                put(
                    "data",
                    JSONObject().apply {
                        put("category", "Pesan")
                        put("senderName", senderName)
                    }
                )
            }.toString()

            val rConn = (URL(relayUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 10000
                readTimeout = 10000
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
                if (relaySecret.isNotBlank()) {
                    setRequestProperty("X-TPQ-Secret", relaySecret)
                }
            }
            rConn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
            rConn.responseCode
            rConn.disconnect()
        } catch (_: Throwable) {
        }
    }

    fun flushPendingRepliesToRust(context: Context) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val pendingRaw = prefs.getString(KEY_PENDING_REPLIES, "[]") ?: "[]"
        val pendingArr = try { JSONArray(pendingRaw) } catch (_: Throwable) { JSONArray() }
        if (pendingArr.length() == 0) return

        for (i in 0 until pendingArr.length()) {
            val txt = pendingArr.optString(i, "").trim()
            if (txt.isNotEmpty()) {
                try {
                    nativeOnChatReply(txt)
                } catch (_: Throwable) {
                }
            }
        }
        prefs.edit().putString(KEY_PENDING_REPLIES, "[]").apply()
    }

    private fun cropCircleBitmap(src: Bitmap, sizePx: Int = 128): Bitmap {
        val scaled = Bitmap.createScaledBitmap(src, sizePx, sizePx, true)
        val output = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(output)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        val rect = Rect(0, 0, sizePx, sizePx)
        canvas.drawARGB(0, 0, 0, 0)
        canvas.drawCircle(sizePx / 2f, sizePx / 2f, sizePx / 2f, paint)
        paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC_IN)
        canvas.drawBitmap(scaled, rect, rect, paint)
        return output
    }

    private fun createInitialsBitmap(name: String, sizePx: Int = 128): Bitmap {
        val output = Bitmap.createBitmap(sizePx, sizePx, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(output)
        val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#6D28D9")
        }
        canvas.drawCircle(sizePx / 2f, sizePx / 2f, sizePx / 2f, bgPaint)

        val cleaned = name.replace(Regex("^(ustadzah|ustadz|ust\\.?|wali\\s+dari|wali)\\s+", RegexOption.IGNORE_CASE), "").trim()
        val parts = cleaned.split(Regex("\\s+")).filter { it.isNotBlank() }
        val initials = when {
            parts.isEmpty() -> "T"
            parts.size == 1 -> parts[0].take(2).uppercase()
            else -> "${parts[0][0]}${parts[1][0]}".uppercase()
        }

        val textPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textSize = sizePx * 0.42f
            isFakeBoldText = true
            textAlign = Paint.Align.CENTER
        }
        val y = (sizePx / 2f) - ((textPaint.descent() + textPaint.ascent()) / 2f)
        canvas.drawText(initials, sizePx / 2f, y, textPaint)
        return output
    }

    private fun fetchAvatarBitmap(urlStr: String, fallbackName: String): Bitmap {
        if (urlStr.startsWith("http://") || urlStr.startsWith("https://")) {
            try {
                val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                    connectTimeout = 2500
                    readTimeout = 2500
                    doInput = true
                }
                conn.connect()
                if (conn.responseCode in 200..299) {
                    conn.inputStream.use { stream ->
                        val rawBmp = BitmapFactory.decodeStream(stream)
                        if (rawBmp != null) {
                            return cropCircleBitmap(rawBmp, 128)
                        }
                    }
                }
            } catch (_: Throwable) {
            }
        }
        return createInitialsBitmap(fallbackName, 128)
    }

    private fun renderGroupedChatNotification(context: Context, messages: JSONArray) {
        val manager = ensureChannel(context)

        val me = Person.Builder().setName("Anda").build()
        val style = NotificationCompat.MessagingStyle(me)
            .setConversationTitle("Grup Komunikasi TPQ Nurul Karomah")
            .setGroupConversation(true)

        var latestSenderBitmap: Bitmap? = null
        val bitmapCache = mutableMapOf<String, Bitmap>()

        for (i in 0 until messages.length()) {
            val obj = messages.optJSONObject(i) ?: continue
            val sender = obj.optString("sender", "Grup TPQ")
            val avatarUrl = obj.optString("avatar", "")
            val text = obj.optString("text", "")
            val time = obj.optLong("time", System.currentTimeMillis())

            val person = if (sender == "Anda") {
                me
            } else {
                val cacheKey = if (avatarUrl.isNotBlank()) avatarUrl else "init:$sender"
                val bmp = bitmapCache.getOrPut(cacheKey) { fetchAvatarBitmap(avatarUrl, sender) }
                latestSenderBitmap = bmp
                Person.Builder()
                    .setName(sender)
                    .setIcon(IconCompat.createWithBitmap(bmp))
                    .build()
            }
            style.addMessage(text, time, person)
        }

        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra("open_route", "pesan")
        }
        val openFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
        val openPendingIntent = PendingIntent.getActivity(context, CHAT_NOTIFICATION_ID, openIntent, openFlags)

        val remoteInput = RemoteInput.Builder(KEY_TEXT_REPLY)
            .setLabel("Balas pesan grup...")
            .build()

        val replyIntent = Intent(context, TpqReplyReceiver::class.java)
        val replyFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
        val replyPendingIntent = PendingIntent.getBroadcast(
            context,
            CHAT_NOTIFICATION_ID + 1,
            replyIntent,
            replyFlags
        )

        val replyAction = NotificationCompat.Action.Builder(
            android.R.drawable.ic_menu_send,
            "Balas",
            replyPendingIntent
        )
            .addRemoteInput(remoteInput)
            .setAllowGeneratedReplies(true)
            .build()

        val notifBuilder = NotificationCompat.Builder(context, TpqFirebaseMessagingService.CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setStyle(style)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setAutoCancel(true)
            .setOnlyAlertOnce(false)
            .setContentIntent(openPendingIntent)
            .addAction(replyAction)

        if (latestSenderBitmap != null) {
            notifBuilder.setLargeIcon(latestSenderBitmap)
        }

        manager.notify(CHAT_NOTIFICATION_ID, notifBuilder.build())
    }

    @JvmStatic
    fun clearChatNotifications() {
        val ctx = appContext ?: return
        ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_CHAT_HISTORY, "[]")
            .apply()
        val manager = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.cancel(CHAT_NOTIFICATION_ID)
    }

    private fun ensureDownloadChannel(context: Context): NotificationManager {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                DOWNLOAD_CHANNEL_ID,
                DOWNLOAD_CHANNEL_NAME,
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Progres pengunduhan dokumen TPQ Nurul Karomah"
                setSound(null, null)
                enableVibration(false)
            }
            manager.createNotificationChannel(channel)
        }
        return manager
    }

    private fun buildOpenFilePendingIntent(
        context: Context,
        uri: Uri,
        mimeType: String,
        reqCode: Int
    ): PendingIntent {
        val viewIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, mimeType.ifBlank { "*/*" })
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
        return PendingIntent.getActivity(context, reqCode, viewIntent, flags)
    }

    private fun postDownloadProgress(
        manager: NotificationManager,
        context: Context,
        notifId: Int,
        fileName: String,
        progress: Int,
        indeterminate: Boolean
    ) {
        val notification = NotificationCompat.Builder(context, DOWNLOAD_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("Mengunduh Dokumen")
            .setContentText(if (indeterminate) fileName else "$fileName ($progress%)")
            .setProgress(100, progress.coerceIn(0, 100), indeterminate)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .build()
        manager.notify(notifId, notification)
    }

    private fun postDownloadComplete(
        context: Context,
        notifId: Int,
        fileName: String,
        savedUri: Uri?,
        mimeType: String
    ) {
        val manager = ensureChannel(context)
        val builder = NotificationCompat.Builder(context, TpqFirebaseMessagingService.CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle("Unduhan Selesai")
            .setContentText("$fileName — Ketuk untuk membuka")
            .setProgress(0, 0, false)
            .setOngoing(false)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
        if (savedUri != null) {
            builder.setContentIntent(buildOpenFilePendingIntent(context, savedUri, mimeType, notifId))
        }
        manager.notify(notifId, builder.build())
    }

    private fun postDownloadFailed(
        context: Context,
        notifId: Int,
        fileName: String,
        reason: String
    ) {
        val manager = ensureChannel(context)
        val notification = NotificationCompat.Builder(context, TpqFirebaseMessagingService.CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_notify_error)
            .setContentTitle("Unduhan Gagal")
            .setContentText("$fileName ($reason)")
            .setProgress(0, 0, false)
            .setOngoing(false)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .build()
        manager.notify(notifId, notification)
    }

    private fun openDownloadOutput(
        context: Context,
        safeName: String,
        resolvedMime: String
    ): Pair<OutputStream, Uri?>? {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                put(MediaStore.Downloads.MIME_TYPE, resolvedMime)
                put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
            }
            val uri = context.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: return null
            val out = context.contentResolver.openOutputStream(uri) ?: return null
            Pair(out, uri)
        } else {
            val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
            if (!dir.exists()) dir.mkdirs()
            val outFile = File(dir, safeName)
            val uri = try {
                FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", outFile)
            } catch (_: Throwable) {
                Uri.fromFile(outFile)
            }
            Pair(FileOutputStream(outFile), uri)
        }
    }

    @JvmStatic
    fun saveFileToDownloads(fileName: String, mimeType: String, base64Data: String): Boolean {
        val ctx = appContext ?: return false
        val safeName = fileName.ifBlank { "dokumen_tpq_${System.currentTimeMillis()}" }
        val resolvedMime = mimeType.ifBlank { "application/octet-stream" }
        val notifId = downloadNotifCounter.incrementAndGet()
        val dlManager = ensureDownloadChannel(ctx)

        return try {
            postDownloadProgress(dlManager, ctx, notifId, safeName, 5, false)

            val cleanBase64 = if (base64Data.contains(",")) {
                base64Data.substringAfter(",")
            } else {
                base64Data
            }
            val bytes = Base64.decode(cleanBase64, Base64.DEFAULT)
            postDownloadProgress(dlManager, ctx, notifId, safeName, 25, false)

            val pair = openDownloadOutput(ctx, safeName, resolvedMime)
                ?: throw IllegalStateException("Tidak dapat membuat file di folder Download")
            val (outStream, savedUri) = pair

            outStream.use { out ->
                val total = bytes.size.coerceAtLeast(1)
                val chunkSize = 16 * 1024
                var written = 0
                var lastPct = 25
                while (written < bytes.size) {
                    val len = minOf(chunkSize, bytes.size - written)
                    out.write(bytes, written, len)
                    written += len
                    val pct = 25 + ((written.toLong() * 75L) / total.toLong()).toInt()
                    if (pct - lastPct >= 10 || written >= bytes.size) {
                        lastPct = pct
                        postDownloadProgress(dlManager, ctx, notifId, safeName, pct, false)
                    }
                }
                out.flush()
            }

            postDownloadComplete(ctx, notifId, safeName, savedUri, resolvedMime)
            Handler(Looper.getMainLooper()).post {
                Toast.makeText(ctx, "Berhasil diunduh ke Download: $safeName", Toast.LENGTH_LONG).show()
            }
            true
        } catch (e: Throwable) {
            postDownloadFailed(ctx, notifId, safeName, e.message ?: "Kesalahan penyimpanan")
            Handler(Looper.getMainLooper()).post {
                Toast.makeText(ctx, "Gagal mengunduh file: ${e.message}", Toast.LENGTH_LONG).show()
            }
            false
        }
    }

    @JvmStatic
    fun downloadUrlToDownloads(urlStr: String, fileName: String, mimeType: String): Boolean {
        val ctx = appContext ?: return false
        val safeName = fileName.ifBlank {
            val guessed = Uri.parse(urlStr).lastPathSegment?.substringAfterLast('/')
            if (!guessed.isNullOrBlank()) guessed else "dokumen_tpq_${System.currentTimeMillis()}"
        }
        val notifId = downloadNotifCounter.incrementAndGet()
        val dlManager = ensureDownloadChannel(ctx)

        return try {
            postDownloadProgress(dlManager, ctx, notifId, safeName, 0, true)

            val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                instanceFollowRedirects = true
                connectTimeout = 15000
                readTimeout = 30000
            }
            val code = conn.responseCode
            if (code !in 200..299) {
                conn.disconnect()
                throw IllegalStateException("HTTP $code")
            }

            val resolvedMime = mimeType.ifBlank {
                conn.contentType?.substringBefore(';')?.trim().orEmpty().ifBlank { "application/octet-stream" }
            }
            val totalBytes = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                conn.contentLengthLong
            } else {
                conn.contentLength.toLong()
            }

            val pair = openDownloadOutput(ctx, safeName, resolvedMime)
                ?: throw IllegalStateException("Tidak dapat membuat file di folder Download")
            val (outStream, savedUri) = pair

            conn.inputStream.use { input ->
                outStream.use { out ->
                    val buffer = ByteArray(16 * 1024)
                    var downloaded = 0L
                    var lastPct = -1
                    var lastUpdateMs = 0L
                    while (true) {
                        val read = input.read(buffer)
                        if (read == -1) break
                        out.write(buffer, 0, read)
                        downloaded += read
                        val nowMs = System.currentTimeMillis()
                        if (totalBytes > 0) {
                            val pct = ((downloaded * 100L) / totalBytes).toInt().coerceIn(0, 99)
                            if (pct - lastPct >= 5 || nowMs - lastUpdateMs >= 400L) {
                                lastPct = pct
                                lastUpdateMs = nowMs
                                postDownloadProgress(dlManager, ctx, notifId, safeName, pct, false)
                            }
                        } else if (nowMs - lastUpdateMs >= 500L) {
                            lastUpdateMs = nowMs
                            postDownloadProgress(dlManager, ctx, notifId, safeName, 0, true)
                        }
                    }
                    out.flush()
                }
            }
            conn.disconnect()

            postDownloadComplete(ctx, notifId, safeName, savedUri, resolvedMime)
            Handler(Looper.getMainLooper()).post {
                Toast.makeText(ctx, "Berhasil diunduh ke Download: $safeName", Toast.LENGTH_LONG).show()
            }
            true
        } catch (e: Throwable) {
            postDownloadFailed(ctx, notifId, safeName, e.message ?: "Gagal mengunduh")
            Handler(Looper.getMainLooper()).post {
                Toast.makeText(ctx, "Gagal mengunduh file: ${e.message}", Toast.LENGTH_LONG).show()
            }
            false
        }
    }

    private fun emitApkUpdateProgress(
        progress: Int,
        downloadedBytes: Long,
        totalBytes: Long,
        status: String,
        message: String = ""
    ) {
        try {
            val obj = JSONObject().apply {
                put("progress", progress.coerceIn(0, 100))
                put("downloadedBytes", downloadedBytes)
                put("totalBytes", totalBytes)
                put("status", status)
                put("message", message)
            }
            nativeOnApkUpdateProgress(obj.toString())
        } catch (_: Throwable) {
        }
    }

    private fun getCachedUpdateApkFile(context: Context): File {
        return File(context.cacheDir, "tpq_update.apk")
    }

    @JvmStatic
    fun installDownloadedApk(): Boolean {
        val ctx = appContext ?: return false
        val apkFile = getCachedUpdateApkFile(ctx)
        if (!apkFile.exists() || apkFile.length() <= 0L) {
            emitApkUpdateProgress(0, 0L, 0L, "error", "File pembaruan tidak ditemukan. Silakan unduh ulang.")
            return false
        }

        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.packageManager.canRequestPackageInstalls()) {
                emitApkUpdateProgress(
                    100,
                    apkFile.length(),
                    apkFile.length(),
                    "permission_required",
                    "Aktifkan izin 'Instal aplikasi tidak dikenal' untuk TPQ Nurul Karomah, lalu ketuk Pasang Sekarang."
                )
                val settingsIntent = Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:${ctx.packageName}")
                ).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                ctx.startActivity(settingsIntent)
                return false
            }

            val apkUri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.fileprovider", apkFile)
            val installIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(apkUri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            emitApkUpdateProgress(
                100,
                apkFile.length(),
                apkFile.length(),
                "installing",
                "Membuka pemasang aplikasi Android..."
            )
            ctx.startActivity(installIntent)
            true
        } catch (e: Throwable) {
            emitApkUpdateProgress(
                100,
                apkFile.length(),
                apkFile.length(),
                "error",
                "Gagal membuka pemasang: ${e.message}"
            )
            false
        }
    }

    @JvmStatic
    fun downloadAndInstallApk(urlStr: String): Boolean {
        val ctx = appContext ?: return false
        val apkFile = getCachedUpdateApkFile(ctx)
        return try {
            emitApkUpdateProgress(0, 0L, 0L, "downloading", "Menghubungkan ke server pembaruan...")

            val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                instanceFollowRedirects = true
                connectTimeout = 20000
                readTimeout = 60000
            }
            val code = conn.responseCode
            if (code !in 200..299) {
                conn.disconnect()
                throw IllegalStateException("Server mengembalikan status HTTP $code")
            }

            val totalBytes = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                conn.contentLengthLong
            } else {
                conn.contentLength.toLong()
            }

            val tempFile = File(ctx.cacheDir, "tpq_update.apk.part")
            if (tempFile.exists()) tempFile.delete()

            conn.inputStream.use { input ->
                FileOutputStream(tempFile).use { out ->
                    val buffer = ByteArray(32 * 1024)
                    var downloaded = 0L
                    var lastPct = -1
                    var lastEmitMs = 0L

                    while (true) {
                        val read = input.read(buffer)
                        if (read == -1) break
                        out.write(buffer, 0, read)
                        downloaded += read

                        val nowMs = System.currentTimeMillis()
                        val pct = if (totalBytes > 0L) {
                            ((downloaded * 100L) / totalBytes).toInt().coerceIn(0, 99)
                        } else {
                            0
                        }
                        if (pct != lastPct || nowMs - lastEmitMs >= 180L) {
                            lastPct = pct
                            lastEmitMs = nowMs
                            emitApkUpdateProgress(pct, downloaded, totalBytes, "downloading", "Mengunduh pembaruan...")
                        }
                    }
                    out.flush()
                }
            }
            conn.disconnect()

            if (apkFile.exists()) apkFile.delete()
            if (!tempFile.renameTo(apkFile)) {
                tempFile.copyTo(apkFile, overwrite = true)
                tempFile.delete()
            }

            installDownloadedApk()
        } catch (e: Throwable) {
            emitApkUpdateProgress(0, 0L, 0L, "error", "Gagal mengunduh pembaruan: ${e.message}")
            false
        }
    }
}
