package com.example.lynxcapacitormodule.angularlynx

import android.Manifest
import android.app.Activity
import android.content.ContentProviderOperation
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.CalendarContract
import android.provider.ContactsContract
import com.lynx.jsbridge.LynxMethod
import com.lynx.jsbridge.LynxModule
import com.lynx.react.bridge.Callback
import com.lynx.react.bridge.ReadableMap
import java.util.TimeZone

/**
 * Android 通讯录读写模块 (`NativeModules.AngularLynxContacts`)。
 */
class AngularLynxContactsModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun permission(callback: Callback) {
        val appContext = mContext.applicationContext
        val read = AngularLynxBridge.hasPermission(appContext, Manifest.permission.READ_CONTACTS)
        val write = AngularLynxBridge.hasPermission(appContext, Manifest.permission.WRITE_CONTACTS)
        val state = if (read) "granted" else "prompt"
        AngularLynxBridge.respond(
            callback,
            mapOf(
                "state" to state,
                "status" to state,
                "granted" to read,
                "read" to read,
                "write" to write,
            ),
        )
    }

    @LynxMethod
    fun requestPermission(callback: Callback) {
        AngularLynxActivityBridge.requestPermissions(
            mContext,
            arrayOf(Manifest.permission.READ_CONTACTS, Manifest.permission.WRITE_CONTACTS),
        ) {
            permission(callback)
        }
    }

    @LynxMethod
    fun getAll(options: ReadableMap?, callback: Callback) {
        val appContext = mContext.applicationContext
        if (!AngularLynxBridge.hasPermission(appContext, Manifest.permission.READ_CONTACTS)) {
            AngularLynxBridge.respondError(callback, "denied", "READ_CONTACTS permission is required")
            return
        }
        val limit = options.optInt("limit", 200).coerceIn(1, 2_000)
        AngularLynxBridge.ioExecutor.execute {
            runCatching {
                val resolver = appContext.contentResolver
                val contacts = ArrayList<Map<String, Any?>>()
                resolver.query(
                    ContactsContract.Contacts.CONTENT_URI,
                    arrayOf(ContactsContract.Contacts._ID, ContactsContract.Contacts.DISPLAY_NAME_PRIMARY),
                    null,
                    null,
                    "${ContactsContract.Contacts.DISPLAY_NAME_PRIMARY} ASC",
                )?.use { cursor ->
                    val idIdx = cursor.getColumnIndex(ContactsContract.Contacts._ID)
                    val nameIdx = cursor.getColumnIndex(ContactsContract.Contacts.DISPLAY_NAME_PRIMARY)
                    while (cursor.moveToNext() && contacts.size < limit) {
                        val id = cursor.getString(idIdx) ?: continue
                        val displayName = if (nameIdx >= 0) cursor.getString(nameIdx).orEmpty() else ""
                        val phones = queryContactField(
                            resolver,
                            ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                            ContactsContract.CommonDataKinds.Phone.CONTACT_ID,
                            ContactsContract.CommonDataKinds.Phone.NUMBER,
                            id,
                        )
                        val emails = queryContactField(
                            resolver,
                            ContactsContract.CommonDataKinds.Email.CONTENT_URI,
                            ContactsContract.CommonDataKinds.Email.CONTACT_ID,
                            ContactsContract.CommonDataKinds.Email.ADDRESS,
                            id,
                        )
                        contacts.add(
                            mapOf(
                                "id" to id,
                                "displayName" to displayName,
                                "phones" to phones,
                                "emails" to emails,
                            ),
                        )
                    }
                }
                AngularLynxBridge.respond(callback, mapOf("contacts" to contacts))
            }.onFailure { throwable ->
                AngularLynxBridge.respondError(callback, "contacts_error", throwable.message)
            }
        }
    }

    @LynxMethod
    fun save(contact: ReadableMap?, callback: Callback) {
        val appContext = mContext.applicationContext
        if (!AngularLynxBridge.hasPermission(appContext, Manifest.permission.WRITE_CONTACTS)) {
            AngularLynxBridge.respondError(callback, "denied", "WRITE_CONTACTS permission is required")
            return
        }
        val given = contact.optString("givenName").trim()
        val family = contact.optString("familyName").trim()
        val fullName = listOf(given, family).filter { it.isNotEmpty() }.joinToString(" ")
        val displayName = contact.optString("displayName", contact.optString("name", fullName)).trim()
        val phone = contact.optString("phone").trim()
        val email = contact.optString("email").trim()
        if (displayName.isEmpty()) {
            AngularLynxBridge.respondError(callback, "invalid_argument", "displayName is required")
            return
        }
        AngularLynxBridge.ioExecutor.execute {
            runCatching {
                val ops = ArrayList<ContentProviderOperation>()
                ops.add(
                    ContentProviderOperation.newInsert(ContactsContract.RawContacts.CONTENT_URI)
                        .withValue(ContactsContract.RawContacts.ACCOUNT_TYPE, null)
                        .withValue(ContactsContract.RawContacts.ACCOUNT_NAME, null)
                        .build(),
                )
                ops.add(
                    ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                        .withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, 0)
                        .withValue(
                            ContactsContract.Data.MIMETYPE,
                            ContactsContract.CommonDataKinds.StructuredName.CONTENT_ITEM_TYPE,
                        )
                        .withValue(ContactsContract.CommonDataKinds.StructuredName.DISPLAY_NAME, displayName)
                        .build(),
                )
                if (phone.isNotEmpty()) {
                    ops.add(
                        ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                            .withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, 0)
                            .withValue(
                                ContactsContract.Data.MIMETYPE,
                                ContactsContract.CommonDataKinds.Phone.CONTENT_ITEM_TYPE,
                            )
                            .withValue(ContactsContract.CommonDataKinds.Phone.NUMBER, phone)
                            .withValue(
                                ContactsContract.CommonDataKinds.Phone.TYPE,
                                ContactsContract.CommonDataKinds.Phone.TYPE_MOBILE,
                            )
                            .build(),
                    )
                }
                if (email.isNotEmpty()) {
                    ops.add(
                        ContentProviderOperation.newInsert(ContactsContract.Data.CONTENT_URI)
                            .withValueBackReference(ContactsContract.Data.RAW_CONTACT_ID, 0)
                            .withValue(
                                ContactsContract.Data.MIMETYPE,
                                ContactsContract.CommonDataKinds.Email.CONTENT_ITEM_TYPE,
                            )
                            .withValue(ContactsContract.CommonDataKinds.Email.ADDRESS, email)
                            .build(),
                    )
                }
                val results = appContext.contentResolver.applyBatch(ContactsContract.AUTHORITY, ops)
                val uri = results.firstOrNull()?.uri?.toString().orEmpty()
                AngularLynxBridge.respond(callback, mapOf("saved" to true, "uri" to uri))
            }.onFailure { throwable ->
                AngularLynxBridge.respondError(callback, "contacts_error", throwable.message)
            }
        }
    }

    private fun queryContactField(
        resolver: android.content.ContentResolver,
        uri: Uri,
        idColumn: String,
        valueColumn: String,
        contactId: String,
    ): List<String> = buildList {
        resolver.query(uri, arrayOf(valueColumn), "$idColumn = ?", arrayOf(contactId), null)?.use { cursor ->
            val idx = cursor.getColumnIndex(valueColumn)
            while (cursor.moveToNext()) {
                if (idx >= 0) cursor.getString(idx)?.takeIf { it.isNotBlank() }?.let { add(it) }
            }
        }
    }

    companion object {
        const val NAME = "AngularLynxContacts"
    }
}

/**
 * Android 零权限系统联系人选择器模块 (`NativeModules.AngularLynxContactPicker`)。
 * 使用系统 ACTION_PICK，仅读取用户主动点选的那一条联系人 URI。
 */
class AngularLynxContactPickerModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun pick(options: ReadableMap?, callback: Callback) {
        val intent = Intent(Intent.ACTION_PICK, ContactsContract.Contacts.CONTENT_URI)
        AngularLynxActivityBridge.startActivityForResult(
            context = mContext,
            targetIntent = intent,
            onFailure = { throwable ->
                AngularLynxBridge.respondError(callback, "unavailable", throwable.message ?: "Unable to open contact picker")
            },
        ) { resultCode, data ->
            val contactUri = data?.data
            if (resultCode != Activity.RESULT_OK || contactUri == null) {
                AngularLynxBridge.respond(callback, mapOf("canceled" to true))
                return@startActivityForResult
            }
            AngularLynxBridge.ioExecutor.execute {
                runCatching {
                    val resolver = mContext.applicationContext.contentResolver
                    var id = ""
                    var displayName = ""
                    resolver.query(
                        contactUri,
                        arrayOf(ContactsContract.Contacts._ID, ContactsContract.Contacts.DISPLAY_NAME_PRIMARY),
                        null,
                        null,
                        null,
                    )?.use { cursor ->
                        if (cursor.moveToFirst()) {
                            val idIdx = cursor.getColumnIndex(ContactsContract.Contacts._ID)
                            val nameIdx = cursor.getColumnIndex(ContactsContract.Contacts.DISPLAY_NAME_PRIMARY)
                            if (idIdx >= 0) id = cursor.getString(idIdx).orEmpty()
                            if (nameIdx >= 0) displayName = cursor.getString(nameIdx).orEmpty()
                        }
                    }
                    AngularLynxBridge.respond(
                        callback,
                        mapOf(
                            "canceled" to false,
                            "contact" to mapOf(
                                "id" to id,
                                "uri" to contactUri.toString(),
                                "displayName" to displayName,
                            ),
                        ),
                    )
                }.onFailure { throwable ->
                    AngularLynxBridge.respondError(callback, "contact_picker_error", throwable.message)
                }
            }
        }
    }

    companion object {
        const val NAME = "AngularLynxContactPicker"
    }
}

/**
 * Android 系统日历模块 (`NativeModules.AngularLynxCalendar`)。
 * 同时支持零权限 ACTION_INSERT 调起系统新建日程页，以及带权限的查询/写入/删除日程。
 */
class AngularLynxCalendarModule : LynxModule {
    constructor(context: Context) : super(context)
    constructor(context: Context, param: Any?) : super(context, param)

    @LynxMethod
    fun permission(callback: Callback) {
        val appContext = mContext.applicationContext
        val read = AngularLynxBridge.hasPermission(appContext, Manifest.permission.READ_CALENDAR)
        val write = AngularLynxBridge.hasPermission(appContext, Manifest.permission.WRITE_CALENDAR)
        val state = if (read && write) "granted" else "prompt"
        AngularLynxBridge.respond(
            callback,
            mapOf(
                "state" to state,
                "status" to state,
                "granted" to (read && write),
                "read" to read,
                "write" to write,
            ),
        )
    }

    @LynxMethod
    fun requestPermission(options: ReadableMap?, callback: Callback) {
        AngularLynxActivityBridge.requestPermissions(
            mContext,
            arrayOf(Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR),
        ) {
            permission(callback)
        }
    }

    /** 零权限通过系统日历编辑器预填并新建日程（ACTION_INSERT）。 */
    @LynxMethod
    fun addEvent(event: ReadableMap?, callback: Callback) {
        val intent = Intent(Intent.ACTION_INSERT).apply {
            data = CalendarContract.Events.CONTENT_URI
            val title = event.optString("title")
            if (title.isNotEmpty()) putExtra(CalendarContract.Events.TITLE, title)
            val description = event.optString("description", event.optString("notes"))
            if (description.isNotEmpty()) putExtra(CalendarContract.Events.DESCRIPTION, description)
            val location = event.optString("location")
            if (location.isNotEmpty()) putExtra(CalendarContract.Events.EVENT_LOCATION, location)
            val startMs = event.optLong("startDate", event.optLong("start", 0L))
            if (startMs > 0L) putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, startMs)
            val endMs = event.optLong("endDate", event.optLong("end", 0L))
            if (endMs > 0L) putExtra(CalendarContract.EXTRA_EVENT_END_TIME, endMs)
            putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, event.optBoolean("allDay", false))
        }
        AngularLynxBridge.onMain {
            runCatching {
                val host = AngularLynxBridge.activeActivity(mContext) ?: mContext.applicationContext
                if (host !is Activity) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                host.startActivity(intent)
                AngularLynxBridge.respond(callback, mapOf("opened" to true))
            }.onFailure { throwable ->
                AngularLynxBridge.respondError(callback, "unavailable", throwable.message ?: "No calendar app available")
            }
        }
    }

    @LynxMethod
    fun events(range: ReadableMap?, callback: Callback) {
        val appContext = mContext.applicationContext
        if (!AngularLynxBridge.hasPermission(appContext, Manifest.permission.READ_CALENDAR)) {
            AngularLynxBridge.respondError(callback, "denied", "READ_CALENDAR permission is required")
            return
        }
        val now = System.currentTimeMillis()
        val startMs = range.optLong("startDate", range.optLong("start", now - 86_400_000L * 7))
        val endMs = range.optLong("endDate", range.optLong("end", now + 86_400_000L * 30))

        AngularLynxBridge.ioExecutor.execute {
            runCatching {
                val builder = CalendarContract.Instances.CONTENT_URI.buildUpon()
                ContentUris.appendId(builder, startMs)
                ContentUris.appendId(builder, endMs)
                val out = ArrayList<Map<String, Any?>>()
                appContext.contentResolver.query(
                    builder.build(),
                    arrayOf(
                        CalendarContract.Instances.EVENT_ID,
                        CalendarContract.Instances.TITLE,
                        CalendarContract.Instances.BEGIN,
                        CalendarContract.Instances.END,
                        CalendarContract.Instances.EVENT_LOCATION,
                        CalendarContract.Instances.ALL_DAY,
                    ),
                    null,
                    null,
                    "${CalendarContract.Instances.BEGIN} ASC",
                )?.use { cursor ->
                    while (cursor.moveToNext() && out.size < 500) {
                        out.add(
                            mapOf(
                                "id" to cursor.getLong(0).toString(),
                                "title" to (cursor.getString(1) ?: ""),
                                "startDate" to cursor.getLong(2).toDouble(),
                                "endDate" to cursor.getLong(3).toDouble(),
                                "location" to (cursor.getString(4) ?: ""),
                                "allDay" to (cursor.getInt(5) != 0),
                            ),
                        )
                    }
                }
                AngularLynxBridge.respond(callback, mapOf("events" to out))
            }.onFailure { throwable ->
                AngularLynxBridge.respondError(callback, "calendar_error", throwable.message)
            }
        }
    }

    @LynxMethod
    fun saveEvent(event: ReadableMap?, callback: Callback) {
        val appContext = mContext.applicationContext
        if (!AngularLynxBridge.hasPermission(appContext, Manifest.permission.WRITE_CALENDAR)) {
            AngularLynxBridge.respondError(callback, "denied", "WRITE_CALENDAR permission is required")
            return
        }
        val title = event.optString("title").trim()
        if (title.isEmpty()) {
            AngularLynxBridge.respondError(callback, "invalid_argument", "title is required")
            return
        }
        val startMs = event.optLong("startDate", event.optLong("start", System.currentTimeMillis()))
        val endMs = event.optLong("endDate", event.optLong("end", startMs + 3_600_000L))
        val description = event.optString("description", event.optString("notes"))
        val location = event.optString("location")
        val allDay = event.optBoolean("allDay", false)
        val requestedCalendarId = event.optLong("calendarId", -1L)

        AngularLynxBridge.ioExecutor.execute {
            runCatching {
                val calId = if (requestedCalendarId > 0L) requestedCalendarId else findWritableCalendarId(appContext)
                    ?: error("No writable calendar found on device")
                val values = ContentValues().apply {
                    put(CalendarContract.Events.CALENDAR_ID, calId)
                    put(CalendarContract.Events.TITLE, title)
                    put(CalendarContract.Events.DESCRIPTION, description)
                    put(CalendarContract.Events.EVENT_LOCATION, location)
                    put(CalendarContract.Events.DTSTART, startMs)
                    put(CalendarContract.Events.DTEND, endMs)
                    put(CalendarContract.Events.ALL_DAY, if (allDay) 1 else 0)
                    put(CalendarContract.Events.EVENT_TIMEZONE, TimeZone.getDefault().id)
                }
                val uri = appContext.contentResolver.insert(CalendarContract.Events.CONTENT_URI, values)
                    ?: error("Failed to insert calendar event")
                val id = uri.lastPathSegment.orEmpty()
                AngularLynxBridge.respond(callback, mapOf("id" to id, "saved" to true))
            }.onFailure { throwable ->
                AngularLynxBridge.respondError(callback, "calendar_error", throwable.message)
            }
        }
    }

    @LynxMethod
    fun deleteEvent(eventId: String, callback: Callback) {
        val appContext = mContext.applicationContext
        if (!AngularLynxBridge.hasPermission(appContext, Manifest.permission.WRITE_CALENDAR)) {
            AngularLynxBridge.respondError(callback, "denied", "WRITE_CALENDAR permission is required")
            return
        }
        val numericId = eventId.toLongOrNull()
        if (numericId == null) {
            AngularLynxBridge.respondError(callback, "invalid_argument", "Valid numeric eventId is required")
            return
        }
        AngularLynxBridge.ioExecutor.execute {
            runCatching {
                val uri = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, numericId)
                val rows = appContext.contentResolver.delete(uri, null, null)
                AngularLynxBridge.respond(callback, mapOf("id" to eventId, "deleted" to (rows > 0)))
            }.onFailure { throwable ->
                AngularLynxBridge.respondError(callback, "calendar_error", throwable.message)
            }
        }
    }

    private fun findWritableCalendarId(context: Context): Long? {
        context.contentResolver.query(
            CalendarContract.Calendars.CONTENT_URI,
            arrayOf(CalendarContract.Calendars._ID, CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL),
            "${CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL} >= ?",
            arrayOf(CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR.toString()),
            null,
        )?.use { cursor ->
            if (cursor.moveToFirst()) return cursor.getLong(0)
        }
        return null
    }

    companion object {
        const val NAME = "AngularLynxCalendar"
    }
}
