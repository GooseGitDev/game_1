import { initVirtualPad } from './virtualPadClient.js?v=30';

const KEY_BINDINGS = {
    KeyW: 'up', ArrowUp: 'up',
    KeyS: 'down', ArrowDown: 'down',
    KeyA: 'left', ArrowLeft: 'left',
    KeyD: 'right', ArrowRight: 'right',
    ShiftLeft: 'r1', ShiftRight: 'r1', // Sprint
    Space: 'cross',                    // Jump / Primary
    KeyE: 'triangle',                  // Interact
    KeyF: 'square',                    // Use / Equip
    KeyC: 'circle',                    // Crouch / Cancel
    Tab: 'select',
    Escape: 'start'
};

export function createInputState() {
    return {
        // Normalized outputs consumed by the rest of the engine
        moveX: 0,
        moveZ: 0,
        sprint: false,
        buttons: {},
        // Internal raw device buffers
        keyState: {},
        touchLeftStick: { x: 0, y: 0 },
        touchRightStick: { x: 0, y: 0 },
        touchButtons: {}
    };
}

export function initControllerSystem(viewportWrap, gameCanvas, registry) {
    const inp = registry.input;
    initVirtualPad(viewportWrap?.querySelector('#virtualPadLayer'), inp);

    window.addEventListener('keydown', (e) => {
        if (KEY_BINDINGS[e.code]) {
            if (e.code === 'Tab') e.preventDefault();
            inp.keyState[KEY_BINDINGS[e.code]] = true;
        }
    });
    window.addEventListener('keyup', (e) => {
        if (KEY_BINDINGS[e.code]) inp.keyState[KEY_BINDINGS[e.code]] = false;
    });

    // PC Mouse Orbit & Zoom
    let dragging = false;
    gameCanvas.addEventListener('mousedown', () => { dragging = true; });
    window.addEventListener('mouseup', () => { dragging = false; });
    window.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        registry.cameraYaw -= e.movementX * 0.006;
        registry.cameraPitch = Math.max(0.1, Math.min(1.3, registry.cameraPitch + e.movementY * 0.006));
    });
    gameCanvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        registry.cameraDist = Math.max(2.0, Math.min(35.0, registry.cameraDist + e.deltaY * 0.01));
    }, { passive: false });
}

export function pollControllerSystem(registry, dt) {
    const inp = registry.input;
    const deadzone = 0.15;

    // 1. Poll Hardware Gamepad (Standard Mapping)
    let gpMoveX = 0, gpMoveZ = 0, gpLookX = 0, gpLookY = 0;
    const gpBtns = {};
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads && pads[0];
    if (gp) {
        gpMoveX = Math.abs(gp.axes[0]) > deadzone ? gp.axes[0] : 0;
        gpMoveZ = Math.abs(gp.axes[1]) > deadzone ? -gp.axes[1] : 0;
        gpLookX = Math.abs(gp.axes[2]) > deadzone ? gp.axes[2] : 0;
        gpLookY = Math.abs(gp.axes[3]) > deadzone ? gp.axes[3] : 0;

        const map = ['cross', 'circle', 'square', 'triangle', 'l1', 'r1', 'l2', 'r2', 'select', 'start', 'l3', 'r3', 'dpadUp', 'dpadDown', 'dpadLeft', 'dpadRight'];
        map.forEach((name, idx) => { if (gp.buttons[idx]?.pressed) gpBtns[name] = true; });
    }

    // 2. Combine Keyboard + Gamepad + Touch Virtual Pad
    const keyX = (inp.keyState.right ? 1 : 0) - (inp.keyState.left ? 1 : 0);
    const keyZ = (inp.keyState.up ? 1 : 0) - (inp.keyState.down ? 1 : 0);

    inp.moveX = Math.max(-1, Math.min(1, keyX + gpMoveX + inp.touchLeftStick.x));
    inp.moveZ = Math.max(-1, Math.min(1, keyZ + gpMoveZ + inp.touchLeftStick.y));

    // Apply right analog stick (gamepad or touch) to camera orbit
    const lookX = gpLookX + inp.touchRightStick.x;
    const lookY = gpLookY + inp.touchRightStick.y;
    if (lookX !== 0 || lookY !== 0) {
        registry.cameraYaw -= lookX * 2.4 * dt;
        registry.cameraPitch = Math.max(0.1, Math.min(1.3, registry.cameraPitch + lookY * 1.8 * dt));
    }

    // Merge all digital buttons
    const allNames = ['cross', 'circle', 'square', 'triangle', 'l1', 'l2', 'r1', 'r2', 'select', 'start', 'dpadUp', 'dpadDown', 'dpadLeft', 'dpadRight'];
    for (const name of allNames) {
        inp.buttons[name] = Boolean(inp.keyState[name] || gpBtns[name] || inp.touchButtons[name]);
    }
    inp.sprint = Boolean(inp.buttons.r1);
}
