package com.app.printpilotsmart

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.pdf.PdfRenderer
import android.media.ExifInterface
import android.net.Uri
import android.util.Log
import android.os.ParcelFileDescriptor
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader
import com.tom_roush.pdfbox.io.MemoryUsageSetting
import com.tom_roush.pdfbox.pdmodel.PDDocument
import java.io.File
import java.io.FileInputStream
import java.io.IOException
import java.io.InputStream
import java.util.UUID
import java.util.concurrent.Executors
import kotlin.math.max
import kotlin.math.min

/**
 * Local image/PDF helpers (no network, no extra libraries): re-encode an image as JPEG/PNG and
 * render a single PDF page to a JPEG. Results are written to the app cache and returned as file:// URIs.
 */
class PrintPilotMediaToolsModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private val worker = Executors.newSingleThreadExecutor()

  override fun getName(): String = "PrintPilotMediaTools"

  private fun openInput(uri: String): InputStream {
    val parsed = Uri.parse(uri)
    return when (parsed.scheme) {
      "content" -> context.contentResolver.openInputStream(parsed) ?: throw IOException("Cannot open the file")
      "file" -> FileInputStream(File(parsed.path ?: throw IOException("Bad file path")))
      null -> FileInputStream(File(uri))
      else -> throw IOException("Unsupported file location")
    }
  }

  /** PdfRenderer needs a seekable file, so content:// documents are copied to the cache first. */
  private fun localFile(uri: String): File {
    val parsed = Uri.parse(uri)
    if (parsed.scheme == "file") return File(parsed.path ?: throw IOException("Bad file path"))
    if (parsed.scheme == null) return File(uri)
    val copy = File(context.cacheDir, "pdf-src-${uri.hashCode()}.pdf")
    if (!copy.exists() || copy.length() == 0L) {
      openInput(uri).use { input -> copy.outputStream().use { output -> input.copyTo(output) } }
    }
    return copy
  }

  private fun flattenOnWhite(source: Bitmap): Bitmap {
    val flat = Bitmap.createBitmap(source.width, source.height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(flat)
    canvas.drawColor(Color.WHITE)
    canvas.drawBitmap(source, 0f, 0f, null)
    return flat
  }

  private fun orientationMatrix(uri: String): Matrix? {
    return try {
      val orientation = openInput(uri).use {
        ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
      }
      val matrix = Matrix()
      when (orientation) {
        ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
        ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
        ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
        ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.postScale(-1f, 1f)
        ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.postScale(1f, -1f)
        else -> null
      }?.let { matrix }
    } catch (_: Throwable) {
      null
    }
  }

  /** format: "jpeg" or "png"; quality 1..100 (JPEG only); maxSide 0 keeps the original size. */
  private val TAG = "PrintPilotMedia"
  private val MAX_FULL_DECODE_MEGAPIXELS = 150L

  /** "ClassName: message" so a failure says what kind of error it was, not just a blank text. */
  private fun describe(error: Throwable, fallback: String): String {
    val detail = error.message?.takeIf { it.isNotBlank() } ?: fallback
    return "${error.javaClass.simpleName}: $detail"
  }

  @ReactMethod
  fun convertImage(uri: String, format: String, quality: Int, maxSide: Int, promise: Promise) {
    worker.execute {
      try {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        openInput(uri).use { BitmapFactory.decodeStream(it, null, bounds) }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IOException("This file is not a readable image")
        // Refuse a full-size decode that cannot fit in memory instead of crashing the app.
        val megapixels = bounds.outWidth.toLong() * bounds.outHeight / 1_000_000
        if (maxSide <= 0 && megapixels > MAX_FULL_DECODE_MEGAPIXELS) {
          throw IOException("Image is too large to convert at full size ($megapixels megapixels)")
        }
        var sample = 1
        if (maxSide > 0) {
          while (max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= maxSide) sample *= 2
        }
        val options = BitmapFactory.Options().apply { inSampleSize = sample }
        var bitmap = openInput(uri).use { BitmapFactory.decodeStream(it, null, options) }
          ?: throw IOException("This file is not a readable image")
        orientationMatrix(uri)?.let { matrix ->
          val oriented = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, matrix, true)
          if (oriented !== bitmap) bitmap.recycle()
          bitmap = oriented
        }
        if (maxSide > 0 && max(bitmap.width, bitmap.height) > maxSide) {
          val ratio = maxSide.toFloat() / max(bitmap.width, bitmap.height)
          val scaled = Bitmap.createScaledBitmap(
            bitmap,
            max(1, (bitmap.width * ratio).toInt()),
            max(1, (bitmap.height * ratio).toInt()),
            true,
          )
          if (scaled !== bitmap) bitmap.recycle()
          bitmap = scaled
        }
        val jpeg = format.equals("jpeg", true) || format.equals("jpg", true)
        val target = if (jpeg) flattenOnWhite(bitmap) else bitmap
        val out = File(context.cacheDir, "converted-${UUID.randomUUID()}.${if (jpeg) "jpg" else "png"}")
        try {
          val written = out.outputStream().use {
            target.compress(
              if (jpeg) Bitmap.CompressFormat.JPEG else Bitmap.CompressFormat.PNG,
              quality.coerceIn(1, 100),
              it,
            )
          }
          if (!written) throw IOException("The image could not be encoded")
        } catch (error: Throwable) {
          // A half-written file this call created is removed; nothing else is touched.
          out.delete()
          throw error
        } finally {
          if (target !== bitmap) target.recycle()
          bitmap.recycle()
        }
        val result = Arguments.createMap()
        result.putString("uri", "file://${out.absolutePath}")
        result.putInt("width", target.width)
        result.putInt("height", target.height)
        result.putDouble("bytes", out.length().toDouble())
        promise.resolve(result)
      } catch (error: Throwable) {
        Log.e(TAG, "IMAGE_CONVERT_FAILED", error)
        promise.reject("IMAGE_CONVERT_FAILED", describe(error, "Image conversion failed"), error)
      }
    }
  }

  @ReactMethod
  fun pdfPageCount(uri: String, promise: Promise) {
    worker.execute {
      try {
        val descriptor = ParcelFileDescriptor.open(localFile(uri), ParcelFileDescriptor.MODE_READ_ONLY)
        try {
          val renderer = PdfRenderer(descriptor)
          try {
            promise.resolve(renderer.pageCount)
          } finally {
            renderer.close()
          }
        } finally {
          descriptor.close()
        }
      } catch (error: Throwable) {
        Log.e(TAG, "PDF_OPEN_FAILED", error)
        promise.reject("PDF_OPEN_FAILED", describe(error, "Cannot open this PDF (it may be password protected)"), error)
      }
    }
  }

  /**
   * Copies the given 1-based page ranges ([[from, to], ...]) of a PDF into a new PDF in the app cache.
   * The source is read through temporary files, not memory, so very large documents (hundreds of MB,
   * thousands of pages) can be cut. Resolves with the new file:// URI.
   */
  @ReactMethod
  fun extractPdfPages(uri: String, ranges: ReadableArray, promise: Promise) {
    worker.execute {
      var source: PDDocument? = null
      var output: PDDocument? = null
      try {
        PDFBoxResourceLoader.init(context)
        source = PDDocument.load(localFile(uri), MemoryUsageSetting.setupTempFileOnly())
        if (source.isEncrypted) throw IOException("ENCRYPTED")
        val total = source.numberOfPages
        output = PDDocument(MemoryUsageSetting.setupTempFileOnly())
        for (index in 0 until ranges.size()) {
          val range = ranges.getArray(index) ?: continue
          val from = range.getInt(0)
          val to = range.getInt(1)
          if (from < 1 || to < from || to > total) throw IOException("RANGE_OUT_OF_BOUNDS")
          for (page in from..to) output.importPage(source.getPage(page - 1))
        }
        val file = File(context.cacheDir, "PrintPilot-Native-${UUID.randomUUID()}.pdf")
        output.save(file)
        promise.resolve(Uri.fromFile(file).toString())
      } catch (error: Throwable) {
        Log.e(TAG, "PDF_EXTRACT_FAILED", error)
        promise.reject("PDF_EXTRACT_FAILED", describe(error, "Cannot cut this PDF"), error)
      } finally {
        try { output?.close() } catch (_: Throwable) {}
        try { source?.close() } catch (_: Throwable) {}
      }
    }
  }

  /** Renders one page to a white-background JPEG whose longest side is maxSide pixels. */
  @ReactMethod
  fun renderPdfPage(uri: String, pageIndex: Int, maxSide: Int, quality: Int, promise: Promise) {
    worker.execute {
      try {
        val descriptor = ParcelFileDescriptor.open(localFile(uri), ParcelFileDescriptor.MODE_READ_ONLY)
        try {
          val renderer = PdfRenderer(descriptor)
          try {
            val page = renderer.openPage(pageIndex)
            try {
              val pointsWidth = page.width
              val pointsHeight = page.height
              val scale = min(maxSide.toFloat() / max(pointsWidth, pointsHeight), 6f)
              val width = max(1, (pointsWidth * scale).toInt())
              val height = max(1, (pointsHeight * scale).toInt())
              val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
              bitmap.eraseColor(Color.WHITE)
              page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
              val out = File(context.cacheDir, "page-${UUID.randomUUID()}.jpg")
              out.outputStream().use { bitmap.compress(Bitmap.CompressFormat.JPEG, quality.coerceIn(1, 100), it) }
              bitmap.recycle()
              val result = Arguments.createMap()
              result.putString("uri", "file://${out.absolutePath}")
              result.putInt("width", width)
              result.putInt("height", height)
              result.putInt("pointsWidth", pointsWidth)
              result.putInt("pointsHeight", pointsHeight)
              result.putDouble("bytes", out.length().toDouble())
              promise.resolve(result)
            } finally {
              page.close()
            }
          } finally {
            renderer.close()
          }
        } finally {
          descriptor.close()
        }
      } catch (error: Throwable) {
        Log.e(TAG, "PDF_RENDER_FAILED", error)
        promise.reject("PDF_RENDER_FAILED", describe(error, "Cannot render this PDF page"), error)
      }
    }
  }
}
