import GameController

/// Game controllers through the GameController framework, delivered to the engine as the
/// key codes the web build reads from the Gamepad API: `Gamepad1A`, `Gamepad1DpadLeft`,
/// `Gamepad2LeftStickUp` and so on, so one action map covers both. The number is the
/// controller's, and the engine takes the code as the plain `GamepadA` as well.
final class BlackironGamepad {
    private weak var runtime: BlackironRuntime?
    /// The controllers by number, from 1; a free number is nil. One keeps its number while connected.
    private var controllers: [GCController?] = []
    /// What each controller holds down, by number.
    private var down: [Int: Set<String>] = [:]
    private let deadzone: Float = 0.5

    init(runtime: BlackironRuntime) {
        self.runtime = runtime
        NotificationCenter.default.addObserver(forName: .GCControllerDidConnect, object: nil, queue: .main) { [weak self] note in
            if let controller = note.object as? GCController { self?.attach(controller) }
        }
        NotificationCenter.default.addObserver(forName: .GCControllerDidDisconnect, object: nil, queue: .main) { [weak self] note in
            if let controller = note.object as? GCController { self?.detach(controller) }
        }
        for controller in GCController.controllers() { attach(controller) }
        GCController.startWirelessControllerDiscovery(completionHandler: nil)
    }

    private func attach(_ controller: GCController) {
        guard let pad = controller.extendedGamepad, !controllers.contains(where: { $0 === controller }) else { return }
        let index = controllers.firstIndex(where: { $0 == nil }) ?? controllers.count
        if index == controllers.count { controllers.append(controller) } else { controllers[index] = controller }
        let number = index + 1
        pad.valueChangedHandler = { [weak self] pad, _ in self?.poll(pad, number) }
        blackironLog("[blackiron] controller \(number): \(controller.vendorName ?? "unknown")")
    }

    private func detach(_ controller: GCController) {
        guard let index = controllers.firstIndex(where: { $0 === controller }) else { return }
        controller.extendedGamepad?.valueChangedHandler = nil
        controllers[index] = nil
        settle(index + 1, [])
    }

    private func poll(_ pad: GCExtendedGamepad, _ number: Int) {
        var now: Set<String> = []
        let buttons: [(GCControllerButtonInput?, String)] = [
            (pad.buttonA, "A"), (pad.buttonB, "B"), (pad.buttonX, "X"), (pad.buttonY, "Y"),
            (pad.leftShoulder, "L1"), (pad.rightShoulder, "R1"), (pad.leftTrigger, "L2"), (pad.rightTrigger, "R2"),
            (pad.buttonOptions, "Select"), (pad.buttonMenu, "Start"), (pad.leftThumbstickButton, "L3"), (pad.rightThumbstickButton, "R3"),
            (pad.dpad.up, "DpadUp"), (pad.dpad.down, "DpadDown"), (pad.dpad.left, "DpadLeft"), (pad.dpad.right, "DpadRight"),
            (pad.buttonHome, "Home"),
        ]
        for (button, name) in buttons {
            guard let button else { continue }
            if button.isPressed || button.value > 0.5 { now.insert("Gamepad\(number)\(name)") }
        }
        stick(pad.leftThumbstick, "\(number)Left", into: &now)
        stick(pad.rightThumbstick, "\(number)Right", into: &now)
        settle(number, now)
    }

    /// Report what changed on one controller.
    private func settle(_ number: Int, _ now: Set<String>) {
        let before = down[number] ?? []
        down[number] = now
        for code in now where !before.contains(code) { runtime?.key(code: code, down: true) }
        for code in before where !now.contains(code) { runtime?.key(code: code, down: false) }
    }

    /// GameController reports y up as positive; the web's Gamepad API and the engine use y down.
    private func stick(_ s: GCControllerDirectionPad, _ side: String, into set: inout Set<String>) {
        let x = s.xAxis.value
        let y = s.yAxis.value
        if x < -deadzone { set.insert("Gamepad\(side)StickLeft") }
        if x > deadzone { set.insert("Gamepad\(side)StickRight") }
        if y > deadzone { set.insert("Gamepad\(side)StickUp") }
        if y < -deadzone { set.insert("Gamepad\(side)StickDown") }
    }
}
