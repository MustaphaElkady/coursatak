package com.coursatak.app

import android.content.Context
import android.content.pm.PackageManager
import android.hardware.display.DisplayManager
import android.os.Build
import android.os.Debug
import android.provider.Settings
import android.view.Display
import android.view.WindowManager
import com.google.android.play.core.integrity.IntegrityManagerFactory
import com.google.android.play.core.integrity.IntegrityTokenRequest
import io.flutter.embedding.android.FlutterFragmentActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodChannel
import java.io.File

/**
 * Phase 4 hardened native Android bridge.
 * - Extends FlutterFragmentActivity (required by vdocipher_flutter >= 2.2.0).
 * - Applies WindowManager.LayoutParams.FLAG_SECURE during protected playback.
 * - Registers Android 14+ (API 34+) ScreenCaptureCallback for screenshot telemetry.
 * - Integrates Google Play Integrity API when cloud project number is configured.
 * - Reports lightweight defensive integrity signals without claiming infallible root detection.
 */
class MainActivity : FlutterFragmentActivity() {
    companion object {
        private const val DEVICE_CHANNEL = "com.coursatak.app/device_identity"
        private const val SCREEN_SECURITY_CHANNEL = "com.coursatak.app/screen_security"
        private const val SCREEN_SECURITY_EVENTS = "com.coursatak.app/screen_security_events"
        private const val META_PLAY_INTEGRITY_PROJECT =
            "com.coursatak.PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER"
    }

    private var eventSink: EventChannel.EventSink? = null
    private var isProtectedPlaybackActive: Boolean = false
    private var screenCaptureCallback: Any? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, DEVICE_CHANNEL)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "getDeviceMetadata" -> {
                        val androidId = Settings.Secure.getString(
                            contentResolver,
                            Settings.Secure.ANDROID_ID
                        ) ?: ""
                        result.success(
                            mapOf(
                                "platform" to "ANDROID",
                                "deviceManufacturer" to (Build.MANUFACTURER ?: "Unknown"),
                                "deviceModel" to (Build.MODEL ?: "Android Device"),
                                "osVersion" to (Build.VERSION.RELEASE ?: "Unknown"),
                                "vendorSignal" to androidId
                            )
                        )
                    }
                    "requestAttestationToken" -> {
                        val nonce = call.argument<String>("challengeNonce")
                        if (nonce.isNullOrBlank()) {
                            result.success(null)
                            return@setMethodCallHandler
                        }
                        requestPlayIntegrityToken(nonce, result)
                    }
                    "setScreenCaptureProtection" -> {
                        val enabled = call.argument<Boolean>("enabled") ?: false
                        applyScreenProtection(enabled)
                        result.success(true)
                    }
                    else -> result.notImplemented()
                }
            }

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, SCREEN_SECURITY_CHANNEL)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "setProtectionEnabled" -> {
                        val enabled = call.argument<Boolean>("enabled") ?: false
                        applyScreenProtection(enabled)
                        result.success(true)
                    }
                    "isScreenCaptured" -> {
                        result.success(hasActiveExternalOrVirtualDisplay())
                    }
                    "inspectIntegritySignals" -> {
                        result.success(
                            mapOf(
                                "isDebuggerAttached" to Debug.isDebuggerConnected(),
                                "isEmulator" to isLikelyEmulator(),
                                "hasRootIndicators" to hasBasicRootIndicators()
                            )
                        )
                    }
                    else -> result.notImplemented()
                }
            }

        EventChannel(flutterEngine.dartExecutor.binaryMessenger, SCREEN_SECURITY_EVENTS)
            .setStreamHandler(object : EventChannel.StreamHandler {
                override fun onListen(arguments: Any?, events: EventChannel.EventSink?) {
                    eventSink = events
                }

                override fun onCancel(arguments: Any?) {
                    eventSink = null
                }
            })
    }

    override fun onStart() {
        super.onStart()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            val cb = ScreenCaptureCallback {
                if (isProtectedPlaybackActive) {
                    runOnUiThread {
                        eventSink?.success(mapOf("type" to "screenshotTaken"))
                    }
                }
            }
            screenCaptureCallback = cb
            try {
                registerScreenCaptureCallback(mainExecutor, cb)
            } catch (_: SecurityException) {
                // Gracefully skip if DETECT_SCREEN_CAPTURE permission is unavailable.
            }
        }
    }

    override fun onStop() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            val cb = screenCaptureCallback as? ScreenCaptureCallback
            if (cb != null) {
                try {
                    unregisterScreenCaptureCallback(cb)
                } catch (_: IllegalStateException) {
                    // Already unregistered.
                }
            }
            screenCaptureCallback = null
        }
        super.onStop()
    }

    override fun onPause() {
        if (isProtectedPlaybackActive) {
            eventSink?.success(
                mapOf(
                    "type" to "appBackgroundStateChanged",
                    "isBackgrounded" to true
                )
            )
        }
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        if (isProtectedPlaybackActive) {
            applyScreenProtection(true)
            eventSink?.success(
                mapOf(
                    "type" to "appBackgroundStateChanged",
                    "isBackgrounded" to false
                )
            )
            eventSink?.success(
                mapOf(
                    "type" to "captureStateChanged",
                    "isCaptured" to hasActiveExternalOrVirtualDisplay()
                )
            )
        }
    }

    private fun applyScreenProtection(enabled: Boolean) {
        isProtectedPlaybackActive = enabled
        runOnUiThread {
            if (enabled) {
                window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
            } else {
                window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
            }
        }
    }

    private fun hasActiveExternalOrVirtualDisplay(): Boolean {
        val displayManager = getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager ?: return false
        return displayManager.displays.any { display ->
            display.displayId != Display.DEFAULT_DISPLAY && display.state == Display.STATE_ON
        }
    }

    private fun requestPlayIntegrityToken(nonce: String, result: MethodChannel.Result) {
        val cloudProjectNumber = readPlayIntegrityCloudProjectNumber()
        if (cloudProjectNumber == null || cloudProjectNumber <= 0L) {
            // Unconfigured in local development; backend enforces ATTESTATION_MODE accordingly.
            result.success(null)
            return
        }

        try {
            val integrityManager = IntegrityManagerFactory.create(applicationContext)
            val request = IntegrityTokenRequest.builder()
                .setCloudProjectNumber(cloudProjectNumber)
                .setNonce(nonce)
                .build()

            integrityManager.requestIntegrityToken(request)
                .addOnSuccessListener { response ->
                    result.success(response.token())
                }
                .addOnFailureListener {
                    // Fail cleanly without crashing; backend evaluates UNVERIFIED/FAILED per policy.
                    result.success(null)
                }
        } catch (_: Exception) {
            result.success(null)
        }
    }

    private fun readPlayIntegrityCloudProjectNumber(): Long? {
        return try {
            val appInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getApplicationInfo(
                    packageName,
                    PackageManager.ApplicationInfoFlags.of(PackageManager.GET_META_DATA.toLong())
                )
            } else {
                @Suppress("DEPRECATION")
                packageManager.getApplicationInfo(packageName, PackageManager.GET_META_DATA)
            }
            val raw = appInfo.metaData?.getString(META_PLAY_INTEGRITY_PROJECT)?.trim()
            raw?.toLongOrNull()
        } catch (_: Exception) {
            null
        }
    }

    private fun isLikelyEmulator(): Boolean {
        return (Build.FINGERPRINT.startsWith("generic")
            || Build.FINGERPRINT.lowercase().contains("vbox")
            || Build.MODEL.contains("Emulator")
            || Build.MODEL.contains("Android SDK built for x86")
            || Build.MANUFACTURER.contains("Genymotion")
            || Build.HARDWARE.contains("goldfish")
            || Build.HARDWARE.contains("ranchu"))
    }

    private fun hasBasicRootIndicators(): Boolean {
        val suspiciousPaths = listOf(
            "/system/bin/su",
            "/system/xbin/su",
            "/sbin/su",
            "/data/local/xbin/su",
            "/data/local/bin/su"
        )
        return suspiciousPaths.any { File(it).exists() }
    }
}
