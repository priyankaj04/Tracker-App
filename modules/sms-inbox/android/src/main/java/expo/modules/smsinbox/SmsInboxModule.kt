package expo.modules.smsinbox

import android.Manifest
import android.content.pm.PackageManager
import android.provider.Telephony
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Reads the phone's SMS inbox (read only) so bank payment messages can become expenses.
// The permission is asked for from JavaScript (PermissionsAndroid) before this is called.
class SmsInboxModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SmsInbox")

    // Messages received after `sinceMs` (milliseconds since 1970), newest first, at most `limit`.
    AsyncFunction("read") { sinceMs: Double, limit: Int ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      if (context.checkSelfPermission(Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED) {
        throw Exceptions.MissingPermissions(Manifest.permission.READ_SMS)
      }
      val out = mutableListOf<Map<String, Any?>>()
      val columns = arrayOf(Telephony.Sms._ID, Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE)
      context.contentResolver.query(
        Telephony.Sms.Inbox.CONTENT_URI,
        columns,
        "${Telephony.Sms.DATE} > ?",
        arrayOf(sinceMs.toLong().toString()),
        "${Telephony.Sms.DATE} DESC"
      )?.use { cursor ->
        val id = cursor.getColumnIndexOrThrow(Telephony.Sms._ID)
        val address = cursor.getColumnIndexOrThrow(Telephony.Sms.ADDRESS)
        val body = cursor.getColumnIndexOrThrow(Telephony.Sms.BODY)
        val date = cursor.getColumnIndexOrThrow(Telephony.Sms.DATE)
        while (cursor.moveToNext() && out.size < limit) {
          out.add(mapOf(
            "id" to cursor.getLong(id).toString(),
            "address" to (cursor.getString(address) ?: ""),
            "body" to (cursor.getString(body) ?: ""),
            "date" to cursor.getLong(date).toDouble()
          ))
        }
      }
      out
    }
  }
}
