import AppKit
import Carbon

final class EarfulTray: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private var statusItem: NSStatusItem!
    private var menu: NSMenu!
    private var watchItem: NSMenuItem!
    private var hotKeyRef: EventHotKeyRef?
    private var hotKeyHandler: EventHandlerRef?
    private var signalSources: [DispatchSourceSignal] = []

    private let env = ProcessInfo.processInfo.environment

    /// Base command that launches earful, JSON-encoded so paths with spaces survive.
    private var earfulCommand: [String] {
        if let raw = env["EARFUL_CMD_JSON"],
           let data = raw.data(using: .utf8),
           let arr = try? JSONSerialization.jsonObject(with: data) as? [String],
           !arr.isEmpty {
            return arr
        }
        return ["earful"]
    }

    private var homeDir: String {
        env["EARFUL_HOME"] ?? (NSHomeDirectory() + "/.earful")
    }

    private var pidFile: String? {
        env["EARFUL_PID_FILE"]
    }

    // MARK: - lifecycle

    func applicationDidFinishLaunching(_ notification: Notification) {
        writePidFile()
        installSignalHandlers()
        setupStatusItem()
        setupMenu()
        registerHotKey()
    }

    func applicationWillTerminate(_ notification: Notification) {
        removePidFile()
        if let ref = hotKeyRef {
            UnregisterEventHotKey(ref)
        }
        if let handler = hotKeyHandler {
            RemoveEventHandler(handler)
        }
    }

    private func setupStatusItem() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        guard let button = statusItem.button else { return }
        if let image = NSImage(systemSymbolName: "headphones", accessibilityDescription: "Earful") {
            image.isTemplate = true
            button.image = image
        } else {
            button.title = "Earful"
        }
        button.toolTip = "Earful — 把 AI 的回答讲给你听（⌥⇧S 讲解剪贴板）"
    }

    private func setupMenu() {
        menu = NSMenu()
        menu.delegate = self
        menu.autoenablesItems = false
        addMenuItem("讲解剪贴板   ⌥⇧S", #selector(speakClipboard))
        menu.addItem(.separator())
        addMenuItem("暂停 / 继续", #selector(togglePause))
        addMenuItem("下一句", #selector(skip))
        addMenuItem("停止", #selector(stop))
        addMenuItem("再听一遍", #selector(replay))
        menu.addItem(.separator())
        addMenuItem("打开字幕面板", #selector(openHud))
        addMenuItem("打开设置…", #selector(openSetup))
        watchItem = addMenuItem("自动讲解复制的回答", #selector(toggleWatch))
        watchItem.state = readWatchEnabled() ? .on : .off
        menu.addItem(.separator())
        addMenuItem("退出 Earful 菜单栏", #selector(quit))
        statusItem.menu = menu
    }

    @discardableResult
    private func addMenuItem(_ title: String, _ action: Selector) -> NSMenuItem {
        let item = NSMenuItem(title: title, action: action, keyEquivalent: "")
        item.target = self
        menu.addItem(item)
        return item
    }

    func menuWillOpen(_ menu: NSMenu) {
        watchItem.state = readWatchEnabled() ? .on : .off
    }

    // MARK: - actions

    @objc private func speakClipboard() {
        runEarful(["--force", "--source", "clipboard"])
    }

    @objc private func togglePause() {
        runEarful(["toggle-pause"])
    }

    @objc private func skip() {
        runEarful(["skip"])
    }

    @objc private func stop() {
        runEarful(["stop"])
    }

    @objc private func replay() {
        runEarful(["replay"])
    }

    @objc private func openHud() {
        runEarful(["hud"])
    }

    @objc private func openSetup() {
        runEarful(["setup"])
    }

    @objc private func toggleWatch() {
        let enabled = !readWatchEnabled()
        runEarful(["config", "set", "clipboard.watch", enabled ? "true" : "false"])
        watchItem.state = enabled ? .on : .off
    }

    @objc private func quit() {
        NSApp.terminate(nil)
    }

    // MARK: - helpers

    private func runEarful(_ extraArgs: [String]) {
        let cmd = earfulCommand
        let process = Process()
        process.executableURL = URL(fileURLWithPath: cmd[0])
        process.arguments = Array(cmd.dropFirst()) + extraArgs
        process.standardOutput = FileHandle.nullDevice
        process.standardError = FileHandle.nullDevice
        process.standardInput = FileHandle.nullDevice
        do {
            try process.run()
        } catch {
            NSLog("earful-tray: failed to run earful: %@", error.localizedDescription)
        }
    }

    private func readWatchEnabled() -> Bool {
        let path = homeDir + "/config.json"
        guard let data = FileManager.default.contents(atPath: path),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let clipboard = obj["clipboard"] as? [String: Any],
              let watch = clipboard["watch"] as? Bool else {
            return false
        }
        return watch
    }

    private func writePidFile() {
        guard let path = pidFile else { return }
        let pid = String(ProcessInfo.processInfo.processIdentifier) + "\n"
        try? pid.write(toFile: path, atomically: true, encoding: .utf8)
    }

    private func removePidFile() {
        guard let path = pidFile else { return }
        try? FileManager.default.removeItem(atPath: path)
    }

    private func installSignalHandlers() {
        for sig in [SIGTERM, SIGINT] {
            signal(sig, SIG_IGN)
            let source = DispatchSource.makeSignalSource(signal: sig, queue: .main)
            source.setEventHandler {
                NSApp.terminate(nil)
            }
            source.resume()
            signalSources.append(source)
        }
    }

    private func registerHotKey() {
        var eventType = EventTypeSpec(
            eventClass: OSType(kEventClassKeyboard),
            eventKind: UInt32(kEventHotKeyPressed)
        )
        let selfPtr = Unmanaged.passUnretained(self).toOpaque()
        InstallEventHandler(
            GetApplicationEventTarget(),
            { (_, event, userData) -> OSStatus in
                guard let event = event, let userData = userData else { return noErr }
                var hotKeyID = EventHotKeyID()
                GetEventParameter(
                    event,
                    EventParamName(kEventParamDirectObject),
                    EventParamType(typeEventHotKeyID),
                    nil,
                    MemoryLayout<EventHotKeyID>.size,
                    nil,
                    &hotKeyID
                )
                if hotKeyID.id == 1 {
                    let delegate = Unmanaged<EarfulTray>.fromOpaque(userData).takeUnretainedValue()
                    DispatchQueue.main.async {
                        delegate.speakClipboard()
                    }
                }
                return noErr
            },
            1,
            &eventType,
            selfPtr,
            &hotKeyHandler
        )

        let modifiers = UInt32(optionKey) | UInt32(shiftKey)
        let hotKeyID = EventHotKeyID(signature: OSType(0x45415246), id: 1) // 'EARF'
        RegisterEventHotKey(
            UInt32(kVK_ANSI_S),
            modifiers,
            hotKeyID,
            GetApplicationEventTarget(),
            0,
            &hotKeyRef
        )
    }
}

let app = NSApplication.shared
let delegate = EarfulTray()
app.delegate = delegate
app.setActivationPolicy(.accessory)
app.run()
