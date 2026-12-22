package com.tpq.nurulkaromah

import android.Manifest
import android.app.DownloadManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.view.View
import android.webkit.CookieManager
import android.webkit.URLUtil
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.Toast
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging

class MainActivity : TauriActivity() {
  private var appWebView: WebView? = null
  private var lastSafeTopDp: Int = 34

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
      navigationBarStyle = SystemBarStyle.light(Color.WHITE, Color.WHITE)
    )
    super.onCreate(savedInstanceState)

    WindowCompat.getInsetsController(window, window.decorView).apply {
      isAppearanceLightStatusBars = false
      isAppearanceLightNavigationBars = true
    }

    val contentView = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(contentView) { view, windowInsets ->
      val navBars = windowInsets.getInsets(WindowInsetsCompat.Type.navigationBars())
      val statusTop = windowInsets.getInsets(WindowInsetsCompat.Type.statusBars()).top
      val cutoutTop = windowInsets.getInsets(WindowInsetsCompat.Type.displayCutout()).top
      val maxTopPx = maxOf(statusTop, cutoutTop)
      val density = resources.displayMetrics.density
      if (density > 0f && maxTopPx > 0) {
        lastSafeTopDp = (maxTopPx / density).toInt()
      }
      injectSafeTopCss()

      // Only pad navigationBars (NOT ime) and DO NOT consume insets so WebView layout never glitches
      // when returning from notification shade / inline reply keyboard.
      view.setPadding(navBars.left, 0, navBars.right, navBars.bottom)
      windowInsets
    }

    TpqFcmBridge.init(applicationContext)
    TpqFcmBridge.setCurrentActivity(this)
    ensureNotificationChannel()
    requestAppPermissionsIfNeeded()
    syncFcmTokenToBridge()
    handleLaunchIntent(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    handleLaunchIntent(intent)
    findViewById<View>(android.R.id.content)?.let { ViewCompat.requestApplyInsets(it) }
    injectSafeTopCss()
  }

  override fun onResume() {
    super.onResume()
    TpqFcmBridge.setCurrentActivity(this)
    TpqFcmBridge.flushPendingRepliesToRust(applicationContext)
    findViewById<View>(android.R.id.content)?.let { ViewCompat.requestApplyInsets(it) }
    injectSafeTopCss()
  }

  private fun handleLaunchIntent(intent: Intent?) {
    val route = intent?.getStringExtra("open_route")
    if (!route.isNullOrBlank()) {
      if (route == "pesan") {
        TpqFcmBridge.clearChatNotifications()
      }
      TpqFcmBridge.notifyOpenRoute(route)
      intent.removeExtra("open_route")
    }
  }

  private fun injectSafeTopCss() {
    val wv = appWebView ?: return
    val topPx = lastSafeTopDp
    val js = "document.documentElement.classList.add('native-app');document.documentElement.style.setProperty('--safe-top', '${topPx}px');"
    wv.post { wv.evaluateJavascript(js, null) }
    wv.postDelayed({ wv.evaluateJavascript(js, null) }, 400)
    wv.postDelayed({ wv.evaluateJavascript(js, null) }, 1200)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    appWebView = webView
    webView.settings.apply {
      loadsImagesAutomatically = true
      blockNetworkImage = false
      blockNetworkLoads = false
      domStorageEnabled = true
      databaseEnabled = true
      allowFileAccess = true
      allowContentAccess = true
      mediaPlaybackRequiresUserGesture = false
      javaScriptCanOpenWindowsAutomatically = true
      @Suppress("DEPRECATION")
      setGeolocationEnabled(true)
      mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
      setSupportZoom(false)
      builtInZoomControls = false
      displayZoomControls = false
    }
    CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)

    webView.setDownloadListener { url, userAgent, contentDisposition, mimeType, _ ->
      if (url.startsWith("http://") || url.startsWith("https://")) {
        try {
          val request = DownloadManager.Request(Uri.parse(url))
          val fileName = URLUtil.guessFileName(url, contentDisposition, mimeType)
          request.setMimeType(mimeType)
          request.addRequestHeader("User-Agent", userAgent)
          request.setTitle(fileName)
          request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
          request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
          val dm = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
          dm.enqueue(request)
          Toast.makeText(this, "Mengunduh $fileName...", Toast.LENGTH_SHORT).show()
        } catch (_: Throwable) {
          Toast.makeText(this, "Gagal mengunduh file", Toast.LENGTH_SHORT).show()
        }
      }
    }

    injectSafeTopCss()
  }

  private fun ensureNotificationChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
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
  }

  private fun requestAppPermissionsIfNeeded() {
    val needed = mutableListOf<String>()
    if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
      needed.add(Manifest.permission.CAMERA)
    }
    if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
      needed.add(Manifest.permission.ACCESS_FINE_LOCATION)
    }
    if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
      needed.add(Manifest.permission.ACCESS_COARSE_LOCATION)
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
        needed.add(Manifest.permission.POST_NOTIFICATIONS)
      }
      if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_IMAGES) != PackageManager.PERMISSION_GRANTED) {
        needed.add(Manifest.permission.READ_MEDIA_IMAGES)
      }
    } else {
      if (ContextCompat.checkSelfPermission(this, Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
        needed.add(Manifest.permission.WRITE_EXTERNAL_STORAGE)
      }
      if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
        needed.add(Manifest.permission.READ_EXTERNAL_STORAGE)
      }
    }

    if (needed.isNotEmpty()) {
      ActivityCompat.requestPermissions(this, needed.toTypedArray(), 1001)
    }
  }

  private fun syncFcmTokenToBridge() {
    TpqFcmBridge.getSavedToken(this)?.let { cached ->
      TpqFcmBridge.forwardTokenToRust(cached)
    }

    try {
      if (FirebaseApp.getApps(this).isNotEmpty()) {
        FirebaseMessaging.getInstance().token.addOnSuccessListener { token ->
          if (!token.isNullOrBlank()) {
            TpqFcmBridge.saveAndForwardToken(applicationContext, token)
          }
        }
      }
    } catch (_: Throwable) {
    }
  }
}
