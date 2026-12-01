package com.msai.app

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import java.util.Calendar

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action != Intent.ACTION_BOOT_COMPLETED &&
            action != Intent.ACTION_LOCKED_BOOT_COMPLETED &&
            action != "android.intent.action.QUICKBOOT_POWERON"
        ) {
            return
        }

        val prefs = context.getSharedPreferences(MSNativeBridge.ALARMS_PREFS_NAME, Context.MODE_PRIVATE)
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

        // 1. Restore Daily Brief alarm if configured
        val briefTime = prefs.getString("daily_brief_time", "").orEmpty().trim()
        if (briefTime.isNotEmpty()) {
            val parts = briefTime.split(":")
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
            val briefIntent = Intent(context, DailyBriefReceiver::class.java).apply {
                putExtra("time", briefTime)
            }
            val briefPi = PendingIntent.getBroadcast(
                context,
                MSNativeBridge.DAILY_BRIEF_REQ_CODE,
                briefIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            scheduleExactOrFallback(am, cal.timeInMillis, briefPi)
        }

        // 2. Restore any upcoming one-shot Reminders and prune expired ones
        val rawReminders = prefs.getString("reminders_json", "[]") ?: "[]"
        try {
            val arr = JSONArray(rawReminders)
            val kept = JSONArray()
            val now = System.currentTimeMillis()
            for (i in 0 until arr.length()) {
                val item = arr.optJSONObject(i) ?: continue
                val at = item.optLong("at", 0L)
                if (at <= now) continue
                val title = item.optString("title", "MS-@i Reminder")
                val body = item.optString("body", "")
                val reqCode = ((at xor (at ushr 32)).toInt() and 0x7FFFFFFF) % 100000
                val remIntent = Intent(context, ReminderReceiver::class.java).apply {
                    putExtra("title", title)
                    putExtra("body", body)
                }
                val remPi = PendingIntent.getBroadcast(
                    context,
                    reqCode,
                    remIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                scheduleExactOrFallback(am, at, remPi)
                kept.put(item)
            }
            prefs.edit().putString("reminders_json", kept.toString()).apply()
        } catch (_: Throwable) {
        }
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
}
