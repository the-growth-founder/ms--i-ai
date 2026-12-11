package com.msai.app

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.MediaStore
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import okhttp3.Call
import okhttp3.Dns
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.InetAddress
import java.net.UnknownHostException
import java.nio.ByteBuffer
import java.nio.CharBuffer
import java.nio.charset.CodingErrorAction
import java.security.KeyStore
import java.text.SimpleDateFormat
import java.time.Instant
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class MSNativeBridge(
    private val activity: MainActivity,
    private val webView: WebView
) {
    companion object {
        const val CHANNEL_ID = "msai_notifications"
        const val ALARMS_PREFS_NAME = "msai_alarms_prefs"
        const val DAILY_BRIEF_REQ_CODE = 4401
        private const val PREFS_NAME = "msai_biometric_prefs"
        private const val KEY_ALIAS = "msai_biometric_aes_key"
        private const val MAX_TTS_CHUNK_LEN = 3500
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private val executor = Executors.newCachedThreadPool()

    private fun isBlockedAddress(addr: InetAddress): Boolean {
        if (addr.isAnyLocalAddress || addr.isLoopbackAddress || addr.isLinkLocalAddress ||
            addr.isSiteLocalAddress || addr.isMulticastAddress
        ) {
            return true
        }
        val b = addr.address
        if (b.size == 4) {
            val b0 = b[0].toInt() and 0xFF
            val b1 = b[1].toInt() and 0xFF
            if (b0 == 0 || b0 == 10 || b0 == 127) return true
            if (b0 == 100 && b1 in 64..127) return true
            if (b0 == 169 && b1 == 254) return true
            if (b0 == 172 && b1 in 16..31) return true
            if (b0 == 192 && b1 == 168) return true
        } else if (b.size == 16) {
            val first = b[0].toInt() and 0xFF
            val second = b[1].toInt() and 0xFF
            if ((first and 0xFE) == 0xFC) return true
            if (first == 0xFE && (second and 0xC0) == 0x80) return true
            val isV4Mapped = (0..9).all { b[it].toInt() == 0 } &&
                (b[10].toInt() and 0xFF) == 0xFF &&
                (b[11].toInt() and 0xFF) == 0xFF
            if (isV4Mapped) {
                val v4 = InetAddress.getByAddress(b.copyOfRange(12, 16))
                if (isBlockedAddress(v4)) return true
            }
        }
        return false
    }

    // OkHttp's Dns is a Kotlin interface, so it cannot be built with a lambda: a SAM conversion
    // only applies to Java interfaces. Implement it explicitly or the Kotlin compile fails with
    // "Interface 'Dns' does not have constructors".
    private val safeDns: Dns = object : Dns {
        override fun lookup(hostname: String): List<InetAddress> {
            val addrs = Dns.SYSTEM.lookup(hostname)
            if (addrs.any { isBlockedAddress(it) }) {
                throw UnknownHostException("Blocked private or reserved network address for $hostname")
            }
            return addrs
        }
    }

    private val safeHttpClient = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(120, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .followRedirects(true)
        .dns(safeDns)
        .addNetworkInterceptor { chain ->
            val req = chain.request()
            if (!req.url.isHttps) {
                throw IOException("Blocked: only https:// addresses can be used")
            }
            val remoteAddr = chain.connection()?.socket()?.inetAddress
            if (remoteAddr != null && isBlockedAddress(remoteAddr)) {
                throw IOException("Blocked private or reserved network address")
            }
            chain.proceed(req)
        }
        .build()

    private val localHttpClient = OkHttpClient.Builder()
        .connectTimeout(30, TimeUnit.SECONDS)
        .readTimeout(120, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .followRedirects(true)
        .build()

    private val activeHttpCalls = ConcurrentHashMap<String, Call>()

    @Volatile
    private var destroyed = false

    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private val ttsInitLatch = CountDownLatch(1)
    private val pendingUtterances = ConcurrentHashMap<String, String>()

    private var speechRecognizer: SpeechRecognizer? = null
    private var activeListenId: String? = null
    private var lastPartialText: String = ""
    private var activePrintWebView: WebView? = null

    init {
        try {
            ensureNotificationChannel()
        } catch (_: Throwable) {
        }
        initTts()
    }

    private fun initTts() {
        mainHandler.post {
            try {
                tts = TextToSpeech(activity.applicationContext) { status ->
                    ttsReady = (status == TextToSpeech.SUCCESS)
                    if (ttsReady) {
                        try {
                            tts?.setAudioAttributes(
                                AudioAttributes.Builder()
                                    .setUsage(AudioAttributes.USAGE_ASSISTANT)
                                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                                    .build()
                            )
                            tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                                override fun onStart(utteranceId: String?) {}

                                override fun onDone(utteranceId: String?) {
                                    if (utteranceId == null) return
                                    val cbId = pendingUtterances.remove(utteranceId)
                                    if (cbId != null) {
                                        resolveJs(cbId, JSONObject().put("ok", true).toString())
                                    }
                                }

                                @Deprecated("Deprecated in Android API")
                                override fun onError(utteranceId: String?) {
                                    if (utteranceId == null) return
                                    val cbId = pendingUtterances.remove(utteranceId)
                                    if (cbId != null) {
                                        rejectJs(cbId, "Text-to-speech playback failed")
                                    }
                                }

                                override fun onError(utteranceId: String?, errorCode: Int) {
                                    if (utteranceId == null) return
                                    val cbId = pendingUtterances.remove(utteranceId)
                                    if (cbId != null) {
                                        rejectJs(cbId, "Text-to-speech error ($errorCode)")
                                    }
                                }

                                override fun onStop(utteranceId: String?, interrupted: Boolean) {
                                    if (utteranceId == null) return
                                    val cbId = pendingUtterances.remove(utteranceId)
                                    if (cbId != null) {
                                        resolveJs(cbId, JSONObject().put("stopped", true).toString())
                                    }
                                }
                            })
                        } catch (_: Throwable) {
                        }
                    }
                    ttsInitLatch.countDown()
                }
            } catch (_: Throwable) {
                ttsReady = false
                ttsInitLatch.countDown()
            }
        }
    }

    @JavascriptInterface
    fun features(): String {
        val list = JSONArray()
        listOf(
            "http",
            "abort",
            "speak",
            "stopSpeak",
            "listen",
            "listenStop",
            "notify",
            "remind",
            "saveFile",
            "print",
            "share",
            "keepAlive",
            "biometricSave",
            "biometricUnlock",
            "dailyBrief",
            "saveState",
            "loadState"
        ).forEach { list.put(it) }
        return list.toString()
    }

    @JavascriptInterface
    fun call(id: String, method: String, argsJson: String) {
        executor.execute {
            try {
                val args = if (argsJson.isBlank()) JSONObject() else JSONObject(argsJson)
                when (method) {
                    "http" -> handleHttp(id, args)
                    "abort" -> handleAbort(id, args)
                    "speak" -> handleSpeak(id, args)
                    "stopSpeak" -> handleStopSpeak(id)
                    "listen" -> handleListen(id, args)
                    "listenStop" -> handleListenStop(id, args)
                    "notify" -> handleNotify(id, args)
                    "remind" -> handleRemind(id, args)
                    "saveFile" -> handleSaveFile(id, args)
                    "print" -> handlePrint(id, args)
                    "share" -> handleShare(id, args)
                    "keepAlive" -> handleKeepAlive(id, args)
                    "biometricSave" -> handleBiometricSave(id, args)
                    "biometricUnlock" -> handleBiometricUnlock(id)
                    "dailyBrief" -> handleDailyBrief(id, args)
                    "saveState" -> handleSaveState(id, args)
                    "loadState" -> handleLoadState(id)
                    else -> rejectJs(id, "Unsupported native method: $method")
                }
            } catch (e: Exception) {
                rejectJs(id, e.message ?: "Native call failed")
            }
        }
    }

    fun destroy() {
        destroyed = true
        activeHttpCalls.values.forEach {
            try {
                it.cancel()
            } catch (_: Exception) {
            }
        }
        activeHttpCalls.clear()
        mainHandler.post {
            try {
                speechRecognizer?.destroy()
                speechRecognizer = null
            } catch (_: Exception) {
            }
            try {
                activePrintWebView?.destroy()
                activePrintWebView = null
            } catch (_: Exception) {
            }
            try {
                tts?.stop()
                tts?.shutdown()
                tts = null
            } catch (_: Exception) {
            }
        }
        executor.shutdownNow()
    }

    // ==================== 1. HTTP (OkHttp Streaming, No CORS) ====================

    private fun handleHttp(id: String, args: JSONObject) {
        val url = args.optString("url", "")
        if (url.isBlank()) {
            rejectJs(id, "Missing URL")
            return
        }
        val allowLocal = args.optBoolean("local", false)
        if (!allowLocal && !url.startsWith("https://", ignoreCase = true)) {
            rejectJs(id, "Blocked: only https:// addresses can be used")
            return
        }
        val method = args.optString("method", "GET").uppercase(Locale.ROOT)
        val headersObj = args.optJSONObject("headers")
        val bodyStr = if (args.isNull("body")) null else args.optString("body", "")

        val reqBuilder = Request.Builder().url(url)
        var contentTypeHeader: String? = null
        if (headersObj != null) {
            val keys = headersObj.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                val v = headersObj.optString(k, "")
                if (k.equals("content-type", ignoreCase = true)) {
                    contentTypeHeader = v
                }
                reqBuilder.header(k, v)
            }
        }

        val needsBody = method == "POST" || method == "PUT" || method == "PATCH" || method == "DELETE"
        if (needsBody && bodyStr != null) {
            val mediaType = (contentTypeHeader ?: "application/json; charset=utf-8").toMediaTypeOrNull()
            reqBuilder.method(method, bodyStr.toRequestBody(mediaType))
        } else if (method == "POST" || method == "PUT" || method == "PATCH") {
            reqBuilder.method(method, ByteArray(0).toRequestBody(null))
        } else {
            reqBuilder.method(method, null)
        }

        val client = if (allowLocal) localHttpClient else safeHttpClient
        val call = client.newCall(reqBuilder.build())
        activeHttpCalls[id] = call

        try {
            call.execute().use { response ->
                val respHeaders = JSONObject()
                for (i in 0 until response.headers.size) {
                    val name = response.headers.name(i).lowercase(Locale.ROOT)
                    respHeaders.put(name, response.headers.value(i))
                }
                sendHttpHead(id, response.code, respHeaders.toString())

                val bodyStream = response.body?.byteStream()
                if (bodyStream != null) {
                    val decoder = Charsets.UTF_8.newDecoder()
                        .onMalformedInput(CodingErrorAction.REPLACE)
                        .onUnmappableCharacter(CodingErrorAction.REPLACE)
                    val readBuf = ByteArray(4096)
                    var carry = ByteArray(0)
                    val charBuf = CharBuffer.allocate(8192)

                    while (true) {
                        val n = bodyStream.read(readBuf)
                        if (n == -1) break
                        if (n == 0) continue

                        val combined = ByteArray(carry.size + n)
                        if (carry.isNotEmpty()) {
                            System.arraycopy(carry, 0, combined, 0, carry.size)
                        }
                        System.arraycopy(readBuf, 0, combined, carry.size, n)

                        val bb = ByteBuffer.wrap(combined)
                        charBuf.clear()
                        decoder.decode(bb, charBuf, false)
                        charBuf.flip()
                        if (charBuf.hasRemaining()) {
                            sendHttpChunk(id, charBuf.toString())
                        }
                        carry = if (bb.hasRemaining()) {
                            ByteArray(bb.remaining()).also { bb.get(it) }
                        } else {
                            ByteArray(0)
                        }
                    }

                    // Flush remaining bytes cleanly
                    val bbFinal = ByteBuffer.wrap(carry)
                    charBuf.clear()
                    decoder.decode(bbFinal, charBuf, true)
                    decoder.flush(charBuf)
                    charBuf.flip()
                    if (charBuf.hasRemaining()) {
                        sendHttpChunk(id, charBuf.toString())
                    }
                }

                sendHttpEnd(id)
            }
        } catch (e: Exception) {
            if (!call.isCanceled()) {
                rejectJs(id, e.message ?: "Network request failed")
            }
        } finally {
            activeHttpCalls.remove(id)
        }
    }

    private fun handleAbort(id: String, args: JSONObject) {
        val targetId = args.optString("id", "")
        activeHttpCalls.remove(targetId)?.cancel()
        resolveJs(id, JSONObject().put("aborted", true).toString())
    }

    // ==================== 2. SPEAK / STOP SPEAK (Native TTS) ====================

    private fun handleSpeak(id: String, args: JSONObject) {
        val text = args.optString("text", "").trim()
        val lang = args.optString("lang", "en-US").trim()
        if (text.isEmpty()) {
            resolveJs(id, JSONObject().put("ok", true).toString())
            return
        }

        ttsInitLatch.await(4, TimeUnit.SECONDS)
        val engine = tts
        if (!ttsReady || engine == null) {
            rejectJs(id, "Text-to-speech engine not ready")
            return
        }

        val isBangla = lang.startsWith("bn", ignoreCase = true) || Regex("[\\u0980-\\u09FF]").containsMatchIn(text)

        mainHandler.post {
            try {
                if (isBangla) {
                    val bd = Locale("bn", "BD")
                    val inLoc = Locale("bn", "IN")
                    val bdRes = engine.isLanguageAvailable(bd)
                    val inRes = engine.isLanguageAvailable(inLoc)
                    when {
                        bdRes >= TextToSpeech.LANG_AVAILABLE -> engine.language = bd
                        inRes >= TextToSpeech.LANG_AVAILABLE -> engine.language = inLoc
                        else -> {
                            rejectJs(id, "No Bangla voice — install it in Google Text-to-speech")
                            return@post
                        }
                    }
                } else {
                    val target = try {
                        Locale.forLanguageTag(lang)
                    } catch (_: Exception) {
                        Locale.getDefault()
                    }
                    val avail = engine.isLanguageAvailable(target)
                    engine.language = if (avail >= TextToSpeech.LANG_AVAILABLE) target else Locale.getDefault()
                }

                engine.setSpeechRate(1.03f)
                val chunks = splitTtsChunks(text, MAX_TTS_CHUNK_LEN)
                val finalUtterId = "u_$id"
                pendingUtterances[finalUtterId] = id

                val params = Bundle().apply {
                    putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1.0f)
                }

                var rc = TextToSpeech.SUCCESS
                for (i in chunks.indices) {
                    val queueMode = if (i == 0) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD
                    val uid = if (i == chunks.lastIndex) finalUtterId else "u_${id}_p$i"
                    rc = engine.speak(chunks[i], queueMode, params, uid)
                    if (rc != TextToSpeech.SUCCESS) break
                }

                if (rc != TextToSpeech.SUCCESS) {
                    pendingUtterances.remove(finalUtterId)
                    rejectJs(id, "Could not start speech playback")
                }
            } catch (e: Exception) {
                rejectJs(id, e.message ?: "Speech error")
            }
        }
    }

    private fun splitTtsChunks(text: String, maxLen: Int): List<String> {
        if (text.length <= maxLen) return listOf(text)
        val out = mutableListOf<String>()
        var start = 0
        while (start < text.length) {
            val endLimit = minOf(start + maxLen, text.length)
            if (endLimit == text.length) {
                out.add(text.substring(start).trim())
                break
            }
            // Prefer breaking on sentence boundary (., !, ?, Bangla dari ।, or newline)
            var splitAt = -1
            for (i in endLimit downTo start + (maxLen / 2)) {
                val c = text[i - 1]
                if (c == '.' || c == '!' || c == '?' || c == '\u0964' || c == '\n') {
                    splitAt = i
                    break
                }
            }
            if (splitAt == -1) {
                val lastSpace = text.lastIndexOf(' ', endLimit)
                splitAt = if (lastSpace > start + (maxLen / 3)) lastSpace else endLimit
            }
            val chunk = text.substring(start, splitAt).trim()
            if (chunk.isNotEmpty()) out.add(chunk)
            start = splitAt
            while (start < text.length && text[start].isWhitespace()) start++
        }
        return if (out.isEmpty()) listOf(text.take(maxLen)) else out
    }

    private fun stopSpeakInternal() {
        mainHandler.post {
            try {
                tts?.stop()
            } catch (_: Exception) {
            }
            val leftover = pendingUtterances.entries.toList()
            pendingUtterances.clear()
            leftover.forEach { (_, cbId) ->
                resolveJs(cbId, JSONObject().put("stopped", true).toString())
            }
        }
    }

    private fun handleStopSpeak(id: String) {
        stopSpeakInternal()
        resolveJs(id, JSONObject().put("ok", true).toString())
    }

    // ==================== 3. LISTEN (Native SpeechRecognizer) ====================

    private fun handleListen(id: String, args: JSONObject) {
        val lang = args.optString("lang", "bn-BD").ifBlank { "bn-BD" }
        // Always stop any playing TTS before opening microphone
        stopSpeakInternal()

        activity.ensurePermission(Manifest.permission.RECORD_AUDIO) { granted ->
            if (!granted) {
                rejectJs(id, "Microphone permission denied")
                return@ensurePermission
            }

            mainHandler.postDelayed({
                startSpeechRecognizerOnMain(id, lang)
            }, 120)
        }
    }

    private fun startSpeechRecognizerOnMain(id: String, lang: String) {
        if (!SpeechRecognizer.isRecognitionAvailable(activity)) {
            rejectJs(id, "Speech recognition not available on this device")
            return
        }

        // Destroy any previous recognizer cleanly to prevent ERROR_RECOGNIZER_BUSY on consecutive turns
        try {
            speechRecognizer?.cancel()
            speechRecognizer?.destroy()
        } catch (_: Exception) {
        }
        speechRecognizer = null

        activeListenId = id
        lastPartialText = ""

        val recognizer = SpeechRecognizer.createSpeechRecognizer(activity)
        speechRecognizer = recognizer

        fun finishListen(text: String) {
            if (activeListenId != id) return
            activeListenId = null
            try {
                recognizer.destroy()
            } catch (_: Exception) {
            }
            if (speechRecognizer === recognizer) {
                speechRecognizer = null
            }
            resolveJs(id, JSONObject().put("text", text).toString())
        }

        recognizer.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}

            override fun onPartialResults(partialResults: Bundle?) {
                val list = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                val partial = list?.firstOrNull()?.trim().orEmpty()
                if (partial.isNotEmpty()) {
                    lastPartialText = partial
                    evalJs("window.__nb && window.__nb.partial && window.__nb.partial(${JSONObject.quote(id)}, ${JSONObject.quote(partial)});")
                }
            }

            override fun onResults(results: Bundle?) {
                val list = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                val best = list?.firstOrNull()?.trim().orEmpty().ifEmpty { lastPartialText }
                finishListen(best)
            }

            override fun onError(error: Int) {
                when (error) {
                    SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> {
                        if (activeListenId == id) {
                            activeListenId = null
                            try {
                                recognizer.destroy()
                            } catch (_: Exception) {
                            }
                            if (speechRecognizer === recognizer) speechRecognizer = null
                            rejectJs(id, "Microphone permission denied")
                        }
                    }
                    else -> {
                        // Resolve with partial or empty text so Live Voice smoothly keeps listening
                        finishListen(lastPartialText)
                    }
                }
            }

            override fun onEvent(eventType: Int, params: Bundle?) {}
        })

        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L)
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1200L)
        }

        try {
            recognizer.startListening(intent)
        } catch (e: Exception) {
            finishListen("")
        }
    }

    private fun handleListenStop(id: String, args: JSONObject) {
        val cancel = args.optBoolean("cancel", false)
        mainHandler.post {
            val activeId = activeListenId
            val rec = speechRecognizer
            if (cancel) {
                activeListenId = null
                try {
                    rec?.cancel()
                    rec?.destroy()
                } catch (_: Exception) {
                }
                if (speechRecognizer === rec) {
                    speechRecognizer = null
                }
                if (activeId != null) {
                    resolveJs(activeId, JSONObject().put("text", "").toString())
                }
            } else {
                try {
                    rec?.stopListening()
                } catch (_: Exception) {
                }
                if (rec == null && activeId != null) {
                    activeListenId = null
                    resolveJs(activeId, JSONObject().put("text", lastPartialText).toString())
                }
            }
            resolveJs(id, JSONObject().put("ok", true).toString())
        }
    }

    // ==================== 4. NOTIFY ====================

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = activity.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val channel = NotificationChannel(
                CHANNEL_ID,
                "MS-@i Notifications",
                NotificationManager.IMPORTANCE_HIGH
            )
            nm.createNotificationChannel(channel)
        }
    }

    private fun handleNotify(id: String, args: JSONObject) {
        val title = args.optString("title", "MS-@i")
        val body = args.optString("body", "")
        val chat = args.optString("chat", "")

        val post = {
            ensureNotificationChannel()
            val intent = Intent(activity, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(MainActivity.EXTRA_ACTION, "open")
                if (chat.isNotBlank()) putExtra(MainActivity.EXTRA_CHAT, chat)
            }
            val pi = PendingIntent.getActivity(
                activity,
                (System.currentTimeMillis() % 100000).toInt(),
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val notification = NotificationCompat.Builder(activity, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_msai)
                .setColor(0xFFFF5A1F.toInt())
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setContentIntent(pi)
                .build()

            val nm = activity.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify((System.currentTimeMillis() % Int.MAX_VALUE).toInt(), notification)
            resolveJs(id, JSONObject().put("ok", true).toString())
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            activity.ensurePermission(Manifest.permission.POST_NOTIFICATIONS) { granted ->
                if (granted) post() else rejectJs(id, "Notification permission denied")
            }
        } else {
            post()
        }
    }

    // ==================== 5. REMIND ====================

    private fun parseReminderEpochMs(args: JSONObject): Long {
        val raw = args.opt("at")
        val fallback = System.currentTimeMillis() + 60_000L
        if (raw == null || raw == JSONObject.NULL) return fallback
        if (raw is Number) {
            val v = raw.toLong()
            return if (v > 0L) v else fallback
        }
        val str = raw.toString().trim()
        if (str.isEmpty()) return fallback
        str.toLongOrNull()?.let { if (it > 0L) return it }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                return Instant.parse(str).toEpochMilli()
            } catch (_: Exception) {
            }
        }
        val patterns = arrayOf(
            "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
            "yyyy-MM-dd'T'HH:mm:ss'Z'",
            "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
            "yyyy-MM-dd'T'HH:mm:ssXXX"
        )
        for (pattern in patterns) {
            try {
                val sdf = SimpleDateFormat(pattern, Locale.US).apply {
                    timeZone = TimeZone.getTimeZone("UTC")
                }
                val parsed = sdf.parse(str)
                if (parsed != null) return parsed.time
            } catch (_: Exception) {
            }
        }
        return fallback
    }

    private fun persistReminderForReboot(at: Long, title: String, body: String) {
        try {
            val prefs = activity.getSharedPreferences(ALARMS_PREFS_NAME, Context.MODE_PRIVATE)
            val arr = JSONArray(prefs.getString("reminders_json", "[]") ?: "[]")
            val next = JSONArray()
            val now = System.currentTimeMillis()
            for (i in 0 until arr.length()) {
                val item = arr.optJSONObject(i) ?: continue
                if (item.optLong("at", 0L) > now) next.put(item)
            }
            next.put(
                JSONObject()
                    .put("at", at)
                    .put("title", title)
                    .put("body", body)
            )
            prefs.edit().putString("reminders_json", next.toString()).apply()
        } catch (_: Throwable) {
        }
    }

    private fun handleRemind(id: String, args: JSONObject) {
        val at = parseReminderEpochMs(args)
        val title = args.optString("title", "MS-@i Reminder")
        val body = args.optString("body", "")

        val intent = Intent(activity, ReminderReceiver::class.java).apply {
            putExtra("title", title)
            putExtra("body", body)
        }
        val reqCode = ((at xor (at ushr 32)).toInt() and 0x7FFFFFFF) % 100000
        val pi = PendingIntent.getBroadcast(
            activity,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val am = activity.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        scheduleExactOrFallback(am, at, pi)
        persistReminderForReboot(at, title, body)
        resolveJs(id, JSONObject().put("ok", true).put("at", at).toString())
    }

    private fun scheduleExactOrFallback(am: AlarmManager, triggerAt: Long, pi: PendingIntent) {
        val canExact = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            am.canScheduleExactAlarms()
        } else {
            true
        }
        try {
            if (canExact) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
            }
        } catch (_: SecurityException) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi)
        }
    }

    // ==================== 6. SAVE FILE (MediaStore Downloads) ====================

    private fun handleSaveFile(id: String, args: JSONObject) {
        val name = args.optString("name", "ms-ai-${System.currentTimeMillis()}.txt")
            .replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val mime = args.optString("mime", "application/octet-stream").ifBlank { "application/octet-stream" }
        val rawData = args.optString("data", "")
        val overwrite = args.optBoolean("overwrite", false)

        val bytes: ByteArray = if (rawData.startsWith("data:") && rawData.contains(",")) {
            val b64 = rawData.substringAfter(",")
            Base64.decode(b64, Base64.DEFAULT)
        } else {
            rawData.toByteArray(Charsets.UTF_8)
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val relPath = Environment.DIRECTORY_DOWNLOADS + "/MS-Ai/"
            val resolver = activity.contentResolver
            var targetUri: android.net.Uri? = null

            if (overwrite) {
                try {
                    val projection = arrayOf(MediaStore.Downloads._ID)
                    val selection = "${MediaStore.Downloads.DISPLAY_NAME} = ? AND (${MediaStore.Downloads.RELATIVE_PATH} = ? OR ${MediaStore.Downloads.RELATIVE_PATH} = ?)"
                    val selArgs = arrayOf(name, relPath, Environment.DIRECTORY_DOWNLOADS + "/MS-Ai")
                    resolver.query(MediaStore.Downloads.EXTERNAL_CONTENT_URI, projection, selection, selArgs, null)?.use { cursor ->
                        if (cursor.moveToFirst()) {
                            val existingId = cursor.getLong(0)
                            targetUri = android.content.ContentUris.withAppendedId(
                                MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                                existingId
                            )
                        }
                    }
                } catch (_: Throwable) {
                    targetUri = null
                }
            }

            if (targetUri != null) {
                try {
                    resolver.openOutputStream(targetUri!!, "wt")?.use { it.write(bytes) }
                } catch (_: Throwable) {
                    try {
                        resolver.delete(targetUri!!, null, null)
                    } catch (_: Throwable) {
                    }
                    targetUri = null
                }
            }

            if (targetUri == null) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, name)
                    put(MediaStore.Downloads.MIME_TYPE, mime)
                    put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/MS-Ai")
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: throw IllegalStateException("Could not create file in Downloads")
                resolver.openOutputStream(uri)?.use { it.write(bytes) }
                values.clear()
                values.put(MediaStore.Downloads.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
            }
        } else {
            @Suppress("DEPRECATION")
            val dir = File(
                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                "MS-Ai"
            )
            dir.mkdirs()
            FileOutputStream(File(dir, name), false).use { it.write(bytes) }
        }

        resolveJs(id, JSONObject().put("saved", name).toString())
    }

    // ==================== 7. PRINT (Save as PDF via PrintManager) ====================

    private fun handlePrint(id: String, args: JSONObject) {
        val html = args.optString("html", "")
        val title = args.optString("title", "MS-@i Document").ifBlank { "MS-@i Document" }

        mainHandler.post {
            try {
                try {
                    activePrintWebView?.destroy()
                } catch (_: Exception) {
                }
                val printWebView = WebView(activity)
                activePrintWebView = printWebView
                printWebView.webViewClient = object : WebViewClient() {
                    override fun onPageFinished(view: WebView, url: String?) {
                        val printManager = activity.getSystemService(Context.PRINT_SERVICE) as PrintManager
                        val adapter = view.createPrintDocumentAdapter(title)
                        printManager.print(title, adapter, PrintAttributes.Builder().build())
                        resolveJs(id, JSONObject().put("ok", true).toString())
                    }
                }
                printWebView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null)
            } catch (e: Exception) {
                rejectJs(id, e.message ?: "Print failed")
            }
        }
    }

    // ==================== 8. SHARE ====================

    private fun handleShare(id: String, args: JSONObject) {
        val text = args.optString("text", "")
        mainHandler.post {
            try {
                val shareIntent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_TEXT, text)
                }
                activity.startActivity(Intent.createChooser(shareIntent, "Share via"))
                resolveJs(id, JSONObject().put("ok", true).toString())
            } catch (e: Exception) {
                rejectJs(id, e.message ?: "Share failed")
            }
        }
    }

    // ==================== 9. KEEP ALIVE (Foreground Service) ====================

    private fun handleKeepAlive(id: String, args: JSONObject) {
        val on = args.optBoolean("on", false)
        val title = args.optString("title", "MS-@i is working...")
        mainHandler.post {
            try {
                val svcIntent = Intent(activity, KeepAliveService::class.java).apply {
                    putExtra("title", title)
                }
                if (on) {
                    ContextCompat.startForegroundService(activity, svcIntent)
                } else {
                    activity.stopService(svcIntent)
                }
                resolveJs(id, JSONObject().put("on", on).toString())
            } catch (e: Exception) {
                rejectJs(id, e.message ?: "Keep-alive error")
            }
        }
    }

    // ==================== 10. BIOMETRIC SAVE & UNLOCK (Android Keystore) ====================

    private fun getOrCreateKeystoreKey(): SecretKey {
        val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val existing = keyStore.getKey(KEY_ALIAS, null) as? SecretKey
        if (existing != null) return existing

        val keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        val spec = KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        keyGenerator.init(spec)
        return keyGenerator.generateKey()
    }

    private fun handleBiometricSave(id: String, args: JSONObject) {
        val pin = args.optString("pin", "")
        if (pin.isEmpty()) {
            // Empty PIN explicitly clears any stored biometric credential (e.g., on Erase Everything)
            activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                .remove("pin_ct")
                .remove("pin_iv")
                .apply()
            resolveJs(id, JSONObject().put("ok", true).put("cleared", true).toString())
            return
        }
        runBiometricPrompt("Save PIN with Biometrics") { ok, err ->
            if (!ok) {
                rejectJs(id, err ?: "Biometric authentication failed")
                return@runBiometricPrompt
            }
            try {
                val key = getOrCreateKeystoreKey()
                val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                cipher.init(Cipher.ENCRYPT_MODE, key)
                val encrypted = cipher.doFinal(pin.toByteArray(Charsets.UTF_8))
                val iv = cipher.iv
                activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
                    .putString("pin_ct", Base64.encodeToString(encrypted, Base64.NO_WRAP))
                    .putString("pin_iv", Base64.encodeToString(iv, Base64.NO_WRAP))
                    .apply()
                resolveJs(id, JSONObject().put("ok", true).toString())
            } catch (e: Exception) {
                rejectJs(id, e.message ?: "Could not save biometric PIN")
            }
        }
    }

    private fun handleBiometricUnlock(id: String) {
        val prefs = activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val ctB64 = prefs.getString("pin_ct", null)
        val ivB64 = prefs.getString("pin_iv", null)
        if (ctB64.isNullOrBlank() || ivB64.isNullOrBlank()) {
            rejectJs(id, "No biometric PIN saved")
            return
        }

        runBiometricPrompt("Unlock MS-@i") { ok, err ->
            if (!ok) {
                rejectJs(id, err ?: "Biometric unlock canceled")
                return@runBiometricPrompt
            }
            try {
                val key = getOrCreateKeystoreKey()
                val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                val iv = Base64.decode(ivB64, Base64.NO_WRAP)
                cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
                val pinBytes = cipher.doFinal(Base64.decode(ctB64, Base64.NO_WRAP))
                val pin = String(pinBytes, Charsets.UTF_8)
                resolveJs(id, JSONObject().put("pin", pin).toString())
            } catch (e: Exception) {
                rejectJs(id, e.message ?: "Biometric decryption failed")
            }
        }
    }

    private fun runBiometricPrompt(title: String, onDone: (Boolean, String?) -> Unit) {
        mainHandler.post {
            val authenticators = BiometricManager.Authenticators.BIOMETRIC_STRONG or
                BiometricManager.Authenticators.DEVICE_CREDENTIAL
            val canAuth = BiometricManager.from(activity).canAuthenticate(authenticators)
            if (canAuth != BiometricManager.BIOMETRIC_SUCCESS) {
                onDone(false, "Biometrics not configured on this device")
                return@post
            }

            val prompt = BiometricPrompt(
                activity,
                ContextCompat.getMainExecutor(activity),
                object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                        onDone(true, null)
                    }

                    override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                        onDone(false, errString.toString())
                    }
                }
            )
            val info = BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .setAllowedAuthenticators(authenticators)
                .build()
            prompt.authenticate(info)
        }
    }

    // ==================== 11. DAILY BRIEF ====================

    private fun handleDailyBrief(id: String, args: JSONObject) {
        val time = if (args.isNull("time")) "" else args.optString("time", "").trim()
        val am = activity.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val intent = Intent(activity, DailyBriefReceiver::class.java).apply {
            putExtra("time", time)
        }
        val pi = PendingIntent.getBroadcast(
            activity,
            DAILY_BRIEF_REQ_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val alarmPrefs = activity.getSharedPreferences(ALARMS_PREFS_NAME, Context.MODE_PRIVATE)
        if (time.isEmpty()) {
            am.cancel(pi)
            alarmPrefs.edit().remove("daily_brief_time").apply()
            resolveJs(id, JSONObject().put("scheduled", false).toString())
            return
        }

        val parts = time.split(":")
        val hour = parts.getOrNull(0)?.toIntOrNull()?.coerceIn(0, 23) ?: 8
        val minute = parts.getOrNull(1)?.toIntOrNull()?.coerceIn(0, 59) ?: 0

        val cal = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            if (timeInMillis <= System.currentTimeMillis()) {
                add(Calendar.DAY_OF_YEAR, 1)
            }
        }
        scheduleExactOrFallback(am, cal.timeInMillis, pi)
        alarmPrefs.edit().putString("daily_brief_time", time).apply()
        resolveJs(id, JSONObject().put("scheduled", true).put("time", time).toString())
    }

    // ==================== 12. NATIVE PERSISTENT STATE (filesDir Atomic Backup) ====================

    private val stateFileLock = Any()

    private fun handleSaveState(id: String, args: JSONObject) {
        val data = args.optString("data", "")
        if (data.isBlank()) {
            rejectJs(id, "Empty state")
            return
        }
        synchronized(stateFileLock) {
            val dir = activity.filesDir
            val primary = File(dir, "msai_state.json")
            val backup = File(dir, "msai_state.json.bak")
            val temp = File(dir, "msai_state.json.tmp")

            temp.writeText(data, Charsets.UTF_8)
            if (primary.exists() && primary.length() > 2) {
                try {
                    primary.copyTo(backup, overwrite = true)
                } catch (_: Throwable) {
                }
            }
            if (!temp.renameTo(primary)) {
                temp.copyTo(primary, overwrite = true)
                temp.delete()
            }
        }
        resolveJs(id, JSONObject().put("ok", true).toString())
    }

    private fun handleLoadState(id: String) {
        val data = synchronized(stateFileLock) {
            val dir = activity.filesDir
            val primary = File(dir, "msai_state.json")
            val backup = File(dir, "msai_state.json.bak")
            val primaryText = try {
                if (primary.exists() && primary.length() > 2) primary.readText(Charsets.UTF_8) else ""
            } catch (_: Throwable) {
                ""
            }
            if (primaryText.isNotBlank()) {
                primaryText
            } else {
                try {
                    if (backup.exists() && backup.length() > 2) backup.readText(Charsets.UTF_8) else ""
                } catch (_: Throwable) {
                    ""
                }
            }
        }
        resolveJs(id, JSONObject().put("data", data).toString())
    }

    // ==================== JS Bridge Helpers (Main Thread, Safe Escaping) ====================

    private fun evalJs(script: String) {
        if (destroyed) return
        webView.post {
            if (!destroyed) {
                try {
                    webView.evaluateJavascript(script, null)
                } catch (_: Throwable) {
                }
            }
        }
    }

    private fun resolveJs(id: String, jsonPayload: String) {
        evalJs("window.__nb && window.__nb.resolve(${JSONObject.quote(id)}, ${JSONObject.quote(jsonPayload)});")
    }

    private fun rejectJs(id: String, message: String) {
        evalJs("window.__nb && window.__nb.reject(${JSONObject.quote(id)}, ${JSONObject.quote(message)});")
    }

    private fun sendHttpHead(id: String, statusCode: Int, headersJson: String) {
        evalJs("window.__nb && window.__nb.head(${JSONObject.quote(id)}, $statusCode, ${JSONObject.quote(headersJson)});")
    }

    private fun sendHttpChunk(id: String, chunkText: String) {
        evalJs("window.__nb && window.__nb.chunk(${JSONObject.quote(id)}, ${JSONObject.quote(chunkText)});")
    }

    private fun sendHttpEnd(id: String) {
        evalJs("window.__nb && window.__nb.end(${JSONObject.quote(id)});")
    }
}
