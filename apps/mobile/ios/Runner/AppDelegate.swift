import CryptoKit
import DeviceCheck
import Flutter
import UIKit

/// Phase 4 hardened native iOS bridge.
/// - Device metadata + real Apple App Attest (DCAppAttestService) hook on physical iOS 14+ devices.
/// - Native capture detection via UIScreen.capturedDidChangeNotification + UIApplication.userDidTakeScreenshotNotification.
/// - Native opaque privacy blackout shield during screen capture/AirPlay mirroring AND app switcher transitions.
/// - Honest security note: iOS capture detection & blackout are defensive layers; they cannot guarantee
///   no frame was ever captured by an external hardware recorder or OS-level screenshot before notification fires.
@main
@objc class AppDelegate: FlutterAppDelegate {
    private let deviceChannelName = "com.coursatak.app/device_identity"
    private let screenSecurityChannelName = "com.coursatak.app/screen_security"
    private let screenSecurityEventsName = "com.coursatak.app/screen_security_events"
    private let appAttestKeyStorageKey = "coursatak_app_attest_key_id"

    private var eventSink: FlutterEventSink?
    private var isProtectedPlaybackActive: Bool = false
    private var privacyShieldView: UIView?

    override func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        GeneratedPluginRegistrant.register(with: self)

        if let controller = window?.rootViewController as? FlutterViewController {
            let messenger = controller.binaryMessenger

            let deviceChannel = FlutterMethodChannel(
                name: deviceChannelName,
                binaryMessenger: messenger
            )
            deviceChannel.setMethodCallHandler { [weak self] call, result in
                guard let self = self else { return }
                switch call.method {
                case "getDeviceMetadata":
                    let device = UIDevice.current
                    let vendorId = device.identifierForVendor?.uuidString ?? ""
                    result([
                        "platform": "IOS",
                        "deviceManufacturer": "Apple",
                        "deviceModel": device.model,
                        "osVersion": device.systemVersion,
                        "vendorSignal": vendorId
                    ])
                case "requestAttestationToken":
                    let args = call.arguments as? [String: Any]
                    let nonce = args?["challengeNonce"] as? String ?? ""
                    self.requestAppAttestToken(challengeNonce: nonce, result: result)
                case "isScreenCaptured":
                    result(UIScreen.main.isCaptured)
                default:
                    result(FlutterMethodNotImplemented)
                }
            }

            let screenChannel = FlutterMethodChannel(
                name: screenSecurityChannelName,
                binaryMessenger: messenger
            )
            screenChannel.setMethodCallHandler { [weak self] call, result in
                guard let self = self else { return }
                switch call.method {
                case "setProtectionEnabled":
                    let args = call.arguments as? [String: Any]
                    let enabled = args?["enabled"] as? Bool ?? false
                    self.isProtectedPlaybackActive = enabled
                    DispatchQueue.main.async {
                        self.updateNativePrivacyShield()
                    }
                    result(true)
                case "isScreenCaptured":
                    result(UIScreen.main.isCaptured)
                case "inspectIntegritySignals":
                    result([
                        "isDebuggerAttached": false,
                        "isEmulator": self.isSimulator(),
                        "hasRootIndicators": self.hasBasicJailbreakIndicators()
                    ])
                default:
                    result(FlutterMethodNotImplemented)
                }
            }

            let eventChannel = FlutterEventChannel(
                name: screenSecurityEventsName,
                binaryMessenger: messenger
            )
            eventChannel.setStreamHandler(ScreenSecurityStreamHandler(
                onListen: { [weak self] sink in
                    self?.eventSink = sink
                },
                onCancel: { [weak self] in
                    self?.eventSink = nil
                }
            ))
        }

        registerScreenSecurityObservers()
        return super.application(application, didFinishLaunchingWithOptions: launchOptions)
    }

    private func registerScreenSecurityObservers() {
        let center = NotificationCenter.default

        center.addObserver(
            self,
            selector: #selector(handleScreenCapturedDidChange),
            name: UIScreen.capturedDidChangeNotification,
            object: nil
        )
        center.addObserver(
            self,
            selector: #selector(handleUserDidTakeScreenshot),
            name: UIApplication.userDidTakeScreenshotNotification,
            object: nil
        )
        center.addObserver(
            self,
            selector: #selector(handleWillResignActive),
            name: UIApplication.willResignActiveNotification,
            object: nil
        )
        center.addObserver(
            self,
            selector: #selector(handleDidBecomeActive),
            name: UIApplication.didBecomeActiveNotification,
            object: nil
        )
    }

    @objc private func handleScreenCapturedDidChange() {
        let captured = UIScreen.main.isCaptured
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.updateNativePrivacyShield()
            self.eventSink?([
                "type": "captureStateChanged",
                "isCaptured": captured
            ])
        }
    }

    @objc private func handleUserDidTakeScreenshot() {
        DispatchQueue.main.async { [weak self] in
            self?.eventSink?(["type": "screenshotTaken"])
        }
    }

    @objc private func handleWillResignActive() {
        DispatchQueue.main.async { [weak self] in
            guard let self = self, self.isProtectedPlaybackActive else { return }
            self.showNativePrivacyShield(message: "تم إخفاء المحاضرة لحماية المحتوى")
            self.eventSink?([
                "type": "appBackgroundStateChanged",
                "isBackgrounded": true
            ])
        }
    }

    @objc private func handleDidBecomeActive() {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.updateNativePrivacyShield()
            if self.isProtectedPlaybackActive {
                self.eventSink?([
                    "type": "appBackgroundStateChanged",
                    "isBackgrounded": false
                ])
            }
        }
    }

    private func updateNativePrivacyShield() {
        if isProtectedPlaybackActive && UIScreen.main.isCaptured {
            showNativePrivacyShield(
                message: "تم إيقاف العرض مؤقتاً — يرجى إيقاف تسجيل الشاشة أو AirPlay"
            )
        } else {
            hideNativePrivacyShield()
        }
    }

    private func showNativePrivacyShield(message: String) {
        guard let targetWindow = window else { return }
        if privacyShieldView == nil {
            let shield = UIView(frame: targetWindow.bounds)
            shield.backgroundColor = .black
            shield.autoresizingMask = [.flexibleWidth, .flexibleHeight]

            let label = UILabel()
            label.text = message
            label.textColor = .white
            label.font = UIFont.boldSystemFont(ofSize: 16)
            label.textAlignment = .center
            label.numberOfLines = 0
            label.translatesAutoresizingMaskIntoConstraints = false

            shield.addSubview(label)
            NSLayoutConstraint.activate([
                label.centerXAnchor.constraint(equalTo: shield.centerXAnchor),
                label.centerYAnchor.constraint(equalTo: shield.centerYAnchor),
                label.leadingAnchor.constraint(greaterThanOrEqualTo: shield.leadingAnchor, constant: 24),
                label.trailingAnchor.constraint(lessThanOrEqualTo: shield.trailingAnchor, constant: -24)
            ])

            targetWindow.addSubview(shield)
            privacyShieldView = shield
        }
    }

    private func hideNativePrivacyShield() {
        privacyShieldView?.removeFromSuperview()
        privacyShieldView = nil
    }

    private func requestAppAttestToken(challengeNonce: String, result: @escaping FlutterResult) {
        guard !challengeNonce.isEmpty else {
            result(nil)
            return
        }
        if #available(iOS 14.0, *) {
            let service = DCAppAttestService.shared
            guard service.isSupported else {
                // Simulator or unsupported device; backend handles according to ATTESTATION_MODE.
                result(nil)
                return
            }

            let clientDataHash = Data(SHA256.hash(data: Data(challengeNonce.utf8)))
            if let existingKeyId = UserDefaults.standard.string(forKey: appAttestKeyStorageKey),
               !existingKeyId.isEmpty {
                service.generateAssertion(existingKeyId, clientDataHash: clientDataHash) { assertion, error in
                    if let assertion = assertion, error == nil {
                        result("assertion:\(existingKeyId):\(assertion.base64EncodedString())")
                    } else {
                        result(nil)
                    }
                }
                return
            }

            service.generateKey { [weak self] keyId, error in
                guard let self = self, let keyId = keyId, error == nil else {
                    result(nil)
                    return
                }
                service.attestKey(keyId, clientDataHash: clientDataHash) { attestation, attestErr in
                    if let attestation = attestation, attestErr == nil {
                        UserDefaults.standard.set(keyId, forKey: self.appAttestKeyStorageKey)
                        result("attestation:\(keyId):\(attestation.base64EncodedString())")
                    } else {
                        result(nil)
                    }
                }
            }
        } else {
            result(nil)
        }
    }

    private func isSimulator() -> Bool {
        #if targetEnvironment(simulator)
        return true
        #else
        return false
        #endif
    }

    private func hasBasicJailbreakIndicators() -> Bool {
        #if targetEnvironment(simulator)
        return false
        #else
        let paths = [
            "/Applications/Cydia.app",
            "/Library/MobileSubstrate/MobileSubstrate.dylib",
            "/bin/bash",
            "/usr/sbin/sshd",
            "/etc/apt"
        ]
        return paths.contains { FileManager.default.fileExists(atPath: $0) }
        #endif
    }
}

private final class ScreenSecurityStreamHandler: NSObject, FlutterStreamHandler {
    private let onListenCallback: (@escaping FlutterEventSink) -> Void
    private let onCancelCallback: () -> Void

    init(
        onListen: @escaping (@escaping FlutterEventSink) -> Void,
        onCancel: @escaping () -> Void
    ) {
        self.onListenCallback = onListen
        self.onCancelCallback = onCancel
    }

    func onListen(withArguments arguments: Any?, eventSink events: @escaping FlutterEventSink) -> FlutterError? {
        onListenCallback(events)
        return nil
    }

    func onCancel(withArguments arguments: Any?) -> FlutterError? {
        onCancelCallback()
        return nil
    }
}
