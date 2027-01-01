import AVFoundation
import Capacitor
import CoreLocation
import Speech
import UIKit

final class CityChatController: CAPBridgeViewController {
    private let inputs = PhoneInputs()
    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        inputs.background()
    }
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(inputs)
    }
}

@objc(PhoneInputs)
final class PhoneInputs: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    let identifier = "PhoneInputs"
    let jsName = "PhoneInputs"
    let pluginMethods: [CAPPluginMethod] = ["locate", "dictate", "stopDictation"].compactMap { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }
    private var manager: CLLocationManager?
    private var locating: CAPPluginCall?
    private var locationTimeout: DispatchWorkItem?
    private var speaking: CAPPluginCall?
    private var recognizer: SFSpeechRecognizer?
    private var recognition: SFSpeechRecognitionTask?
    private var recording: SFSpeechAudioBufferRecognitionRequest?
    private var engine: AVAudioEngine?
    private var hasTap = false
    private var transcript = ""

    override func load() {
        NotificationCenter.default.addObserver(self, selector: #selector(background), name: UIApplication.didEnterBackgroundNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(audioInterrupted), name: AVAudioSession.interruptionNotification, object: nil)
    }

    @objc func locate(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.locating == nil else { call.reject("Location lookup already in progress."); return }
            self.locating = call
            let manager = CLLocationManager()
            self.manager = manager
            manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
            manager.delegate = self
            if manager.authorizationStatus == .notDetermined { manager.requestWhenInUseAuthorization() }
            else { self.locationManagerDidChangeAuthorization(manager) }
        }
    }
    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard self.manager === manager, locating != nil else { return }
        switch manager.authorizationStatus {
        case .authorizedAlways, .authorizedWhenInUse:
            guard locationTimeout == nil else { return }
            let timeout = DispatchWorkItem { [weak self] in self?.endLocation(error: "Couldn't get a location. Try again or enter an address.") }
            locationTimeout = timeout
            DispatchQueue.main.asyncAfter(deadline: .now() + 18, execute: timeout)
            manager.requestLocation()
        case .restricted, .denied: endLocation(error: "Location access is off. Enter an address or enable location in Settings.")
        default: break
        }
    }
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard self.manager === manager, let fix = locations.last, fix.horizontalAccuracy >= 0,
              abs(fix.timestamp.timeIntervalSinceNow) < 120 else { return }
        guard fix.horizontalAccuracy <= 1000 else { endLocation(error: "This location is too approximate for nearby results. Enter an address or enable Precise Location."); return }
        endLocation(location: fix)
    }
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        if self.manager === manager { endLocation(error: "Couldn't get a location. You can still enter an address.") }
    }
    private func endLocation(location: CLLocation? = nil, error: String = "Location lookup stopped.") {
        let call = locating
        locating = nil
        manager?.delegate = nil
        manager = nil
        locationTimeout?.cancel()
        locationTimeout = nil
        if let location { call?.resolve(["longitude": location.coordinate.longitude, "latitude": location.coordinate.latitude]) }
        else { call?.reject(error) }
    }

    @objc func dictate(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard self.speaking == nil else { call.reject("Dictation is already active."); return }
            guard let recognizer = SFSpeechRecognizer(locale: Locale.current), recognizer.supportsOnDeviceRecognition else {
                call.reject("On-device dictation is unavailable for this language on this iPhone. You can type your question."); return
            }
            self.speaking = call
            self.recognizer = recognizer
            self.transcript = ""
            SFSpeechRecognizer.requestAuthorization { status in
                DispatchQueue.main.async {
                    guard self.speaking === call else { return }
                    guard status == .authorized else { self.finishSpeech(error: "Speech permission is off. Enable it in Settings or type your question."); return }
                    AVAudioApplication.requestRecordPermission { allowed in
                        DispatchQueue.main.async {
                            guard self.speaking === call else { return }
                            guard allowed else { self.finishSpeech(error: "Microphone access is off. Enable it in Settings or type your question."); return }
                            self.startAudio(call)
                        }
                    }
                }
            }
        }
    }

    private func startAudio(_ call: CAPPluginCall) {
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .measurement)
            try session.setActive(true)
            let engine = AVAudioEngine()
            self.engine = engine
            let request = SFSpeechAudioBufferRecognitionRequest()
            request.requiresOnDeviceRecognition = true
            request.shouldReportPartialResults = true
            recording = request
            let input = engine.inputNode
            let format = input.outputFormat(forBus: 0)
            guard format.channelCount > 0, format.sampleRate > 0 else { finishSpeech(error: "No microphone is available."); return }
            input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in request.append(buffer) }
            hasTap = true
            recognition = recognizer?.recognitionTask(with: request) { result, error in
                DispatchQueue.main.async {
                    guard self.speaking === call else { return }
                    if let result {
                        self.transcript = result.bestTranscription.formattedString
                        self.notifyListeners("partial", data: ["text": self.transcript])
                    }
                    if result?.isFinal == true || error != nil {
                        self.finishSpeech(error: self.transcript.isEmpty ? "Didn't catch that. Try again or type your question." : nil)
                    }
                }
            }
            engine.prepare()
            try engine.start()
            DispatchQueue.main.asyncAfter(deadline: .now() + 45) { [weak self] in
                if self?.speaking === call { self?.stopAudio() }
            }
        } catch { finishSpeech(error: "Couldn't start the microphone. Try again or type your question.") }
    }
    @objc func stopDictation(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.stopAudio(); call.resolve() }
    }
    private func stopAudio() {
        guard let current = speaking else { return }
        guard let recording else { finishSpeech(); return }
        engine?.stop()
        recording.endAudio()
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
            if self?.speaking === current { self?.finishSpeech() }
        }
    }
    private func finishSpeech(error: String? = nil) {
        guard let call = speaking else { return }
        speaking = nil
        engine?.stop()
        if hasTap { engine?.inputNode.removeTap(onBus: 0); hasTap = false }
        recognition?.cancel()
        if engine != nil { try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation) }
        engine = nil
        recognition = nil
        recording = nil
        recognizer = nil
        if let error { call.reject(error) } else { call.resolve(["text": transcript]) }
        transcript = ""
    }
    @objc fileprivate func background() {
        endLocation()
        finishSpeech()
    }
    @objc private func audioInterrupted(_ notification: Notification) {
        if (notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt) == AVAudioSession.InterruptionType.began.rawValue {
            DispatchQueue.main.async { self.finishSpeech() }
        }
    }
}
