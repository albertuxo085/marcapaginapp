package dev.pages.marcapaginapp.twa

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Message
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject
import java.io.File

/**
 * Marcapaginapp para Android: la web de Marcapaginapp en una ventana propia (sin navegador),
 * con notificaciones, compartir, guardar archivos y cámara nativos.
 * La web habla con Android a través de «window.MarcapaginappNative» (clase Puente).
 */
class MainActivity : AppCompatActivity() {

    companion object {
        const val HOST = "marcapaginapp.pages.dev"
        const val INICIO = "https://$HOST/"
        var actual: MainActivity? = null

        fun crearCanales(ctx: Context) {
            if (Build.VERSION.SDK_INT < 26) return
            val nm = ctx.getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(NotificationChannel("mensajes", "Mensajes de tus amigos", NotificationManager.IMPORTANCE_HIGH))
            nm.createNotificationChannel(NotificationChannel("anuncios", "Novedades de Marcapaginapp", NotificationManager.IMPORTANCE_DEFAULT))
        }
    }

    private lateinit var web: WebView
    private var paginaLista = false
    private val jsPendiente = mutableListOf<String>()
    private var archivoCallback: ValueCallback<Array<Uri>>? = null
    private var permisoCamara: PermissionRequest? = null
    private val prefs by lazy { getSharedPreferences("marcapaginapp", MODE_PRIVATE) }

    private val elegirArchivo = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        val cb = archivoCallback; archivoCallback = null
        cb?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(r.resultCode, r.data))
    }
    private val pedirCamara = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        val req = permisoCamara; permisoCamara = null
        if (req != null) { if (ok) req.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) else req.deny() }
    }
    private val pedirAvisos = registerForActivityResult(ActivityResultContracts.RequestPermission()) { _ ->
        prefs.edit().putBoolean("avisos_preguntado", true).apply()
        informarAvisos()
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        actual = this
        crearCanales(this)

        // Contenedor que deja sitio a la barra de estado y a la de navegación (Android 15 dibuja de borde a borde)
        val raiz = FrameLayout(this)
        raiz.setBackgroundColor(ContextCompat.getColor(this, R.color.brand))
        web = WebView(this)
        raiz.addView(web, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
        setContentView(raiz)
        comprobarVisorWeb()
        ViewCompat.setOnApplyWindowInsetsListener(raiz) { v, insets ->
            val b = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime())
            v.setPadding(b.left, b.top, b.right, b.bottom)
            WindowInsetsCompat.CONSUMED
        }

        with(web.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            setSupportMultipleWindows(true)
            javaScriptCanOpenWindowsAutomatically = true
            allowFileAccess = false
            userAgentString = "$userAgentString MarcapaginappAndroid/${BuildConfig.VERSION_CODE}"
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true)
        web.addJavascriptInterface(Puente(), "MarcapaginappNative")

        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = abrirEnlace(request.url, false)
            override fun onPageFinished(view: WebView, url: String) {
                paginaLista = true
                ejecutarPendiente()
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            // <input type="file">: subir libros, foto de perfil, CSV de Goodreads…
            override fun onShowFileChooser(view: WebView, cb: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                archivoCallback?.onReceiveValue(null)
                archivoCallback = cb
                return try { elegirArchivo.launch(params.createIntent()); true } catch (e: Exception) { archivoCallback = null; false }
            }
            // Cámara para el escáner de ISBN
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    if (request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
                        if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                            request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
                        } else { permisoCamara = request; pedirCamara.launch(Manifest.permission.CAMERA) }
                    } else request.deny()
                }
            }
            // Enlaces que abren ventana nueva (target=_blank): se abren fuera de la app
            override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: Message): Boolean {
                val temporal = WebView(this@MainActivity)
                temporal.webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
                        abrirEnlace(r.url, true); v.destroy(); return true
                    }
                }
                (resultMsg.obj as WebView.WebViewTransport).webView = temporal
                resultMsg.sendToTarget()
                return true
            }
        }
        // Descargas con dirección web: la APK nueva la baja la app; lo demás, el navegador del móvil
        web.setDownloadListener { url, _, _, _, _ ->
            if (url.contains("marcapaginapp.apk")) descargarApk(url)   // la APK nueva: la descarga e instala la propia app
            else if (url.startsWith("http")) abrirFuera(Uri.parse(url))
        }

        // Botón «atrás»: primero cierra lo que haya abierto en la app (ficha, lector, resumen); si no hay nada, sale
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                web.evaluateJavascript("(window.MarcapaginappBack&&window.MarcapaginappBack())?'1':'0'") { r ->
                    if (r?.contains("1") != true) {
                        if (web.canGoBack()) web.goBack()
                        else { isEnabled = false; onBackPressedDispatcher.onBackPressed() }
                    }
                }
            }
        })

        val destino = leerIntent(intent)
        if (savedInstanceState != null) web.restoreState(savedInstanceState)
        else web.loadUrl(destino ?: INICIO)
    }

    /**
     * La app enseña la web con el «Android System WebView» del móvil. En móviles antiguos (Android 7 a 9)
     * puede estar sin actualizar y algunas pantallas se verían mal: se avisa una vez por versión y se lleva a Google Play.
     */
    private fun comprobarVisorWeb() {
        val mayor = try {
            Regex("Chrome/(\\d+)").find(android.webkit.WebSettings.getDefaultUserAgent(this))?.groupValues?.get(1)?.toIntOrNull()
        } catch (e: Exception) { null } ?: return
        if (mayor >= 100 || prefs.getInt("aviso_visor_web", 0) == mayor) return
        prefs.edit().putInt("aviso_visor_web", mayor).apply()
        val paquete = (if (Build.VERSION.SDK_INT >= 26) WebView.getCurrentWebViewPackage()?.packageName else null)
            ?: "com.google.android.webview"
        androidx.appcompat.app.AlertDialog.Builder(this)
            .setTitle("Actualiza el visor web de Android")
            .setMessage("Marcapaginapp usa el «Android System WebView» del móvil, y el tuyo está desactualizado (versión $mayor). " +
                "Algunas pantallas podrían verse mal. Actualizarlo es gratis y lo haces en Google Play.")
            .setPositiveButton("Actualizar") { _, _ ->
                try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$paquete"))) }
                catch (e: Exception) { abrirFuera(Uri.parse("https://play.google.com/store/apps/details?id=$paquete")) }
            }
            .setNegativeButton("Ahora no", null)
            .show()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val destino = leerIntent(intent)
        if (destino != null) web.loadUrl(destino)
        ejecutarPendiente()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onResume() {
        super.onResume()
        // Al volver (por ejemplo, de los ajustes de notificaciones), la web comprueba otra vez el permiso
        js("window.onNativeResume&&window.onNativeResume()")
    }

    override fun onDestroy() {
        if (actual === this) actual = null
        super.onDestroy()
    }

    /** Lo que llega al abrir la app: una notificación (abrir Mensajes) o la vuelta del permiso de Google. */
    private fun leerIntent(i: Intent?): String? {
        val d = i?.data
        if (d != null && ((d.scheme == "marcapaginapp" && d.host == "google") || (d.host == HOST && d.path?.startsWith("/google-volver") == true))) {
            val fragmento = d.encodedFragment ?: d.encodedQuery ?: ""
            jsPendiente.add("window.onNativeGoogle&&window.onNativeGoogle(${JSONObject.quote(fragmento)})")
            return null
        }
        val url = i?.getStringExtra("url") ?: return null
        return when {
            url.startsWith("./") -> INICIO + url.removePrefix("./")
            url.startsWith(INICIO) -> url
            else -> null
        }
    }

    private fun ejecutarPendiente() {
        if (!paginaLista) return
        val todo = jsPendiente.toList(); jsPendiente.clear()
        todo.forEach { web.evaluateJavascript(it, null) }
    }

    fun js(codigo: String) = runOnUiThread { if (::web.isInitialized) web.evaluateJavascript(codigo, null) }

    /** true = se abre fuera; false = se carga en la app. */
    private fun abrirEnlace(uri: Uri, siempreFuera: Boolean): Boolean {
        if (!siempreFuera && uri.scheme == "https" && uri.host == HOST && uri.path?.startsWith("/descargas/") != true) return false
        abrirFuera(uri)
        return true
    }

    /** Enlaces de fuera: pestaña del navegador dentro de la app (Custom Tab) o la app que corresponda (correo, etc.). */
    fun abrirFuera(uri: Uri) {
        try {
            if (uri.scheme == "http" || uri.scheme == "https") {
                val colores = CustomTabColorSchemeParams.Builder().setToolbarColor(ContextCompat.getColor(this, R.color.brand)).build()
                CustomTabsIntent.Builder().setDefaultColorSchemeParams(colores).setShowTitle(true).build().launchUrl(this, uri)
            } else startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (e: Exception) {
            try { startActivity(Intent(Intent.ACTION_VIEW, uri)) } catch (_: Exception) {}
        }
    }


    // ---------- Actualizar la app ----------
    /**
     * La APK nueva se descarga dentro de la propia app (no con el navegador: en algunos móviles con Android 7–9
     * la descarga del navegador se quedaba «llena» y no terminaba nunca) y al acabar se abre el instalador de Android.
     */
    @Volatile private var descargandoApk = false
    private fun descargarApk(url: String) {
        if (descargandoApk) return
        descargandoApk = true
        val barra = android.widget.ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply { max = 100; isIndeterminate = true }
        val texto = android.widget.TextView(this).apply { text = "Empezando…"; setPadding(0, 16, 0, 0) }
        val caja = android.widget.LinearLayout(this).apply {
            orientation = android.widget.LinearLayout.VERTICAL
            val p = (24 * resources.displayMetrics.density).toInt(); setPadding(p, p / 2, p, 0)
            addView(barra); addView(texto)
        }
        var cancelado = false
        val dialogo = androidx.appcompat.app.AlertDialog.Builder(this)
            .setTitle("Descargando la versión nueva")
            .setView(caja).setCancelable(false)
            .setNegativeButton("Cancelar") { _, _ -> cancelado = true }
            .show()
        Thread {
            val destino = File(File(cacheDir, "compartir").apply { mkdirs() }, "Marcapaginapp.apk")
            var error: String? = null
            try {
                val con = (java.net.URL(url).openConnection() as java.net.HttpURLConnection).apply {
                    connectTimeout = 15000; readTimeout = 30000
                    setRequestProperty("Accept-Encoding", "identity"); setRequestProperty("Cache-Control", "no-cache")
                }
                if (con.responseCode != 200) throw Exception("HTTP ${con.responseCode}")
                val total = con.contentLength
                var leido = 0L; var ultimo = -1
                con.inputStream.use { ent ->
                    destino.outputStream().use { sal ->
                        val buf = ByteArray(32 * 1024)
                        while (true) {
                            if (cancelado) throw InterruptedException()
                            val n = ent.read(buf); if (n < 0) break
                            sal.write(buf, 0, n); leido += n
                            val pct = if (total > 0) (leido * 100 / total).toInt() else -1
                            if (pct != ultimo) {
                                ultimo = pct
                                val mb = String.format(java.util.Locale("es"), "%.1f", leido / 1048576.0)
                                val tot = if (total > 0) String.format(java.util.Locale("es"), " de %.1f", total / 1048576.0) else ""
                                runOnUiThread { if (pct >= 0) { barra.isIndeterminate = false; barra.progress = pct }; texto.text = "$mb$tot MB" }
                            }
                        }
                    }
                }
                if (total > 0 && leido != total.toLong()) throw Exception("descarga incompleta")
            } catch (e: InterruptedException) { error = "cancelado"
            } catch (e: Exception) { error = e.message ?: "error" }
            runOnUiThread {
                descargandoApk = false
                try { dialogo.dismiss() } catch (_: Exception) {}
                when (error) {
                    null -> instalarApk(destino)
                    "cancelado" -> {}
                    else -> androidx.appcompat.app.AlertDialog.Builder(this)
                        .setTitle("No se ha podido descargar")
                        .setMessage("Revisa tu conexión a internet y vuelve a intentarlo.")
                        .setPositiveButton("Reintentar") { _, _ -> descargarApk(url) }
                        .setNegativeButton("Ahora no", null).show()
                }
            }
        }.start()
    }

    private fun instalarApk(apk: File) {
        val uri = FileProvider.getUriForFile(this, "$packageName.archivos", apk)
        val i = Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        try { startActivity(i) } catch (e: Exception) { abrirFuera(Uri.parse("${INICIO}descargas/marcapaginapp.apk")) }
    }

    // ---------- Notificaciones ----------
    private fun permisoAvisos(): Boolean =
        Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    fun estadoAvisos(): String {
        val activas = NotificationManagerCompat.from(this).areNotificationsEnabled()
        return when {
            permisoAvisos() && activas -> "granted"
            Build.VERSION.SDK_INT >= 33 && !permisoAvisos() &&
                (!prefs.getBoolean("avisos_preguntado", false) || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)) -> "default"
            else -> "denied"
        }
    }

    /** Le dice a la web cómo están los avisos y, si están permitidos, su código de dispositivo de Firebase. */
    fun informarAvisos() {
        val estado = estadoAvisos()
        if (estado != "granted") { js("window.onNativePush&&window.onNativePush(${JSONObject.quote(estado)},'')"); return }
        try {
            FirebaseMessaging.getInstance().token.addOnCompleteListener { t ->
                val token = if (t.isSuccessful) t.result ?: "" else ""
                js("window.onNativePush&&window.onNativePush('granted',${JSONObject.quote(token)})")
            }
        } catch (e: Exception) {
            // Firebase aún sin configurar
            js("window.onNativePush&&window.onNativePush('granted','')")
        }
    }

    fun nuevoToken(token: String) = js("window.onNativePushToken&&window.onNativePushToken(${JSONObject.quote(token)})")

    private fun abrirAjustesAvisos() {
        val i = if (Build.VERSION.SDK_INT >= 26)
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName)
        else Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))
        try { startActivity(i) } catch (e: Exception) {
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
        }
    }

    // ---------- Archivos ----------
    private fun archivoTemporal(base64: String, nombre: String): File {
        val dir = File(cacheDir, "compartir").apply { mkdirs() }
        val f = File(dir, nombre.replace(Regex("[^A-Za-z0-9._-]"), "_"))
        f.writeBytes(Base64.decode(base64, Base64.DEFAULT))
        return f
    }

    private fun compartir(texto: String, base64: String, nombre: String, tipo: String) {
        val i = Intent(Intent.ACTION_SEND)
        if (base64.isNotEmpty()) {
            val uri = FileProvider.getUriForFile(this, "$packageName.archivos", archivoTemporal(base64, nombre))
            i.type = tipo
            i.putExtra(Intent.EXTRA_STREAM, uri)
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } else i.type = "text/plain"
        if (texto.isNotEmpty()) i.putExtra(Intent.EXTRA_TEXT, texto)
        startActivity(Intent.createChooser(i, "Compartir"))
    }

    /** Guarda un archivo en Descargas (CSV, copia de seguridad, imagen). En Android antiguos, se comparte. */
    private fun guardar(base64: String, nombre: String, tipo: String): Boolean {
        if (Build.VERSION.SDK_INT < 29) { compartir("", base64, nombre, tipo); return true }
        return try {
            val valores = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, nombre)
                put(MediaStore.MediaColumns.MIME_TYPE, tipo)
                put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
            }
            val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, valores) ?: return false
            contentResolver.openOutputStream(uri)?.use { it.write(Base64.decode(base64, Base64.DEFAULT)) }
            true
        } catch (e: Exception) { false }
    }

    /** Lo que la web puede pedirle a Android. */
    inner class Puente {
        @JavascriptInterface fun version(): Int = BuildConfig.VERSION_CODE
        @JavascriptInterface fun pushState(): String = estadoAvisos()
        @JavascriptInterface fun requestPush() = runOnUiThread {
            if (Build.VERSION.SDK_INT >= 33 && !permisoAvisos() && estadoAvisos() == "default") pedirAvisos.launch(Manifest.permission.POST_NOTIFICATIONS)
            else informarAvisos()
        }
        @JavascriptInterface fun openNotificationSettings() = runOnUiThread { abrirAjustesAvisos() }
        @JavascriptInterface fun share(texto: String, base64: String, nombre: String, tipo: String) = runOnUiThread {
            try { compartir(texto, base64, nombre, tipo) } catch (e: Exception) {}
        }
        @JavascriptInterface fun saveFile(base64: String, nombre: String, tipo: String): Boolean = guardar(base64, nombre, tipo)
        @JavascriptInterface fun openExternal(url: String) = runOnUiThread { abrirFuera(Uri.parse(url)) }
    }
}
