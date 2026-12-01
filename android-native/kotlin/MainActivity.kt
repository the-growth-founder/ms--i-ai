package com.msai.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.webkit.DownloadListener
import android.webkit.PermissionRequest
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.WindowCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class MainActivity : AppCompatActivity() {

    companion object {
        const val ASSET_HOST = "appassets.androidplatform.net"
        const val START_URL = "https://$ASSET_HOST/assets/public/index.html"
        const val EXTRA_ACTION = "msai_action"
        const val EXTRA_CHAT = "msai_chat"
    }

    private lateinit var webView: WebView
    private lateinit var bridge: MSNativeBridge
    private lateinit var assetLoader: WebViewAssetLoader

    private var pageReady = false
    private var pendingIntentJson: String? = null

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var cameraPhotoUri: Uri? = null

    private data class QueuedPermission(
        val permissions: Array<String>,
        val onResult: (Boolean) -> Unit
    )

    private val permissionQueue = ArrayDeque<QueuedPermission>()
    private var activePermissionRequest: QueuedPermission? = null

    private lateinit var permissionLauncher: ActivityResultLauncher<Array<String>>
    private lateinit var fileChooserLauncher: ActivityResultLauncher<Intent>

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        setTheme(R.style.Theme_MSAi)
        super.onCreate(savedInstanceState)

        permissionLauncher = registerForActivityResult(
            ActivityResultContracts.RequestMultiplePermissions()
        ) { results ->
            val allGranted = results.values.isNotEmpty() && results.values.all { it }
            val current = activePermissionRequest
            activePermissionRequest = null
            current?.onResult?.invoke(allGranted)
            drainPermissionQueue()
        }

        fileChooserLauncher = registerForActivityResult(
            ActivityResultContracts.StartActivityForResult()
        ) { result ->
            val callback = filePathCallback
            filePathCallback = null
            if (callback == null) return@registerForActivityResult

            if (result.resultCode != Activity.RESULT_OK) {
                callback.onReceiveValue(null)
                cameraPhotoUri = null
                return@registerForActivityResult
            }

            val data = result.data
            val uris = mutableListOf<Uri>()
            val clipData = data?.clipData
            if (clipData != null && clipData.itemCount > 0) {
                for (i in 0 until clipData.itemCount) {
                    clipData.getItemAt(i).uri?.let { uris.add(it) }
                }
            } else if (data?.data != null) {
                uris.add(data.data!!)
            } else if (cameraPhotoUri != null) {
                uris.add(cameraPhotoUri!!)
            }

            cameraPhotoUri = null
            callback.onReceiveValue(if (uris.isEmpty()) null else uris.toTypedArray())
        }

        assetLoader = WebViewAssetLoader.Builder()
            .setDomain(ASSET_HOST)
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this)
        webView.setBackgroundColor(Color.parseColor("#161617"))
        setContentView(webView)

        try {
            WindowCompat.setDecorFitsSystemWindows(window, true)
            @Suppress("DEPRECATION")
            window.statusBarColor = Color.parseColor("#161617")
            @Suppress("DEPRECATION")
            window.navigationBarColor = Color.parseColor("#161617")
            WindowCompat.getInsetsController(window, window.decorView).apply {
                isAppearanceLightStatusBars = false
                isAppearanceLightNavigationBars = false
            }
        } catch (_: Throwable) {
        }

        bridge = MSNativeBridge(this, webView)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            cacheMode = WebSettings.LOAD_DEFAULT
            setSupportMultipleWindows(false)
        }

        // Attach native bridge BEFORE loading the page so window.MSNative is available immediately
        webView.addJavascriptInterface(bridge, "MSNative")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest
            ): Boolean {
                val uri = request.url ?: return false
                val scheme = uri.scheme?.lowercase(Locale.ROOT) ?: ""
                if (uri.host == ASSET_HOST) {
                    return false
                }
                if (scheme == "http" || scheme == "https" || scheme == "mailto" || scheme == "tel") {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, uri))
                    } catch (_: Exception) {
                    }
                    return true
                }
                return false
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                pageReady = true
                val pending = pendingIntentJson
                pendingIntentJson = null
                if (pending != null) {
                    dispatchIntentToWeb(pending)
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    val needed = mutableListOf<String>()
                    if (request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) &&
                        ContextCompat.checkSelfPermission(
                            this@MainActivity,
                            Manifest.permission.RECORD_AUDIO
                        ) != PackageManager.PERMISSION_GRANTED
                    ) {
                        needed.add(Manifest.permission.RECORD_AUDIO)
                    }
                    if (request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE) &&
                        ContextCompat.checkSelfPermission(
                            this@MainActivity,
                            Manifest.permission.CAMERA
                        ) != PackageManager.PERMISSION_GRANTED
                    ) {
                        needed.add(Manifest.permission.CAMERA)
                    }

                    if (needed.isEmpty()) {
                        request.grant(request.resources)
                    } else {
                        enqueuePermissions(needed.toTypedArray()) { allGranted ->
                            if (allGranted) {
                                request.grant(request.resources)
                            } else {
                                request.deny()
                            }
                        }
                    }
                }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                callback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback

                val acceptTypes = fileChooserParams.acceptTypes
                    .filter { it.isNotBlank() }
                    .toTypedArray()
                val wantsImage = acceptTypes.isEmpty() ||
                    acceptTypes.any { it.startsWith("image/") || it == "*/*" }

                val docIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = if (acceptTypes.size == 1) acceptTypes[0] else "*/*"
                    if (acceptTypes.size > 1) {
                        putExtra(Intent.EXTRA_MIME_TYPES, acceptTypes)
                    }
                    if (fileChooserParams.mode == FileChooserParams.MODE_OPEN_MULTIPLE) {
                        putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                    }
                }

                val extraIntents = mutableListOf<Intent>()
                if (wantsImage) {
                    createCameraIntent()?.let { extraIntents.add(it) }
                }

                val chooser = Intent.createChooser(docIntent, "Select File").apply {
                    if (extraIntents.isNotEmpty()) {
                        putExtra(Intent.EXTRA_INITIAL_INTENTS, extraIntents.toTypedArray())
                    }
                }

                return try {
                    fileChooserLauncher.launch(chooser)
                    true
                } catch (_: Exception) {
                    filePathCallback = null
                    false
                }
            }
        }

        webView.setDownloadListener(DownloadListener { url, _, contentDisposition, mimeType, _ ->
            val fileName = URLUtil.guessFileName(url, contentDisposition, mimeType)
            val safeMime = if (!mimeType.isNullOrBlank()) mimeType else "application/octet-stream"
            when {
                url.startsWith("blob:") -> {
                    val js = """
                        (async () => {
                          try {
                            const res = await fetch(${JSONObject.quote(url)});
                            const blob = await res.blob();
                            const reader = new FileReader();
                            reader.onloadend = () => {
                              if (window.MSNative) {
                                window.MSNative.call('dl_' + Date.now(), 'saveFile', JSON.stringify({
                                  name: ${JSONObject.quote(fileName)},
                                  mime: ${JSONObject.quote(safeMime)},
                                  data: reader.result
                                }));
                              }
                            };
                            reader.readAsDataURL(blob);
                          } catch (e) {}
                        })();
                    """.trimIndent()
                    webView.evaluateJavascript(js, null)
                }
                url.startsWith("data:") -> {
                    val payload = JSONObject()
                        .put("name", fileName)
                        .put("mime", safeMime)
                        .put("data", url)
                        .toString()
                    bridge.call("dl_${System.currentTimeMillis()}", "saveFile", payload)
                }
                else -> {
                    try {
                        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    } catch (_: Exception) {
                    }
                }
            }
        })

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript(
                    """
                    (() => {
                      if (window.__nb && typeof window.__nb.back === 'function') {
                        return window.__nb.back() ? 'handled' : 'exit';
                      }
                      const p = document.getElementById('page');
                      if (p && p.classList.contains('show')) {
                        const b = p.querySelector('[data-back]');
                        if (b) { b.click(); return 'handled'; }
                      }
                      const sh = document.getElementById('sheet');
                      if (sh && sh.classList.contains('show')) {
                        const sc = document.getElementById('sheetScrim');
                        if (sc) { sc.click(); return 'handled'; }
                      }
                      const dr = document.getElementById('drawer');
                      if (dr && dr.classList.contains('show')) {
                        const sc = document.getElementById('drScrim');
                        if (sc) { sc.click(); return 'handled'; }
                      }
                      return 'exit';
                    })();
                    """.trimIndent()
                ) { result ->
                    if (result != "\"handled\"") {
                        if (webView.canGoBack()) {
                            webView.goBack()
                        } else {
                            finish()
                        }
                    }
                }
            }
        })

        try {
            handleIncomingIntent(intent)
        } catch (_: Throwable) {
        }
        webView.loadUrl(START_URL)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        try {
            handleIncomingIntent(intent)
        } catch (_: Throwable) {
        }
    }

    override fun onDestroy() {
        if (::bridge.isInitialized) {
            bridge.destroy()
        }
        if (::webView.isInitialized) {
            webView.destroy()
        }
        super.onDestroy()
    }

    fun ensurePermission(permission: String, onResult: (Boolean) -> Unit) {
        if (ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED) {
            onResult(true)
            return
        }
        runOnUiThread {
            enqueuePermissions(arrayOf(permission), onResult)
        }
    }

    private fun enqueuePermissions(permissions: Array<String>, onResult: (Boolean) -> Unit) {
        permissionQueue.addLast(QueuedPermission(permissions, onResult))
        drainPermissionQueue()
    }

    private fun drainPermissionQueue() {
        if (activePermissionRequest != null) return
        val next = permissionQueue.removeFirstOrNull() ?: return
        val allAlreadyGranted = next.permissions.all {
            ContextCompat.checkSelfPermission(this, it) == PackageManager.PERMISSION_GRANTED
        }
        if (allAlreadyGranted) {
            next.onResult(true)
            drainPermissionQueue()
            return
        }
        activePermissionRequest = next
        permissionLauncher.launch(next.permissions)
    }

    private fun createCameraIntent(): Intent? {
        return try {
            val timestamp = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
            val storageDir = getExternalFilesDir(Environment.DIRECTORY_PICTURES) ?: cacheDir
            val imageFile = File.createTempFile("MSAI_${timestamp}_", ".jpg", storageDir)
            val uri = FileProvider.getUriForFile(
                this,
                "${applicationContext.packageName}.fileprovider",
                imageFile
            )
            cameraPhotoUri = uri
            Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent == null) return
        val payload = JSONObject()

        val explicitAction = intent.getStringExtra(EXTRA_ACTION)
        if (!explicitAction.isNullOrBlank()) {
            payload.put("action", explicitAction)
            intent.getStringExtra(EXTRA_CHAT)?.let { payload.put("chat", it) }
        } else {
            when (intent.action) {
                Intent.ACTION_ASSIST, "android.intent.action.VOICE_COMMAND" -> {
                    payload.put("action", "voice")
                }
                Intent.ACTION_SEND -> {
                    payload.put("action", "share")
                    val mime = intent.type ?: ""
                    if (mime.startsWith("text/")) {
                        val sharedText = intent.getStringExtra(Intent.EXTRA_TEXT) ?: ""
                        if (sharedText.startsWith("http://") || sharedText.startsWith("https://")) {
                            payload.put("url", sharedText)
                        } else {
                            payload.put("text", sharedText)
                        }
                    } else if (mime.startsWith("image/")) {
                        val imageUri: Uri? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
                        } else {
                            @Suppress("DEPRECATION")
                            intent.getParcelableExtra(Intent.EXTRA_STREAM)
                        }
                        if (imageUri != null) {
                            readUriAsDataUrl(imageUri, mime)?.let { payload.put("image", it) }
                        }
                    }
                }
                Intent.ACTION_VIEW -> {
                    val dataUri = intent.data
                    val qAction = dataUri?.getQueryParameter("action")
                    if (!qAction.isNullOrBlank()) {
                        payload.put("action", qAction)
                        dataUri.getQueryParameter("text")?.let { payload.put("text", it) }
                        dataUri.getQueryParameter("url")?.let { payload.put("url", it) }
                    }
                }
            }
        }

        if (payload.length() == 0) return
        val json = payload.toString()
        if (pageReady) {
            dispatchIntentToWeb(json)
        } else {
            pendingIntentJson = json
        }
    }

    private fun readUriAsDataUrl(uri: Uri, mime: String): String? {
        return try {
            val bytes = contentResolver.openInputStream(uri)?.use { it.readBytes() } ?: return null
            val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
            "data:$mime;base64,$b64"
        } catch (_: Exception) {
            null
        }
    }

    private fun dispatchIntentToWeb(json: String) {
        webView.post {
            val script = "window.__nb && window.__nb.intent && window.__nb.intent(${JSONObject.quote(json)});"
            webView.evaluateJavascript(script, null)
        }
    }
}
