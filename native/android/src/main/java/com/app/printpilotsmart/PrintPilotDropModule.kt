package com.app.printpilotsmart

import android.app.Activity
import android.content.ClipDescription
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Log
import android.view.DragEvent
import android.webkit.MimeTypeMap
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.io.File
import java.util.concurrent.Executors

/**
 * Lets a file be dragged from another app (a file manager or the gallery in a floating or split window)
 * and dropped on this app. Dropped files are copied into the app cache and reported to JavaScript as
 * file:// addresses; nothing is uploaded and nothing outside the app cache is written.
 */
class PrintPilotDropModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private val worker = Executors.newSingleThreadExecutor()
  private val tag = "PrintPilotDrop"

  override fun getName(): String = "PrintPilotDrop"

  @ReactMethod fun addListener(eventName: String) {}
  @ReactMethod fun removeListeners(count: Double) {}

  @ReactMethod
  fun start(promise: Promise) {
    val activity = context.currentActivity
    if (activity == null) {
      promise.resolve(false)
      return
    }
    activity.runOnUiThread {
      activity.window.decorView.setOnDragListener { _, event -> onDrag(activity, event) }
      promise.resolve(true)
    }
  }

  @ReactMethod
  fun stop() {
    val activity = context.currentActivity ?: return
    activity.runOnUiThread { activity.window.decorView.setOnDragListener(null) }
  }

  private fun emit(state: String, files: com.facebook.react.bridge.WritableArray? = null) {
    val body = Arguments.createMap().apply {
      putString("state", state)
      if (files != null) putArray("files", files)
    }
    try {
      context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit("PrintPilotDrop", body)
    } catch (error: Throwable) {
      Log.e(tag, "emit failed", error)
    }
  }

  private fun accepts(description: ClipDescription?): Boolean {
    if (description == null) return false
    return description.hasMimeType("application/pdf") ||
      description.hasMimeType("image/*") ||
      description.hasMimeType("video/*") ||
      description.hasMimeType("text/uri-list") ||
      description.hasMimeType("*/*")
  }

  private fun onDrag(activity: Activity, event: DragEvent): Boolean {
    when (event.action) {
      DragEvent.ACTION_DRAG_STARTED -> return accepts(event.clipDescription)
      DragEvent.ACTION_DRAG_ENTERED -> { emit("enter"); return true }
      DragEvent.ACTION_DRAG_LOCATION -> return true
      DragEvent.ACTION_DRAG_EXITED, DragEvent.ACTION_DRAG_ENDED -> { emit("exit"); return true }
      DragEvent.ACTION_DROP -> {
        val clip = event.clipData ?: return false
        val permissions = try { activity.requestDragAndDropPermissions(event) } catch (_: Throwable) { null }
        val uris = (0 until clip.itemCount).mapNotNull { clip.getItemAt(it).uri }
        if (uris.isEmpty()) {
          permissions?.release()
          emit("exit")
          return false
        }
        worker.execute {
          try {
            val files = Arguments.createArray()
            uris.forEach { uri ->
              try {
                files.pushMap(copyToCache(uri))
              } catch (error: Throwable) {
                Log.e(tag, "copy failed", error)
              }
            }
            emit("drop", files)
          } finally {
            permissions?.release()
          }
        }
        return true
      }
    }
    return false
  }

  private fun displayName(uri: Uri): String? {
    if (uri.scheme != "content") return uri.lastPathSegment
    return try {
      context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
        if (cursor.moveToFirst()) cursor.getString(0) else null
      }
    } catch (_: Throwable) {
      null
    }
  }

  private fun copyToCache(uri: Uri): com.facebook.react.bridge.WritableMap {
    val mime = context.contentResolver.getType(uri)
    val extension = mime?.let { MimeTypeMap.getSingleton().getExtensionFromMimeType(it) }
    var name = (displayName(uri) ?: "dropped").replace(Regex("[\\\\/:*?\"<>|]"), "_")
    if (!name.contains('.') && extension != null) name = "$name.$extension"
    val dir = File(context.cacheDir, "dropped").apply { mkdirs() }
    val out = File(dir, "${System.currentTimeMillis()}-$name")
    context.contentResolver.openInputStream(uri)!!.use { input ->
      out.outputStream().use { output -> input.copyTo(output) }
    }
    return Arguments.createMap().apply {
      putString("uri", Uri.fromFile(out).toString())
      putString("name", name)
      putString("mimeType", mime)
      putDouble("size", out.length().toDouble())
    }
  }
}
