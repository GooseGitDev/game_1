import { initVirtualPad, syncVirtualPadVisuals } from './virtualPadClient.js';

const KEY_BINDINGS = {
    KeyW: 'up', ArrowUp: 'up',
    KeyS: 'down', ArrowDown: 'down',
    KeyA: 'left', ArrowLeft: 'left',
    KeyD: 'right', ArrowRight: 'right',
    ShiftLeft: 'r1', ShiftRight: 'r1',
    Space: 'cross',
    KeyE: 'triangle',
    KeyF: 'square',
    KeyC: 'circle',
    AltLeft: 'l1', AltRight: 'l1', KeyQ: 'l1',
    KeyR: 'l2',
    KeyG: 'r2',
    KeyZ: 'l3',
    KeyV: 'r3',
    Tab: 'select',
    Escape: 'start'
};

const MAX_NECK_YAW = (115 * Math.PI) / 180; // DayZ-style ~115 deg over-the-shoulder neck limit
const MAX_NECK_PITCH = (75 * Math.PI) / 180;

export function createInputState() {
    return {
        moveX: 0, moveZ: 0, sprint: false,
        buttons: {},
        events: { interactTap: false, interactHold: false, dropHold: false, fireTrigger: false, toggleView: false },
        _holdTimers: { triangle: 0, square: 0, firePrev: false, r3Prev: false },
        _holdFired: { triangle: false, square: false },
        keyState: {}, mouseButtons: {},
        touchLeftStick: { x: 0, y: 0 }, touchRightStick: { x: 0, y: 0 }, touchButtons: {}
    };
}

function applyLookDelta(registry, dYaw, dPitch) {
    if (registry.freeLookActive) {
        registry.freeLookYaw = Math.max(-MAX_NECK_YAW, Math.min(MAX_NECK_YAW, registry.freeLookYaw + dYaw));
        registry.freeLookPitch = Math.max(-MAX_NECK_PITCH, Math.min(MAX_NECK_PITCH, registry.freeLookPitch + dPitch));
    } else {
        registry.cameraYaw += dYaw;
        registry.cameraPitch = Math.max(-1.35, Math.min(1.35, registry.cameraPitch + dPitch));
    }
}

// export function initControllerSystem(viewportWrap, gameCanvas, registry) {
//     const inp = registry.input;
//     initVirtualPad(viewportWrap?.querySelector('#virtualPadLayer'), inp);

//     window.addEventListener('keydown', (e) => {
//         if (KEY_BINDINGS[e.code]) {
//             if (e.code === 'Tab' || e.code === 'AltLeft' || e.code === 'AltRight') e.preventDefault();
//             inp.keyState[KEY_BINDINGS[e.code]] = true;
//         }
//     });
//     window.addEventListener('keyup', (e) => {
//         if (KEY_BINDINGS[e.code]) inp.keyState[KEY_BINDINGS[e.code]] = false;
//     });
//     window.addEventListener('blur', () => {
//         inp.keyState.l1 = false;
//     });

//     gameCanvas.addEventListener('mousedown', (e) => {
//         if (document.pointerLockElement !== gameCanvas && gameCanvas.requestPointerLock) {
//             gameCanvas.requestPointerLock();
//             return;
//         }
//         if (e.button === 0) inp.mouseButtons.left = true;
//     });

//     window.addEventListener('mouseup', (e) => {
//         if (e.button === 0) inp.mouseButtons.left = false;
//     });

//     window.addEventListener('mousemove', (e) => {
//         if (document.pointerLockElement !== gameCanvas) return;
//         applyLookDelta(registry, -e.movementX * 0.0025, e.movementY * 0.0025);
//     });

//     gameCanvas.addEventListener('wheel', (e) => {
//         e.preventDefault();
//         registry.cameraDist = Math.max(1.8, Math.min(35.0, registry.cameraDist + e.deltaY * 0.01));
//     }, { passive: false });
// }

export function initControllerSystem(viewportWrap, gameCanvas, registry) {
    const inp = registry.input;
    initVirtualPad(viewportWrap?.querySelector('#virtualPadLayer'), inp);

    window.addEventListener('keydown', (e) => {
        if (KEY_BINDINGS[e.code]) {
            if (e.code === 'Tab' || e.code === 'AltLeft' || e.code === 'AltRight') e.preventDefault();
            inp.keyState[KEY_BINDINGS[e.code]] = true;
        }
    });
    window.addEventListener('keyup', (e) => {
        if (KEY_BINDINGS[e.code]) {
            if (e.code === 'Tab' || e.code === 'AltLeft' || e.code === 'AltRight') e.preventDefault();
            inp.keyState[KEY_BINDINGS[e.code]] = false;
        }
    });
    window.addEventListener('blur', () => {
        inp.keyState.l1 = false;
    });

    gameCanvas.addEventListener('mousedown', (e) => {
        if (document.pointerLockElement !== gameCanvas && gameCanvas.requestPointerLock) {
            gameCanvas.requestPointerLock();
            return;
        }
        if (e.button === 0) inp.mouseButtons.left = true;
    });

    window.addEventListener('mouseup', (e) => {
        if (e.button === 0) inp.mouseButtons.left = false;
    });

    window.addEventListener('mousemove', (e) => {
        if (document.pointerLockElement !== gameCanvas) return;
        applyLookDelta(registry, -e.movementX * 0.0025, e.movementY * 0.0025);
    });

    gameCanvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        registry.cameraDist = Math.max(1.8, Math.min(35.0, registry.cameraDist + e.deltaY * 0.01));
    }, { passive: false });
}

export function pollControllerSystem(registry, dt) {
    const inp = registry.input;
    const deadzone = 0.15;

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

    const allNames = ['cross', 'circle', 'square', 'triangle', 'l1', 'l2', 'r1', 'r2', 'l3', 'r3', 'select', 'start', 'dpadUp', 'dpadDown', 'dpadLeft', 'dpadRight'];
    for (const name of allNames) {
        inp.buttons[name] = Boolean(inp.keyState[name] || gpBtns[name] || inp.touchButtons[name]);
    }
    inp.sprint = Boolean(inp.buttons.r1);

    // DayZ Free-Look (Hold Alt or L1)
    registry.freeLookActive = Boolean(inp.buttons.l1);
    if (!registry.freeLookActive) {
        // Spring neck smoothly back to center when Alt/L1 is released
        const spring = 1.0 - Math.exp(-16.0 * dt);
        registry.freeLookYaw *= (1.0 - spring);
        registry.freeLookPitch *= (1.0 - spring);
        if (Math.abs(registry.freeLookYaw) < 0.002) registry.freeLookYaw = 0;
        if (Math.abs(registry.freeLookPitch) < 0.002) registry.freeLookPitch = 0;
    }

    const keyX = (inp.keyState.right ? 1 : 0) - (inp.keyState.left ? 1 : 0);
    const keyZ = (inp.keyState.up ? 1 : 0) - (inp.keyState.down ? 1 : 0);
    inp.moveX = Math.max(-1, Math.min(1, keyX + gpMoveX + inp.touchLeftStick.x));
    inp.moveZ = Math.max(-1, Math.min(1, keyZ + gpMoveZ + inp.touchLeftStick.y));

    const lookX = gpLookX + inp.touchRightStick.x;
    const lookY = gpLookY + inp.touchRightStick.y;
    if (lookX !== 0 || lookY !== 0) {
        applyLookDelta(registry, -lookX * 2.4 * dt, lookY * 1.8 * dt);
    }

    inp.events.interactTap = false;
    inp.events.interactHold = false;
    inp.events.dropHold = false;

    if (inp.buttons.triangle) {
        inp._holdTimers.triangle += dt;
        if (inp._holdTimers.triangle >= 0.30 && !inp._holdFired.triangle) {
            inp.events.interactHold = true;
            inp._holdFired.triangle = true;
        }
    } else if (inp._holdTimers.triangle > 0) {
        if (!inp._holdFired.triangle) inp.events.interactTap = true;
        inp._holdTimers.triangle = 0;
        inp._holdFired.triangle = false;
    }

    if (inp.buttons.square) {
        inp._holdTimers.square += dt;
        if (inp._holdTimers.square >= 0.30 && !inp._holdFired.square) {
            inp.events.dropHold = true;
            inp._holdFired.square = true;
        }
    } else {
        inp._holdTimers.square = 0;
        inp._holdFired.square = false;
    }

    const fireNow = Boolean(inp.mouseButtons.left || inp.buttons.r2);
    inp.events.fireTrigger = fireNow && !inp._holdFired.firePrev;
    inp._holdFired.firePrev = fireNow;

    const r3Now = Boolean(inp.buttons.r3);
    inp.events.toggleView = r3Now && !inp._holdTimers.r3Prev;
    inp._holdTimers.r3Prev = r3Now;
    if (inp.events.toggleView) {
        registry.firstPerson = !registry.firstPerson;
    }

    syncVirtualPadVisuals(inp.buttons);
}






















// // static/js/app/controllerClient.js (DayZ Tap/Hold Interact, Hold Drop & Fire Triggers)
// import { initVirtualPad, syncVirtualPadVisuals } from './virtualPadClient.js';

// const KEY_BINDINGS = {
//     KeyW: 'up', ArrowUp: 'up',
//     KeyS: 'down', ArrowDown: 'down',
//     KeyA: 'left', ArrowLeft: 'left',
//     KeyD: 'right', ArrowRight: 'right',
//     ShiftLeft: 'r1', ShiftRight: 'r1',
//     Space: 'cross',
//     KeyE: 'triangle',
//     KeyF: 'square',
//     KeyC: 'circle',
//     KeyQ: 'l1',
//     KeyR: 'l2',
//     KeyG: 'r2',
//     KeyZ: 'l3',
//     KeyV: 'r3',
//     Tab: 'select',
//     Escape: 'start'
// };

// export function createInputState() {
//     return {
//         moveX: 0, moveZ: 0, sprint: false,
//         buttons: {},
//         events: { interactTap: false, interactHold: false, dropHold: false, fireTrigger: false, toggleView: false },
//         _holdTimers: { triangle: 0, square: 0, firePrev: false, r3Prev: false },
//         _holdFired: { triangle: false, square: false },
//         keyState: {}, mouseButtons: {},
//         touchLeftStick: { x: 0, y: 0 }, touchRightStick: { x: 0, y: 0 }, touchButtons: {}
//     };
// }

// // export function initControllerSystem(viewportWrap, gameCanvas, registry) {
// //     const inp = registry.input;
// //     initVirtualPad(viewportWrap?.querySelector('#virtualPadLayer'), inp);

// //     window.addEventListener('keydown', (e) => {
// //         if (KEY_BINDINGS[e.code]) {
// //             if (e.code === 'Tab') e.preventDefault();
// //             inp.keyState[KEY_BINDINGS[e.code]] = true;
// //         }
// //     });
// //     window.addEventListener('keyup', (e) => {
// //         if (KEY_BINDINGS[e.code]) inp.keyState[KEY_BINDINGS[e.code]] = false;
// //     });

// //     let dragging = false;
// //     gameCanvas.addEventListener('mousedown', (e) => {
// //         if (e.button === 0) inp.mouseButtons.left = true;
// //         dragging = true;
// //     });
// //     window.addEventListener('mouseup', (e) => {
// //         if (e.button === 0) inp.mouseButtons.left = false;
// //         dragging = false;
// //     });
// //     window.addEventListener('mousemove', (e) => {
// //         if (!dragging) return;
// //         registry.cameraYaw -= e.movementX * 0.006;
// //         // Full vertical range: -1.35 rad (look up) to +1.35 rad (look down)
// //         registry.cameraPitch = Math.max(-1.35, Math.min(1.35, registry.cameraPitch + e.movementY * 0.006));
// //     });
// //     gameCanvas.addEventListener('wheel', (e) => {
// //         e.preventDefault();
// //         registry.cameraDist = Math.max(1.8, Math.min(35.0, registry.cameraDist + e.deltaY * 0.01));
// //     }, { passive: false });
// // }

// export function initControllerSystem(viewportWrap, gameCanvas, registry) {
//     const inp = registry.input;
//     initVirtualPad(viewportWrap?.querySelector('#virtualPadLayer'), inp);

//     window.addEventListener('keydown', (e) => {
//         if (KEY_BINDINGS[e.code]) {
//             if (e.code === 'Tab') e.preventDefault();
//             inp.keyState[KEY_BINDINGS[e.code]] = true;
//         }
//     });
//     window.addEventListener('keyup', (e) => {
//         if (KEY_BINDINGS[e.code]) inp.keyState[KEY_BINDINGS[e.code]] = false;
//     });

//     // PC Pointer Lock: click canvas to lock/hide cursor; move mouse freely to look around
//     gameCanvas.addEventListener('mousedown', (e) => {
//         if (document.pointerLockElement !== gameCanvas && gameCanvas.requestPointerLock) {
//             gameCanvas.requestPointerLock();
//             return; // First click locks cursor without accidentally swinging/firing
//         }
//         if (e.button === 0) inp.mouseButtons.left = true;
//     });

//     window.addEventListener('mouseup', (e) => {
//         if (e.button === 0) inp.mouseButtons.left = false;
//     });

//     window.addEventListener('mousemove', (e) => {
//         if (document.pointerLockElement !== gameCanvas) return;
//         registry.cameraYaw -= e.movementX * 0.0025;
//         registry.cameraPitch = Math.max(-1.35, Math.min(1.35, registry.cameraPitch + e.movementY * 0.0025));
//     });

//     gameCanvas.addEventListener('wheel', (e) => {
//         e.preventDefault();
//         registry.cameraDist = Math.max(1.8, Math.min(35.0, registry.cameraDist + e.deltaY * 0.01));
//     }, { passive: false });
// }

// export function pollControllerSystem(registry, dt) {
//     const inp = registry.input;
//     const deadzone = 0.15;

//     let gpMoveX = 0, gpMoveZ = 0, gpLookX = 0, gpLookY = 0;
//     const gpBtns = {};
//     const pads = navigator.getGamepads ? navigator.getGamepads() : [];
//     const gp = pads && pads[0];
//     if (gp) {
//         gpMoveX = Math.abs(gp.axes[0]) > deadzone ? gp.axes[0] : 0;
//         gpMoveZ = Math.abs(gp.axes[1]) > deadzone ? -gp.axes[1] : 0;
//         gpLookX = Math.abs(gp.axes[2]) > deadzone ? gp.axes[2] : 0;
//         gpLookY = Math.abs(gp.axes[3]) > deadzone ? gp.axes[3] : 0;
//         const map = ['cross', 'circle', 'square', 'triangle', 'l1', 'r1', 'l2', 'r2', 'select', 'start', 'l3', 'r3', 'dpadUp', 'dpadDown', 'dpadLeft', 'dpadRight'];
//         map.forEach((name, idx) => { if (gp.buttons[idx]?.pressed) gpBtns[name] = true; });
//     }

//     const keyX = (inp.keyState.right ? 1 : 0) - (inp.keyState.left ? 1 : 0);
//     const keyZ = (inp.keyState.up ? 1 : 0) - (inp.keyState.down ? 1 : 0);
//     inp.moveX = Math.max(-1, Math.min(1, keyX + gpMoveX + inp.touchLeftStick.x));
//     inp.moveZ = Math.max(-1, Math.min(1, keyZ + gpMoveZ + inp.touchLeftStick.y));

//     const lookX = gpLookX + inp.touchRightStick.x;
//     const lookY = gpLookY + inp.touchRightStick.y;
//     if (lookX !== 0 || lookY !== 0) {
//         registry.cameraYaw -= lookX * 2.4 * dt;
//         // registry.cameraPitch = Math.max(0.05, Math.min(1.3, registry.cameraPitch + lookY * 1.8 * dt));
//         registry.cameraPitch = Math.max(-1.35, Math.min(1.35, registry.cameraPitch + lookY * 1.8 * dt));
//     }

//     const allNames = ['cross', 'circle', 'square', 'triangle', 'l1', 'l2', 'r1', 'r2', 'l3', 'r3', 'select', 'start', 'dpadUp', 'dpadDown', 'dpadLeft', 'dpadRight'];
//     for (const name of allNames) {
//         inp.buttons[name] = Boolean(inp.keyState[name] || gpBtns[name] || inp.touchButtons[name]);
//     }
//     inp.sprint = Boolean(inp.buttons.r1);

//     // DayZ-style Tap (<0.30s) vs Hold (>=0.30s) on Interact (E / Triangle) & Drop (F / Square)
//     inp.events.interactTap = false;
//     inp.events.interactHold = false;
//     inp.events.dropHold = false;

//     if (inp.buttons.triangle) {
//         inp._holdTimers.triangle += dt;
//         if (inp._holdTimers.triangle >= 0.30 && !inp._holdFired.triangle) {
//             inp.events.interactHold = true;
//             inp._holdFired.triangle = true;
//         }
//     } else if (inp._holdTimers.triangle > 0) {
//         if (!inp._holdFired.triangle) inp.events.interactTap = true;
//         inp._holdTimers.triangle = 0;
//         inp._holdFired.triangle = false;
//     }

//     if (inp.buttons.square) {
//         inp._holdTimers.square += dt;
//         if (inp._holdTimers.square >= 0.30 && !inp._holdFired.square) {
//             inp.events.dropHold = true;
//             inp._holdFired.square = true;
//         }
//     } else {
//         inp._holdTimers.square = 0;
//         inp._holdFired.square = false;
//     }

//     const fireNow = Boolean(inp.mouseButtons.left || inp.buttons.r2);
//     inp.events.fireTrigger = fireNow && !inp._holdFired.firePrev;
//     inp._holdFired.firePrev = fireNow;

//     const r3Now = Boolean(inp.buttons.r3);
//     inp.events.toggleView = r3Now && !inp._holdTimers.r3Prev;
//     inp._holdTimers.r3Prev = r3Now;
//     if (inp.events.toggleView) {
//         registry.firstPerson = !registry.firstPerson;
//     }

//     syncVirtualPadVisuals(inp.buttons);
// }
