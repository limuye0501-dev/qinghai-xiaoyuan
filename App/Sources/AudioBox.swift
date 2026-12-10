import AVFoundation
import UIKit
import QinghaiCore

final class AudioBox {
    private var day: AVAudioPlayer?
    private var night: AVAudioPlayer?
    private var sfx: [String: AVAudioPlayer] = [:]
    private var started = false
    var volume: Double = 0.8
    var soundOn = true

    init() {
        try? AVAudioSession.sharedInstance().setCategory(.ambient, options: [.mixWithOthers])
        try? AVAudioSession.sharedInstance().setActive(true)
        if let u = bundleAudio("music_day", "mp3") { day = try? AVAudioPlayer(contentsOf: u) }
        if let u = bundleAudio("music_night", "mp3") { night = try? AVAudioPlayer(contentsOf: u) }
        day?.numberOfLoops = -1
        night?.numberOfLoops = -1
        day?.volume = 0
        night?.volume = 0
        day?.prepareToPlay()
        night?.prepareToPlay()
    }

    func startIfNeeded() {
        guard !started else { return }
        started = true
        day?.play()
        night?.play()
    }

    func mix(nightK: Double, weather: String) {
        let duck: Float = weather == "rain" ? 0.55 : (weather == "snow" ? 0.7 : 1)
        let master = Float(volume) * 0.28 * duck
        day?.volume = master * Float(1 - nightK)
        night?.volume = master * Float(nightK)
    }

    func play(_ name: String) {
        guard soundOn else { return }
        if sfx[name] == nil, let u = bundleSFX(name) {
            sfx[name] = try? AVAudioPlayer(contentsOf: u)
            sfx[name]?.prepareToPlay()
        }
        sfx[name]?.currentTime = 0
        sfx[name]?.volume = 1
        sfx[name]?.play()
    }
}

enum Haptics {
    private static let soft = UIImpactFeedbackGenerator(style: .soft)
    private static let light = UIImpactFeedbackGenerator(style: .light)
    private static let rigid = UIImpactFeedbackGenerator(style: .rigid)
    private static let medium = UIImpactFeedbackGenerator(style: .medium)
    private static let note = UINotificationFeedbackGenerator()
    private static let select = UISelectionFeedbackGenerator()
    static func prepare() { soft.prepare(); light.prepare(); rigid.prepare(); medium.prepare(); note.prepare(); select.prepare() }
    static func play(_ action: String, enabled: Bool) {
        guard enabled else { return }
        switch hapticTier(action) {
        case "selection": select.selectionChanged()
        case "light": light.impactOccurred()
        case "soft": soft.impactOccurred()
        case "rigid": rigid.impactOccurred(intensity: 0.7)
        case "medium": medium.impactOccurred()
        case "success": note.notificationOccurred(.success)
        case "warning": note.notificationOccurred(.warning)
        default: light.impactOccurred()
        }
    }
}
