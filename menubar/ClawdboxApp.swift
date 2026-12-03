// Clawdbox.app: the one macOS app for clawdbox.
//
// It is a menu bar item that shows whether the panel is connected and which state Clawd
// is in, with shortcuts (previewer, force/hold a state, restart, logs, check for and install updates). Its
// menu opens on a small digital Divoom that plays the animation the panel is showing. It is
// also the daemon's host: when install-launchd has written a daemon config, the app
// spawns the node daemon as a child and supervises it. The child inherits this app's
// Bluetooth permission, which is why a separate wrapper bundle is not needed.
//
// Build with menubar/build.sh (needs only the Xcode command line tools).

import Cocoa

// MARK: - Daemon state (GET http://127.0.0.1:7676/state)

struct DaemonState: Decodable {
    struct Device: Decodable {
        let label: String
        let connected: Bool
        let pushes: Int
        let lastError: String?
        /// Seconds the panel has been unreachable, nil while connected (older daemons do not send this).
        let downSec: Int?
    }
    struct Session: Decodable {
        let state: String
    }
    struct Update: Decodable {
        let version: String
        let commit: String?
        /// Newest release on origin, without the "v" (older daemons do not send this).
        let latestVersion: String?
        let latestCommit: String?
        let updateAvailable: Bool
        let error: String?
    }
    /// Seasonal themes (older daemons do not send this).
    struct Themes: Decodable {
        let enabled: Bool
        /// The theme on the panel while enabled, e.g. "christmas"; nil while off.
        let theme: String?
        /// The theme in season, or else the next one in the calendar, e.g. "Christmas".
        let label: String?
        /// Every theme, whether the user wants it, and its next dates (older daemons do not send this).
        let list: [Entry]?
        /// The user's birthday, "MM-DD", if set (older daemons do not send this).
        let birthday: String?
        struct Entry: Decodable {
            let name: String
            let label: String
            let on: Bool
            /// Its current or next run, as local days ("2027-03-26").
            let from: String?
            let to: String?
        }
    }
    let current: String
    let pending: String
    let forced: String?
    /// The forced state stays until released (older daemons do not send this).
    let held: Bool?
    let transport: String?
    let sessions: [String: Session]
    let device: Device
    let uptimeSec: Int
    let update: Update?
    let themes: Themes?
}

/// The clawdbox checkout, read from the daemon's launchd plist (WorkingDirectory) that
/// `install-launchd` wrote. Never taken from the network: a process squatting the daemon's
/// port must not be able to point "Install Update…" at a script of its choosing.
func installedCheckout() -> URL? {
    let plist = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent("Library/LaunchAgents/\(launchdLabel).plist")
    guard let data = try? Data(contentsOf: plist),
          let dict = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any],
          let dir = dict["WorkingDirectory"] as? String else { return nil }
    let url = URL(fileURLWithPath: dir).standardizedFileURL
    let home = FileManager.default.homeDirectoryForCurrentUser.standardizedFileURL.path
    guard url.path.hasPrefix(home + "/"),
          let pkg = try? Data(contentsOf: url.appendingPathComponent("package.json")),
          let json = try? JSONSerialization.jsonObject(with: pkg) as? [String: Any],
          json["name"] as? String == "clawdbox",
          FileManager.default.isExecutableFile(atPath: url.appendingPathComponent("scripts/update.sh").path)
    else { return nil }
    return url
}

let daemonBase = URL(string: ProcessInfo.processInfo.environment["CLAWDBOX_URL"] ?? "http://127.0.0.1:7676")!

/// CLAWDBOX_PANEL_LOG=1 logs every frame the digital Divoom draws to stderr (CI reads it to
/// confirm the open menu really animates).
let panelLog = ProcessInfo.processInfo.environment["CLAWDBOX_PANEL_LOG"] != nil
func logPanel(_ line: String) {
    if panelLog { FileHandle.standardError.write((line + "\n").data(using: .utf8)!) }
}

/// What the menu bar shows for a given daemon state. Shared by the live UI and `--check`,
/// so the headless check exercises exactly the rendering the user sees.
/// How long the menu bar says "connecting…" before it reports that the panel can't be reached.
let connectGraceSec = 45

struct Rendering {
    let title: String
    let dimmed: Bool
    /// Trying to reach the panel: the icon pulses.
    var connecting = false
    let connection: String
    let showing: String
    let transport: String
    let sessions: String
    /// "Clawdbox 0.4.0": the version the daemon is running.
    let version: String?
    /// Non-nil when the daemon reports a newer clawdbox release.
    let update: String?

    static func offline() -> Rendering {
        Rendering(title: " offline", dimmed: true, connection: "Daemon not running",
                  showing: "Use Restart Daemon below, or re-run the installer", transport: "", sessions: "",
                  version: nil, update: nil)
    }

    init(title: String, dimmed: Bool, connection: String, showing: String, transport: String, sessions: String,
         version: String?, update: String?) {
        self.title = title; self.dimmed = dimmed; self.connection = connection
        self.showing = showing; self.transport = transport; self.sessions = sessions
        self.version = version; self.update = update
    }

    init(_ s: DaemonState) {
        dimmed = !s.device.connected
        var line = "Showing: \(s.current)"
        if s.pending != s.current { line += "  →  \(s.pending)" }
        if let f = s.forced { line += s.held == true ? "  (holding \(f))" : "  (forced \(f))" }
        let down = s.device.downSec ?? s.uptimeSec  // older daemons: time since start-up
        if s.device.connected {
            title = " " + s.current
            connection = "Connected to Divoom (\(s.device.pushes) pushes)"
        } else if down < connectGraceSec {
            title = " connecting…"
            connection = "Connecting to the Divoom over Bluetooth…"
            connecting = true
        } else {
            // still retrying in the background; say so and what to check
            title = " no panel"
            connection = "Can't reach the Divoom" + (s.device.lastError.map { ": \($0)" } ?? "")
            line = "Is it switched on and nearby? Still retrying (or use Restart Daemon)"
        }
        showing = line
        transport = "Transport: \(s.transport ?? s.device.label)"
        let n = s.sessions.count
        sessions = "\(n) Claude session\(n == 1 ? "" : "s") · up \(s.uptimeSec / 60) min"
        version = s.update.map { "Clawdbox \($0.version)" }
        if let u = s.update, u.updateAvailable {
            update = "Update available: \(u.version) → \(newestRelease(u))"
        } else {
            update = nil
        }
    }
}

/// The newest release as people know it: its version, else its short commit.
func newestRelease(_ u: DaemonState.Update) -> String {
    u.latestVersion ?? u.latestCommit.map { String($0.prefix(7)) } ?? "a newer release"
}

/// GET a daemon path once, synchronously. Used by `--check` and `--snapshot`.
func fetchSync(_ path: String, timeout: TimeInterval = 3) -> Result<Data, Error> {
    var request = URLRequest(url: daemonBase.appendingPathComponent(path))
    request.timeoutInterval = timeout
    let sem = DispatchSemaphore(value: 0)
    var result: Result<Data, Error> = .failure(URLError(.unknown))
    URLSession.shared.dataTask(with: request) { data, _, error in
        defer { sem.signal() }
        if let error = error { result = .failure(error) } else { result = .success(data ?? Data()) }
    }.resume()
    sem.wait()
    return result
}

func fetchStateSync(timeout: TimeInterval = 3) -> Result<DaemonState, Error> {
    fetchSync("state", timeout: timeout).flatMap { data in
        Result { try JSONDecoder().decode(DaemonState.self, from: data) }
    }
}

// MARK: - Animations (GET http://127.0.0.1:7676/anims)

/// The daemon's palette-index JSON for one animation (see src/anim/types.ts, AnimFile).
struct AnimFile: Decodable {
    struct Frame: Decodable {
        let ms: Int
        let palette: [String]
        let idx: [Int]
    }
    let frames: [Frame]
}

let panelSide = 16

/// One decoded frame: 256 pixels as 0xRRGGBB, row-major, top-left first.
struct PanelFrame {
    let ms: Int
    let pixels: [UInt32]
}

/// Decode /anims into frames per state. Malformed animations are dropped, not guessed at.
func decodeAnims(_ data: Data) -> [String: [PanelFrame]] {
    guard let files = try? JSONDecoder().decode([String: AnimFile].self, from: data) else { return [:] }
    var out: [String: [PanelFrame]] = [:]
    for (name, file) in files {
        var frames: [PanelFrame] = []
        for f in file.frames {
            let palette = f.palette.compactMap { hex -> UInt32? in
                guard hex.hasPrefix("#"), hex.count == 7 else { return nil }
                return UInt32(hex.dropFirst(), radix: 16)
            }
            guard palette.count == f.palette.count, f.idx.count == panelSide * panelSide,
                  f.idx.allSatisfy({ $0 >= 0 && $0 < palette.count }) else { break }
            frames.append(PanelFrame(ms: f.ms, pixels: f.idx.map { palette[$0] }))
        }
        if !frames.isEmpty, frames.count == file.frames.count { out[name] = frames }
    }
    return out
}
let allStates = ["idle", "thinking", "ultrathink", "reading", "writing", "running", "needs-you", "coffee", "vibing", "wave", "done", "error", "heart"]
let launchdLabel = "com.clawdbox.daemon"
let supportDir = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/clawdbox")
let logsDir = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs/clawdbox")
let updateLog = logsDir.appendingPathComponent("update.log")

// MARK: - Relaunch after an update

/// Which file this process's executable is: inode and modification time. An update replaces the
/// bundle (menubar/install.sh removes it and copies the new build in), so a different identity at
/// the same path means a newer build is installed and this process is running the old one.
func executableIdentity() -> String? {
    guard let path = Bundle.main.executablePath,
          let attrs = try? FileManager.default.attributesOfItem(atPath: path),
          let inode = attrs[.systemFileNumber] as? NSNumber,
          let modified = attrs[.modificationDate] as? Date else { return nil }
    return "\(inode)@\(modified.timeIntervalSince1970)"
}
let launchedExecutable = executableIdentity()

/// Under the login agent, launchd (KeepAlive) starts the new build as soon as we exit. Otherwise
/// (opened by hand, or as a login item) nothing would, so ask LaunchServices to open it again.
func relaunchSelf() {
    FileHandle.standardError.write("bundle replaced; relaunching the new build\n".data(using: .utf8)!)
    let underLaunchd = ProcessInfo.processInfo.environment["XPC_SERVICE_NAME"] == launchdLabel
    if !underLaunchd {
        let task = Process()
        task.executableURL = URL(fileURLWithPath: "/bin/sh")
        // wait for this process to go, so the new one is not refused as a second instance
        task.arguments = ["-c", "while kill -0 \"$1\" 2>/dev/null; do sleep 0.2; done; exec /usr/bin/open -g \"$2\"",
                          "relaunch", String(getpid()), Bundle.main.bundlePath]
        try? task.run()
    }
    NSApp.terminate(nil)
}

// MARK: - Daemon supervisor

/// Written by `clawdbox install-launchd`: how to start the daemon.
struct DaemonConfig: Decodable {
    let node: String
    let cli: String
    let args: [String]
    let cwd: String
}

/// Runs the node daemon as a child process and restarts it with backoff when it exits.
final class DaemonSupervisor {
    private let config: DaemonConfig
    private var process: Process?
    private var backoff: TimeInterval = 2
    private var stopped = false
    private var logHandle: FileHandle?

    init?(configURL: URL) {
        guard let data = try? Data(contentsOf: configURL),
              let cfg = try? JSONDecoder().decode(DaemonConfig.self, from: data) else { return nil }
        // Refuse anything outside the user's home or that is not clawdbox's own CLI.
        let home = FileManager.default.homeDirectoryForCurrentUser.standardizedFileURL.path
        guard cfg.cwd.hasPrefix(home + "/"), cfg.cli.hasPrefix(cfg.cwd + "/"), cfg.cli.hasSuffix("/dist/cli.js"),
              FileManager.default.isExecutableFile(atPath: cfg.node) else { return nil }
        config = cfg
    }

    func start() {
        stopped = false
        spawn()
    }

    private func spawn() {
        guard !stopped, process == nil else { return }
        try? FileManager.default.createDirectory(at: logsDir, withIntermediateDirectories: true)
        let log = logsDir.appendingPathComponent("clawdbox.log")
        if !FileManager.default.fileExists(atPath: log.path) { FileManager.default.createFile(atPath: log.path, contents: nil) }
        logHandle = try? FileHandle(forWritingTo: log)
        logHandle?.seekToEndOfFile()
        let p = Process()
        p.executableURL = URL(fileURLWithPath: config.node)
        p.arguments = [config.cli, "daemon"] + config.args
        p.currentDirectoryURL = URL(fileURLWithPath: config.cwd)
        var env = ProcessInfo.processInfo.environment
        env["PATH"] = "/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
        env["CLAWDBOX_SUPERVISED"] = "1"  // the daemon exits by itself if this app disappears
        p.environment = env
        p.standardOutput = logHandle
        p.standardError = logHandle
        p.terminationHandler = { [weak self] proc in
            DispatchQueue.main.async { self?.exited(code: proc.terminationStatus) }
        }
        do {
            try p.run()
            process = p
            backoff = 2
        } catch {
            exited(code: -1)
        }
    }

    private func exited(code: Int32) {
        process = nil
        try? logHandle?.close()
        logHandle = nil
        guard !stopped else { return }
        let delay = backoff
        backoff = min(backoff * 2, 30)
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in self?.spawn() }
    }

    /// SIGTERM lets the daemon disconnect the panel cleanly; the supervisor restarts it.
    func restart() {
        process?.terminate()
    }

    func stop() {
        stopped = true
        process?.terminate()
        let p = process
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { if p?.isRunning == true { kill(p!.processIdentifier, SIGKILL) } }
    }

    var isRunning: Bool { process?.isRunning == true }
}

// MARK: - Clawd icon drawn from the same 12x8 body the panel uses

func clawdIcon(dimmed: Bool) -> NSImage {
    let rows = [
        "..OOOOOOOO..",
        "..OKOOOOKO..",
        "OOOOOOOOOOOO",
        "OOOOOOOOOOOO",
        "..OOOOOOOO..",
        "..OOOOOOOO..",
        "..O.O..O.O..",
        "..O.O..O.O..",
    ]
    let cell: CGFloat = 1.5
    let size = NSSize(width: CGFloat(rows[0].count) * cell, height: CGFloat(rows.count) * cell)
    let image = NSImage(size: size, flipped: true) { _ in
        NSColor.black.withAlphaComponent(dimmed ? 0.35 : 1.0).setFill()
        for (y, row) in rows.enumerated() {
            for (x, ch) in row.enumerated() where ch == "O" {
                NSRect(x: CGFloat(x) * cell, y: CGFloat(y) * cell, width: cell, height: cell).fill()
            }
        }
        return true
    }
    image.isTemplate = true
    return image
}

// MARK: - The digital Divoom at the top of the menu

/// A little TimeBox: dark body, 16x16 LED grid playing the current state's loop, and the
/// state's name underneath. It animates only while the menu is open.
final class PanelView: NSView {
    static let cell: CGFloat = 8
    static let bezel: CGFloat = 10
    static let side: CGFloat = 8 * 16 + 10 * 2
    static let size = NSSize(width: 220, height: 8 * 16 + 10 * 2 + 40)

    var anims: [String: [PanelFrame]] = [:] {
        didSet { restart() }
    }
    private var state = ""
    private var caption = "…"
    private var dimmed = true
    private var index = 0
    private var playing = false
    private var timer: Timer?

    override var isFlipped: Bool { true }

    init() {
        super.init(frame: NSRect(origin: .zero, size: PanelView.size))
        autoresizingMask = [.width]
        setAccessibilityElement(true)
        setAccessibilityRole(.image)
    }

    required init?(coder: NSCoder) { fatalError("not used") }

    /// `state` is an animation name ("" for a dark panel); `dimmed` when the real panel is not connected.
    func show(state: String, caption: String, dimmed: Bool) {
        let changed = state != self.state
        self.state = state
        self.caption = caption
        self.dimmed = dimmed
        setAccessibilityLabel("Divoom panel: \(caption)")
        if changed { restart() } else { needsDisplay = true }
    }

    func play() {
        playing = true
        restart()
    }

    func pause() {
        playing = false
        timer?.invalidate()
        timer = nil
    }

    private var frames: [PanelFrame] { anims[state] ?? [] }

    private func restart() {
        index = 0
        timer?.invalidate()
        timer = nil
        needsDisplay = true
        scheduleNext()
    }

    private func scheduleNext() {
        let f = frames
        guard playing, f.count > 1 else { return }
        let ms = max(f[index % f.count].ms, 30)
        let t = Timer(timeInterval: Double(ms) / 1000, repeats: false) { [weak self] _ in
            guard let self = self else { return }
            let n = self.frames.count
            self.index = n > 0 ? (self.index + 1) % n : 0
            self.needsDisplay = true
            self.scheduleNext()
        }
        // .common: the run loop is in event-tracking mode while a menu is open
        RunLoop.main.add(t, forMode: .common)
        timer = t
    }

    override func draw(_ dirtyRect: NSRect) {
        let cell = PanelView.cell
        let body = NSRect(x: ((bounds.width - PanelView.side) / 2).rounded(), y: 8, width: PanelView.side, height: PanelView.side)
        NSColor(white: 0.16, alpha: 1).setFill()
        NSBezierPath(roundedRect: body, xRadius: 14, yRadius: 14).fill()
        let screen = body.insetBy(dx: PanelView.bezel - 2, dy: PanelView.bezel - 2)
        NSColor.black.setFill()
        NSBezierPath(roundedRect: screen, xRadius: 4, yRadius: 4).fill()

        let f = frames
        logPanel("panel draw: state=\(state) frame=\(f.isEmpty ? 0 : index % f.count) of=\(f.count) inMenu=\(window != nil)")
        let pixels: [UInt32]? = f.isEmpty ? nil : f[index % f.count].pixels
        let off = NSColor(white: 0.09, alpha: 1)
        let alpha: CGFloat = dimmed ? 0.4 : 1
        let x0 = body.minX + PanelView.bezel
        let y0 = body.minY + PanelView.bezel
        for i in 0..<(panelSide * panelSide) {
            let rgb = pixels?[i] ?? 0
            if rgb == 0 {
                off.setFill()
            } else {
                NSColor(srgbRed: CGFloat((rgb >> 16) & 0xff) / 255, green: CGFloat((rgb >> 8) & 0xff) / 255,
                        blue: CGFloat(rgb & 0xff) / 255, alpha: alpha).setFill()
            }
            // each LED is a 7pt square on an 8pt pitch
            NSRect(x: x0 + CGFloat(i % panelSide) * cell + 0.5, y: y0 + CGFloat(i / panelSide) * cell + 0.5,
                   width: cell - 1, height: cell - 1).fill()
        }

        let text = NSAttributedString(string: caption, attributes: [
            .font: NSFont.systemFont(ofSize: 12, weight: .medium),
            .foregroundColor: NSColor.secondaryLabelColor,
        ])
        let size = text.size()
        text.draw(at: NSPoint(x: ((bounds.width - size.width) / 2).rounded(), y: body.maxY + 8))
    }
}

/// What the digital Divoom shows for a rendering: the current loop, or a dark panel when the daemon is away.
func configure(_ panel: PanelView, state: DaemonState?) {
    if let s = state {
        panel.show(state: s.current, caption: s.device.connected ? s.current : "\(s.current) (no panel)", dimmed: !s.device.connected)
    } else {
        panel.show(state: "", caption: "offline", dimmed: true)
    }
}

/// Draw the digital Divoom to a PNG without opening the menu. Used by `--snapshot` (CI screenshots).
func snapshotPanel(_ panel: PanelView, to path: String) -> Bool {
    guard let rep = panel.bitmapImageRepForCachingDisplay(in: panel.bounds) else { return false }
    panel.cacheDisplay(in: panel.bounds, to: rep)
    guard let png = rep.representation(using: .png, properties: [:]) else { return false }
    return (try? png.write(to: URL(fileURLWithPath: path))) != nil
}

/// An on/off switch drawn by hand. The system NSSwitch only takes the accent colour while its window
/// is key, and a menu bar app's menu never is, so in the menu it stayed grey when switched on.
final class AccentSwitch: NSView {
    static let size = NSSize(width: 32, height: 19)
    var isOn = false { didSet { needsDisplay = true } }
    var isEnabled = true { didSet { needsDisplay = true } }

    override var intrinsicContentSize: NSSize { AccentSwitch.size }

    override func draw(_ dirtyRect: NSRect) {
        let track = NSRect(origin: .zero, size: AccentSwitch.size).insetBy(dx: 0.5, dy: 0.5)
        let alpha: CGFloat = isEnabled ? 1 : 0.4
        let fill = isOn ? NSColor.controlAccentColor : NSColor.secondaryLabelColor
        fill.withAlphaComponent((isOn ? 1 : 0.3) * alpha).setFill()
        let radius = track.height / 2
        NSBezierPath(roundedRect: track, xRadius: radius, yRadius: radius).fill()
        let d = track.height - 4
        let knob = NSRect(x: isOn ? track.maxX - d - 2 : track.minX + 2, y: track.minY + 2, width: d, height: d)
        NSGraphicsContext.saveGraphicsState()
        let shadow = NSShadow()
        shadow.shadowColor = NSColor.black.withAlphaComponent(0.25 * alpha)
        shadow.shadowBlurRadius = 1.5
        shadow.shadowOffset = NSSize(width: 0, height: -0.5)
        shadow.set()
        NSColor.white.withAlphaComponent(isEnabled ? 1 : 0.7).setFill()
        NSBezierPath(ovalIn: knob).fill()
        NSGraphicsContext.restoreGraphicsState()
    }
}

/// A menu row with a label and an on/off switch. A click anywhere on the row flips it, and the menu
/// stays open, so the change shows straight away.
final class SwitchRow: NSView {
    let toggle = AccentSwitch()
    private let label: NSTextField
    var onChange: ((Bool) -> Void)?

    init(title: String) {
        label = NSTextField(labelWithString: title)
        super.init(frame: NSRect(x: 0, y: 0, width: 220, height: 30))
        autoresizingMask = [.width]
        label.font = NSFont.menuFont(ofSize: 0)
        label.textColor = .labelColor
        label.translatesAutoresizingMaskIntoConstraints = false
        toggle.translatesAutoresizingMaskIntoConstraints = false
        addSubview(label)
        addSubview(toggle)
        NSLayoutConstraint.activate([
            label.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 14),
            label.centerYAnchor.constraint(equalTo: centerYAnchor),
            toggle.leadingAnchor.constraint(greaterThanOrEqualTo: label.trailingAnchor, constant: 12),
            toggle.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -14),
            toggle.centerYAnchor.constraint(equalTo: centerYAnchor),
            toggle.widthAnchor.constraint(equalToConstant: AccentSwitch.size.width),
            toggle.heightAnchor.constraint(equalToConstant: AccentSwitch.size.height),
        ])
        setAccessibilityElement(true)
        setAccessibilityRole(.checkBox)
        setAccessibilityLabel(title)
    }

    required init?(coder: NSCoder) { fatalError("not used") }

    var isOn: Bool {
        get { toggle.isOn }
        set {
            toggle.isOn = newValue
            setAccessibilityValue(newValue)
        }
    }

    var isEnabled: Bool {
        get { toggle.isEnabled }
        set {
            toggle.isEnabled = newValue
            label.textColor = newValue ? .labelColor : .disabledControlTextColor
        }
    }

    override func accessibilityPerformPress() -> Bool {
        flip()
        return true
    }

    private func flip() {
        guard isEnabled else { return }
        isOn.toggle()
        onChange?(isOn)
    }

    /// Take the press, so the click lands here (and the menu stays open) rather than going up the chain.
    override func mouseDown(with event: NSEvent) {}

    override func mouseUp(with event: NSEvent) {
        guard bounds.contains(convert(event.locationInWindow, from: nil)) else { return }
        flip()
    }
}

/// Draw a view to a PNG (CI checks what it looks like without opening a menu).
func snapshotView(_ view: NSView, to path: String) -> Bool {
    view.layoutSubtreeIfNeeded()
    guard let rep = view.bitmapImageRepForCachingDisplay(in: view.bounds) else { return false }
    view.cacheDisplay(in: view.bounds, to: rep)
    guard let png = rep.representation(using: .png, properties: [:]) else { return false }
    return (try? png.write(to: URL(fileURLWithPath: path))) != nil
}

// MARK: - App

final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private var statusItem: NSStatusItem!
    private var timer: Timer?
    private var openTimer: Timer?
    private let panel = PanelView()
    private var fetchingAnims = false
    private var animsUptime = Int.max
    /// The theme the loaded sprites were drawn with ("" for none): a different one means reload them.
    private var animsTheme: String?
    private var lastState: DaemonState?
    private var reachable = false

    private let connectionItem = NSMenuItem(title: "Connecting…", action: nil, keyEquivalent: "")
    private let showingItem = NSMenuItem(title: "", action: nil, keyEquivalent: "")
    private let transportItem = NSMenuItem(title: "", action: nil, keyEquivalent: "")
    private let sessionsItem = NSMenuItem(title: "", action: nil, keyEquivalent: "")
    private let versionItem = NSMenuItem(title: "", action: nil, keyEquivalent: "")
    private let updateItem = NSMenuItem(title: "", action: nil, keyEquivalent: "")
    private let installUpdateItem = NSMenuItem(title: "Install Update…", action: #selector(installUpdate), keyEquivalent: "u")
    private let checkUpdatesItem = NSMenuItem(title: "Check for Updates…", action: #selector(checkForUpdates), keyEquivalent: "")
    private let forceMenu = NSMenu()
    private let releaseItem = NSMenuItem(title: "Release (follow hooks)", action: #selector(releaseForce), keyEquivalent: "")
    /// Seasonal art in place of the standard idle view: an on/off switch.
    private let themesItem = NSMenuItem()
    private let themesRow = SwitchRow(title: "Enable Themes")
    /// What the switch was flipped to, until the daemon reports it (so a poll in flight cannot flip it back).
    private var themesWanted: Bool?
    /// Choose Themes: tick the ones you want shown in their season (some celebrate Easter, some Eid, some neither).
    private let chooseThemesItem = NSMenuItem(title: "Choose Themes", action: nil, keyEquivalent: "")
    private let chooseThemesMenu = NSMenu()
    /// What the submenu was last built from, so it is rebuilt only when that changes.
    private var chooseThemesShown: [String] = []
    /// The executable was replaced at this identity; relaunch once it has stayed the same for a moment.
    private var replacedBy: String?
    /// A one-off update line ("Checking…", "Update installed…"), shown until the menu has been seen with it.
    private var updateNote: String?
    private var updateNoteSeen = false
    private var checkingUpdates = false
    /// scripts/update.sh while it runs (it restarts the daemon, and usually this app, at the end).
    private var installing: Process?
    /// Where this run's output starts in update.log, so the menu can show its latest step.
    private var installLogOffset: UInt64 = 0
    private var supervisor: DaemonSupervisor?
    private var pulseOn = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        // Host the daemon when install-launchd configured one (and we were not told to stay a pure UI).
        if !CommandLine.arguments.contains("--no-daemon"),
           let sup = DaemonSupervisor(configURL: supportDir.appendingPathComponent("daemon.json")) {
            supervisor = sup
            sup.start()
        }
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        statusItem.button?.image = clawdIcon(dimmed: true)
        statusItem.button?.imagePosition = .imageLeading
        statusItem.button?.title = " …"
        statusItem.menu = buildMenu()
        refresh()
        timer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in self?.refresh() }
        // `--open-menu`: click our own icon shortly after launch (CI uses it to exercise the open menu).
        if CommandLine.arguments.contains("--open-menu") {
            Timer.scheduledTimer(withTimeInterval: 3, repeats: false) { [weak self] _ in
                self?.statusItem.button?.performClick(nil)
            }
        }
    }

    private func buildMenu() -> NSMenu {
        let menu = NSMenu()
        menu.delegate = self
        let panelItem = NSMenuItem()
        panelItem.view = panel
        menu.addItem(panelItem)
        menu.addItem(.separator())
        for item in [connectionItem, showingItem, transportItem, sessionsItem, versionItem, updateItem] {
            item.isEnabled = false
            menu.addItem(item)
        }
        updateItem.isHidden = true
        installUpdateItem.target = self
        installUpdateItem.isHidden = true
        menu.addItem(installUpdateItem)
        checkUpdatesItem.target = self
        menu.addItem(checkUpdatesItem)
        menu.addItem(.separator())

        let open = NSMenuItem(title: "Open Previewer", action: #selector(openPreviewer), keyEquivalent: "o")
        open.target = self
        menu.addItem(open)

        // A state picked here is held until released (or picked again), whatever the hooks say.
        let force = NSMenuItem(title: "Force State", action: nil, keyEquivalent: "")
        releaseItem.target = self
        forceMenu.addItem(releaseItem)
        forceMenu.addItem(.separator())
        for s in allStates {
            let it = NSMenuItem(title: s, action: #selector(forceState(_:)), keyEquivalent: "")
            it.target = self
            it.representedObject = s
            forceMenu.addItem(it)
        }
        force.submenu = forceMenu
        menu.addItem(force)

        themesRow.onChange = { [weak self] on in self?.setThemes(on) }
        themesItem.view = themesRow
        menu.addItem(themesItem)
        chooseThemesItem.submenu = chooseThemesMenu
        chooseThemesItem.isHidden = true
        menu.addItem(chooseThemesItem)

        let restart = NSMenuItem(title: "Restart Daemon", action: #selector(restartDaemon), keyEquivalent: "r")
        restart.target = self
        menu.addItem(restart)

        let logs = NSMenuItem(title: "Show Logs", action: #selector(showLogs), keyEquivalent: "l")
        logs.target = self
        menu.addItem(logs)

        menu.addItem(.separator())
        let quit = NSMenuItem(title: "Quit Clawdbox", action: #selector(quitApp), keyEquivalent: "q")
        quit.target = self
        menu.addItem(quit)
        return menu
    }

    func applicationWillTerminate(_ notification: Notification) {
        supervisor?.stop()
    }

    /// Under launchd, quitting would just get us relaunched; unload the agent first so
    /// "Quit" means "until next login" (the installer or launchctl bootstrap brings it back).
    @objc private func quitApp() {
        supervisor?.stop()
        if supervisor != nil {
            let task = Process()
            task.executableURL = URL(fileURLWithPath: "/bin/launchctl")
            task.arguments = ["bootout", "gui/\(getuid())/\(launchdLabel)"]
            try? task.run()
        }
        NSApp.terminate(nil)
    }

    // MARK: menu open/close: the digital Divoom animates, and follows the daemon closely, only while visible

    func menuWillOpen(_ menu: NSMenu) {
        logPanel("menu opened")
        if updateNote != nil && !checkingUpdates { updateNoteSeen = true }
        panel.play()
        refresh()
        let t = Timer(timeInterval: 0.5, repeats: true) { [weak self] _ in self?.refresh() }
        RunLoop.main.add(t, forMode: .common)  // the 2 s timer does not fire while the menu tracks events
        openTimer = t
    }

    func menuDidClose(_ menu: NSMenu) {
        openTimer?.invalidate()
        openTimer = nil
        panel.pause()
        if updateNoteSeen {
            updateNote = nil
            updateNoteSeen = false
        }
    }

    /// Load the sprites once, and again after the daemon restarts (they may have been rebuilt)
    /// or switches theme (the idle loop is different).
    private func loadAnimsIfNeeded(uptime: Int, theme: String) {
        guard !fetchingAnims, panel.anims.isEmpty || uptime < animsUptime || theme != animsTheme else { return }
        fetchingAnims = true
        var request = URLRequest(url: daemonBase.appendingPathComponent("anims"))
        request.timeoutInterval = 3
        URLSession.shared.dataTask(with: request) { [weak self] data, _, error in
            let anims = error == nil ? decodeAnims(data ?? Data()) : [:]
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.fetchingAnims = false
                if !anims.isEmpty {
                    self.panel.anims = anims
                    self.animsTheme = theme
                }
            }
        }.resume()
    }

    // MARK: polling

    private func refresh() {
        checkReplaced()
        var request = URLRequest(url: daemonBase.appendingPathComponent("state"))
        request.timeoutInterval = 1.5
        URLSession.shared.dataTask(with: request) { [weak self] data, _, error in
            DispatchQueue.main.async {
                guard let self = self else { return }
                if let data = data, error == nil, let state = try? JSONDecoder().decode(DaemonState.self, from: data) {
                    self.reachable = true
                    self.lastState = state
                    self.noticeVersion(state)
                    self.loadAnimsIfNeeded(uptime: state.uptimeSec, theme: state.themes?.theme ?? "")
                    self.animsUptime = state.uptimeSec
                } else {
                    self.reachable = false
                }
                self.render()
            }
        }.resume()
    }

    private func render() {
        let r: Rendering
        if reachable, let s = lastState { r = Rendering(s) } else { r = Rendering.offline() }
        // while connecting, the icon pulses: bright and dim on alternate refreshes (every 2 s)
        pulseOn = r.connecting && !pulseOn
        statusItem.button?.image = clawdIcon(dimmed: r.dimmed && !pulseOn)
        statusItem.button?.title = installing != nil ? " updating…" : r.title
        configure(panel, state: reachable ? lastState : nil)
        connectionItem.title = r.connection
        showingItem.title = r.showing
        transportItem.title = r.transport
        sessionsItem.title = r.sessions
        versionItem.title = r.version ?? ""
        versionItem.isHidden = r.version == nil
        if installing != nil {
            updateItem.title = "Installing update: \(updateRunSteps().last ?? "starting")…"
            updateItem.isHidden = false
            installUpdateItem.isHidden = true
        } else {
            let updateLine = r.update ?? updateNote
            updateItem.title = updateLine ?? ""
            updateItem.isHidden = updateLine == nil
            installUpdateItem.isHidden = r.update == nil || installedCheckout() == nil
        }
        checkUpdatesItem.isEnabled = installing == nil && !checkingUpdates

        // Force State: tick the held state; Release only when something is forced.
        let forced = reachable ? lastState?.forced : nil
        let held = reachable && lastState?.held == true
        for item in forceMenu.items {
            guard let s = item.representedObject as? String else { continue }
            item.state = held && s == forced ? .on : .off
        }
        releaseItem.title = forced.map { "Release \($0) (follow hooks)" } ?? "Release (follow hooks)"
        releaseItem.isHidden = forced == nil
        forceMenu.items.first(where: { $0.isSeparatorItem })?.isHidden = forced == nil

        // Enable Themes: the switch follows the daemon; off and greyed out while it is away (or too old).
        let themes = reachable ? lastState?.themes : nil
        if let wanted = themesWanted, themes?.enabled == wanted || themes == nil { themesWanted = nil }
        themesRow.isOn = themesWanted ?? (themes?.enabled == true)
        themesRow.isEnabled = themes != nil
        themesRow.toolTip = "Seasonal art, picked by date, in place of the standard idle view (\(themes?.label ?? "Christmas"))"

        // Choose Themes: one ticked item per theme, with its next dates; hidden for daemons too old to send them.
        let list = themes?.list ?? []
        chooseThemesItem.isHidden = list.isEmpty
        let shown = list.map { "\($0.name):\($0.on):\($0.from ?? ""):\($0.to ?? "")" }
        if shown != chooseThemesShown {
            chooseThemesShown = shown
            chooseThemesMenu.removeAllItems()
            let note = NSMenuItem(title: "Shown in their season while themes are on", action: nil, keyEquivalent: "")
            note.isEnabled = false
            chooseThemesMenu.addItem(note)
            chooseThemesMenu.addItem(.separator())
            for t in list {
                let it = NSMenuItem(title: themeTitle(t), action: #selector(toggleTheme(_:)), keyEquivalent: "")
                it.target = self
                it.representedObject = t.name
                it.state = t.on ? .on : .off
                chooseThemesMenu.addItem(it)
            }
            if list.contains(where: { $0.name == "birthday" }) {
                chooseThemesMenu.addItem(.separator())
                let set = NSMenuItem(title: "Set Birthday…", action: #selector(setBirthday), keyEquivalent: "")
                set.target = self
                chooseThemesMenu.addItem(set)
            }
        }
    }

    private static let isoDay: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()
    private static let shortDay: DateFormatter = {
        let f = DateFormatter()
        f.setLocalizedDateFormatFromTemplate("d MMM")
        return f
    }()

    /// "Easter (26 Mar – 29 Mar)", or just the name when it is not in the next year.
    private func themeTitle(_ t: DaemonState.Themes.Entry) -> String {
        if t.name == "birthday" && t.from == nil { return "\(t.label) (no date set)" }
        guard let a = t.from.flatMap({ AppDelegate.isoDay.date(from: $0) }),
              let b = t.to.flatMap({ AppDelegate.isoDay.date(from: $0) }) else { return t.label }
        let from = AppDelegate.shortDay.string(from: a)
        let to = AppDelegate.shortDay.string(from: b)
        return "\(t.label) (\(from == to ? from : "\(from) – \(to)"))"
    }

    // MARK: actions

    @objc private func openPreviewer() {
        NSWorkspace.shared.open(daemonBase)
    }

    /// Hold the picked state on the panel until released; picking the held state again releases it.
    @objc private func forceState(_ sender: NSMenuItem) {
        guard let state = sender.representedObject as? String else { return }
        if sender.state == .on {
            releaseForce()
            return
        }
        var url = URLComponents(url: daemonBase.appendingPathComponent("show/\(state)"), resolvingAgainstBaseURL: false)!
        url.queryItems = [URLQueryItem(name: "hold", value: "1")]
        post(url.url!)
    }

    /// Turn seasonal themes on or off; the daemon remembers the choice across restarts and updates.
    private func setThemes(_ on: Bool) {
        // nothing to tell while the daemon is away, or too old to know themes
        guard reachable, lastState?.themes != nil else {
            render()
            return
        }
        themesWanted = on
        var url = URLComponents(url: daemonBase.appendingPathComponent("themes"), resolvingAgainstBaseURL: false)!
        url.queryItems = [URLQueryItem(name: "enabled", value: on ? "1" : "0")]
        post(url.url!)
    }

    /// Want or skip one theme; the daemon remembers it, and the calendar passes over skipped ones.
    @objc private func toggleTheme(_ sender: NSMenuItem) {
        guard reachable, let name = sender.representedObject as? String else { return }
        let want = sender.state != .on
        sender.state = want ? .on : .off
        var url = URLComponents(url: daemonBase.appendingPathComponent("themes"), resolvingAgainstBaseURL: false)!
        url.queryItems = [URLQueryItem(name: "theme", value: name), URLQueryItem(name: "on", value: want ? "1" : "0")]
        post(url.url!)
        // rebuild from what the daemon reports next, so a request that fails puts the tick back
        chooseThemesShown = []
    }

    /// Ask for the user's birthday (the year is ignored) and tell the daemon; Remove forgets it.
    @objc private func setBirthday() {
        guard reachable else { return }
        let current = lastState?.themes?.birthday
        let picker = NSDatePicker(frame: NSRect(x: 0, y: 0, width: 140, height: 24))
        picker.datePickerStyle = .textFieldAndStepper
        picker.datePickerElements = .yearMonthDay
        picker.dateValue = birthdayDate(current) ?? Date()
        let a = NSAlert()
        a.messageText = "Your birthday"
        a.informativeText = "Clawd celebrates with a cake on the day. Only the day and month are kept."
        a.accessoryView = picker
        a.addButton(withTitle: "Save")
        a.addButton(withTitle: "Cancel")
        if current != nil { a.addButton(withTitle: "Remove") }
        NSApp.activate(ignoringOtherApps: true)  // a menu bar app is never frontmost on its own
        let answer = a.runModal()
        let value: String
        if answer == .alertFirstButtonReturn {
            let c = Calendar.current.dateComponents([.month, .day], from: picker.dateValue)
            value = String(format: "%02d-%02d", c.month ?? 1, c.day ?? 1)
        } else if answer == .alertThirdButtonReturn {
            value = "none"
        } else {
            return
        }
        var url = URLComponents(url: daemonBase.appendingPathComponent("themes"), resolvingAgainstBaseURL: false)!
        url.queryItems = [URLQueryItem(name: "birthday", value: value)]
        post(url.url!)
    }

    /// "MM-DD" as a date for the picker, in a leap year so that 29 February stays 29 February.
    private func birthdayDate(_ md: String?) -> Date? {
        guard let parts = md?.split(separator: "-").compactMap({ Int($0) }), parts.count == 2 else { return nil }
        var c = DateComponents()
        c.year = 2024
        c.month = parts[0]
        c.day = parts[1]
        return Calendar.current.date(from: c)
    }

    /// Let the hooks drive the panel again.
    @objc private func releaseForce() {
        post(daemonBase.appendingPathComponent("release"))
    }

    private func post(_ url: URL) {
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.timeoutInterval = 2
        URLSession.shared.dataTask(with: request) { [weak self] _, _, _ in
            DispatchQueue.main.async { self?.refresh() }
        }.resume()
    }

    /// Ask the daemon to look for a newer release now instead of at its next 6-hourly check,
    /// and say what it found in a dialog (the menu has closed by the time the answer arrives).
    @objc private func checkForUpdates() {
        guard !checkingUpdates, installing == nil else { return }
        checkingUpdates = true
        updateNote = "Checking for updates…"
        updateNoteSeen = false
        render()
        var request = URLRequest(url: daemonBase.appendingPathComponent("update-check"))
        request.httpMethod = "POST"
        request.timeoutInterval = 120  // ls-remote plus a shallow fetch
        URLSession.shared.dataTask(with: request) { [weak self] data, _, error in
            let info = error == nil ? data.flatMap { try? JSONDecoder().decode(DaemonState.Update.self, from: $0) } : nil
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.checkingUpdates = false
                self.updateNote = nil
                self.refresh()
                guard let info = info else {
                    self.alert("Couldn't check for updates",
                               error?.localizedDescription ?? "The daemon is not running. Use Restart Daemon, then try again.")
                    return
                }
                if info.updateAvailable {
                    self.offerUpdate(info)
                } else if let err = info.error {
                    self.alert("Couldn't check for updates", err)
                } else {
                    self.alert("Clawdbox is up to date", "You have \(info.version), the newest release.")
                }
            }
        }.resume()
    }

    private func offerUpdate(_ info: DaemonState.Update) {
        let title = "Clawdbox \(newestRelease(info)) is available"
        guard installedCheckout() != nil else {
            alert(title, "You have \(info.version). This install is not a git checkout set up by install-launchd, "
                + "so update it from Terminal with: clawdbox update")
            return
        }
        let answer = alert(title, "You have \(info.version). Installing takes about a minute; Clawdbox restarts "
                           + "when it is done and tells you the new version.", buttons: ["Install Now", "Later"])
        if answer == .alertFirstButtonReturn { installUpdate() }
    }

    @discardableResult
    private func alert(_ title: String, _ text: String, buttons: [String] = ["OK"]) -> NSApplication.ModalResponse {
        let a = NSAlert()
        a.messageText = title
        a.informativeText = text
        for b in buttons { a.addButton(withTitle: b) }
        NSApp.activate(ignoringOtherApps: true)  // a menu bar app is never frontmost on its own
        return a.runModal()
    }

    /// When the daemon comes back on a new version after Install Update…, say so in a dialog.
    /// Updates the background updater installs are not announced; the version line shows them.
    private func noticeVersion(_ state: DaemonState) {
        guard let version = state.update?.version else { return }
        let defaults = UserDefaults.standard
        let previous = defaults.string(forKey: "lastSeenVersion")
        defaults.set(version, forKey: "lastSeenVersion")
        let requestedAt = defaults.double(forKey: "updateRequestedAt")
        let requested = requestedAt > 0 && Date().timeIntervalSince1970 - requestedAt < 15 * 60
        if requestedAt > 0 && !requested { defaults.removeObject(forKey: "updateRequestedAt") }
        guard let was = previous, was != version, requested else { return }
        defaults.removeObject(forKey: "updateRequestedAt")
        installing = nil
        let answer = alert("Clawdbox updated to \(version)", "You were on \(was).", buttons: ["OK", "What's New"])
        if answer == .alertSecondButtonReturn,
           let url = URL(string: "https://github.com/edmerrett/clawdbox/releases/tag/v\(version)") {
            NSWorkspace.shared.open(url)
        }
    }

    @objc private func restartDaemon() {
        if let sup = supervisor {
            sup.restart()
            return
        }
        // not hosting the daemon ourselves: ask launchd (older wrapper-bundle installs)
        let task = Process()
        task.executableURL = URL(fileURLWithPath: "/bin/launchctl")
        task.arguments = ["kickstart", "-k", "gui/\(getuid())/\(launchdLabel)"]
        try? task.run()
    }

    /// Runs scripts/update.sh in the installed checkout (located via our own launchd plist,
    /// never via the daemon). It updates to the newest release, rebuilds, restarts the
    /// daemon and relaunches this app if the menu bar sources changed. Progress shows in the
    /// menu and the status item; noticeVersion reports the new version once it is running.
    @objc private func installUpdate() {
        guard installing == nil, let root = installedCheckout() else { return }
        let task = Process()
        task.executableURL = URL(fileURLWithPath: "/bin/bash")
        task.arguments = [root.appendingPathComponent("scripts/update.sh").path]
        try? FileManager.default.createDirectory(at: logsDir, withIntermediateDirectories: true)
        if !FileManager.default.fileExists(atPath: updateLog.path) {
            FileManager.default.createFile(atPath: updateLog.path, contents: nil)
        }
        if let handle = try? FileHandle(forWritingTo: updateLog) {
            installLogOffset = handle.seekToEndOfFile()
            task.standardOutput = handle
            task.standardError = handle
        }
        task.terminationHandler = { [weak self] t in
            DispatchQueue.main.async { self?.installFinished(t.terminationStatus) }
        }
        // survives this app being restarted by the update, so the result can still be reported
        UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: "updateRequestedAt")
        do {
            try task.run()
            installing = task
        } catch {
            UserDefaults.standard.removeObject(forKey: "updateRequestedAt")
            alert("Couldn't start the update", error.localizedDescription)
        }
        render()
    }

    /// The steps scripts/update.sh has reported in this run ("[clawdbox update <time>] <step>" lines).
    private func updateRunSteps() -> [String] {
        guard let handle = try? FileHandle(forReadingFrom: updateLog) else { return [] }
        defer { try? handle.close() }
        handle.seek(toFileOffset: installLogOffset)
        let text = String(decoding: handle.readDataToEndOfFile(), as: UTF8.self)
        return text.split(separator: "\n").compactMap { line -> String? in
            guard line.hasPrefix("[clawdbox update "), let end = line.firstIndex(of: "]") else { return nil }
            return line[line.index(after: end)...].trimmingCharacters(in: .whitespaces)
        }
    }

    /// An update (or menubar/install.sh) replaced this app's bundle: start the new build. Waits until
    /// the new executable has looked the same on two polls (the copy is finished), until no update is
    /// running (installFinished relaunches then), and until the menu is closed.
    private func checkReplaced() {
        guard let launched = launchedExecutable, let now = executableIdentity(), now != launched else {
            replacedBy = nil
            return
        }
        defer { replacedBy = now }
        guard replacedBy == now, installing == nil, openTimer == nil,
              FileManager.default.fileExists(atPath: Bundle.main.bundleURL.appendingPathComponent("Contents/Info.plist").path)
        else { return }
        relaunchSelf()
    }

    /// Reached when the update did not restart this app: it found nothing to install, failed,
    /// or installed without restarting us (the daemon is restarted here so the new build runs).
    private func installFinished(_ status: Int32) {
        guard installing != nil else { return }
        installing = nil
        let last = updateRunSteps().last
        // The checkout is current but the daemon still reports an older version: it was never
        // restarted onto the new build (e.g. a previous update could not restart it). Restart it now.
        let running = lastState?.update?.version
        let installed = installedCheckout().flatMap { root -> String? in
            guard let data = try? Data(contentsOf: root.appendingPathComponent("package.json")),
                  let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
            return json["version"] as? String
        }
        let stale = running != nil && installed != nil && running != installed
        if status == 0, let line = last, line.hasPrefix("already up to date"), !stale {
            UserDefaults.standard.removeObject(forKey: "updateRequestedAt")
            render()
            post(daemonBase.appendingPathComponent("update-check"))  // drop the stale "update available"
            alert("Nothing to install", "The installed build is already the newest release (\(line)).")
            return
        }
        if status == 0, let now = executableIdentity(), now != launchedExecutable {
            // the update rebuilt this app but did not restart it: run the new build (it starts the new daemon)
            relaunchSelf()
            return
        }
        if status == 0 {
            updateNote = "Update installed; restarting the daemon…"
            updateNoteSeen = false
            supervisor?.restart()
        } else {
            UserDefaults.standard.removeObject(forKey: "updateRequestedAt")
            let why = last.map { "The update stopped at: \($0)." } ?? "The update log says why."
            let answer = alert("Update failed", "Clawdbox stays on the version it had. \(why)",
                               buttons: ["Open Update Log", "OK"])
            if answer == .alertFirstButtonReturn { NSWorkspace.shared.open(updateLog) }
        }
        render()
    }

    @objc private func showLogs() {
        NSWorkspace.shared.open(logsDir.appendingPathComponent("clawdbox.log"))
    }
}

// `Clawdbox --snapshot-switch <file> [off]`: draw the Enable Themes row to a PNG and exit (CI checks its colour).
if let i = CommandLine.arguments.firstIndex(of: "--snapshot-switch"), i + 1 < CommandLine.arguments.count {
    _ = NSApplication.shared
    let row = SwitchRow(title: "Enable Themes")
    row.frame = NSRect(x: 0, y: 0, width: 240, height: 30)
    row.isOn = !CommandLine.arguments.contains("off")
    let path = CommandLine.arguments[i + 1]
    let ok = snapshotView(row, to: path)
    print("switch snapshot (\(row.isOn ? "on" : "off")): \(ok ? path : "failed")")
    exit(ok ? 0 : 1)
}

// `Clawdbox --check`: print what the menu bar would show and exit (used by CI and for debugging).
if CommandLine.arguments.contains("--check") {
    switch fetchStateSync() {
    case .success(let state):
        let r = Rendering(state)
        print("title:\(r.title)")
        print("connected: \(state.device.connected)")
        print("state: \(state.current)")
        print("transport: \(state.transport ?? "-")")
        print(r.connection)
        print(r.showing)
        print(r.sessions)
        if let v = r.version { print(v) }
        if let u = r.update { print(u) }
        if let t = state.themes { print("themes: \(t.enabled ? "on (\(t.theme ?? "?"))" : "off")") }
        // The digital Divoom: the sprites it plays, and optionally a PNG of it (`--snapshot <file>`).
        var anims: [String: [PanelFrame]] = [:]
        if case .success(let data) = fetchSync("anims") { anims = decodeAnims(data) }
        print("anims: \(anims.count) (\(state.current): \(anims[state.current]?.count ?? 0) frames)")
        if let i = CommandLine.arguments.firstIndex(of: "--snapshot"), i + 1 < CommandLine.arguments.count {
            _ = NSApplication.shared
            let panel = PanelView()
            panel.anims = anims
            configure(panel, state: state)
            let path = CommandLine.arguments[i + 1]
            print("snapshot: \(snapshotPanel(panel, to: path) ? path : "failed")")
        }
        exit(0)
    case .failure(let error):
        let r = Rendering.offline()
        print("title:\(r.title)")
        print("error: \(error.localizedDescription)")
        exit(1)
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.accessory)
// launchctl kickstart -k sends SIGTERM; terminate through AppKit so applicationWillTerminate stops the daemon child.
signal(SIGTERM, SIG_IGN)
let termSource = DispatchSource.makeSignalSource(signal: SIGTERM, queue: .main)
termSource.setEventHandler { NSApp.terminate(nil) }
termSource.resume()
app.run()
