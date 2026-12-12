package com.tpq.nurulkaromah

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.RemoteInput

class TpqReplyReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val remoteInput = RemoteInput.getResultsFromIntent(intent) ?: return
        val replyText = remoteInput.getCharSequence(TpqFcmBridge.KEY_TEXT_REPLY)?.toString()?.trim()
        if (replyText.isNullOrEmpty()) return

        val appCtx = context.applicationContext
        val pendingResult = goAsync()
        Thread {
            try {
                TpqFcmBridge.handleInlineChatReplyBlocking(appCtx, replyText)
            } finally {
                pendingResult.finish()
            }
        }.start()
    }
}
