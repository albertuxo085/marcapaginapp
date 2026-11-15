package dev.pages.marcapaginapp.twa

import android.Manifest
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Recibe los avisos que manda la función «notify» de Supabase a través de Firebase
 * (mensajes de amigos y anuncios) y los muestra como notificaciones de la propia app.
 */
class PushService : FirebaseMessagingService() {

    override fun onNewToken(token: String) {
        MainActivity.actual?.nuevoToken(token)
    }

    @android.annotation.SuppressLint("MissingPermission") // se comprueba justo antes de mostrarla
    override fun onMessageReceived(m: RemoteMessage) {
        val d = m.data
        val titulo = d["title"] ?: m.notification?.title ?: "Marcapaginapp"
        val texto = d["body"] ?: m.notification?.body ?: "Tienes mensajes nuevos de tus amigos"
        val tag = d["tag"] ?: "mensajes"
        val url = d["url"] ?: "./#mensajes"
        val canal = if (tag == "anuncio") "anuncios" else "mensajes"

        MainActivity.crearCanales(this)
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return

        val abrir = Intent(this, MainActivity::class.java)
            .putExtra("url", url)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val pi = PendingIntent.getActivity(this, tag.hashCode(), abrir, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

        val n = NotificationCompat.Builder(this, canal)
            .setSmallIcon(R.drawable.ic_stat)
            .setColor(ContextCompat.getColor(this, R.color.brand))
            .setContentTitle(titulo)
            .setContentText(texto)
            .setStyle(NotificationCompat.BigTextStyle().bigText(texto))
            .setAutoCancel(true)
            .setContentIntent(pi)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build()
        NotificationManagerCompat.from(this).notify(tag, 1, n)
    }
}
