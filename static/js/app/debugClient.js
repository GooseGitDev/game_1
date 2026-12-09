

import * as THREE from 'three';
// import { CHUNK_SIZE, VIEW_RADIUS, getAppliedEditCount } from './worldClient.js';
import {
    CHUNK_SIZE,
    VIEW_RADIUS,
    getAppliedEditCount,
    AMBIENT_LIGHT_SCALE,
    CAVE_DARKNESS_SCALE,
    TORCH_LIGHT_INTENSITY,
    setLightingParams
} from './worldClient.js';

export const DEBUG_CONFIG = {
    enabled: false,          // Off by default; press F3 to toggle HUD + controls
    showPropSpheres: false,  // Off by default; toggleable via debug button
    showChunkGrid: true,     // Toggleable via debug button
    toggleKey: 'F3'
};

const projVec = new THREE.Vector3();
let panelEl = null;
let onDebugParamChange = null;

export function initDebugControls(viewportWrap, registry, onParamChangeCallback = null) {
    onDebugParamChange = onParamChangeCallback;

    window.addEventListener('keydown', (e) => {
        if (e.key === DEBUG_CONFIG.toggleKey) {
            e.preventDefault();
            DEBUG_CONFIG.enabled = !DEBUG_CONFIG.enabled;
            syncDebugPanelVisibility();
        }
    });

    if (viewportWrap && !panelEl) {
        buildDebugPanel(viewportWrap, registry);
    }
}

function syncDebugPanelVisibility() {
    if (panelEl) {
        panelEl.style.display = DEBUG_CONFIG.enabled ? 'flex' : 'none';
    }
}

// function buildDebugPanel(viewportWrap, registry) {
//     panelEl = document.createElement('div');
//     panelEl.id = 'debugPanelOverlay';
//     Object.assign(panelEl.style, {
//         position: 'absolute',
//         top: '86px',
//         left: '8px',
//         zIndex: '25',
//         display: DEBUG_CONFIG.enabled ? 'flex' : 'none',
//         flexDirection: 'column',
//         gap: '6px',
//         padding: '8px 10px',
//         background: 'rgba(10, 14, 20, 0.82)',
//         border: '1px solid rgba(0, 255, 204, 0.35)',
//         borderRadius: '4px',
//         color: '#e0fbfc',
//         fontFamily: 'monospace',
//         fontSize: '11px',
//         pointerEvents: 'auto',
//         userSelect: 'none',
//         minWidth: '240px'
//     });

//     // Prevent clicks/drags on debug controls from locking pointer or firing weapons
//     ['mousedown', 'mouseup', 'click', 'pointerdown', 'pointerup', 'wheel'].forEach((evt) => {
//         panelEl.addEventListener(evt, (e) => e.stopPropagation());
//     });

//     // 1. Toggle Buttons Row
//     const btnRow = document.createElement('div');
//     Object.assign(btnRow.style, { display: 'flex', gap: '6px', flexWrap: 'wrap' });

//     const sphereBtn = makeToggleButton(
//         `Prop Spheres: ${DEBUG_CONFIG.showPropSpheres ? 'ON' : 'OFF'}`,
//         DEBUG_CONFIG.showPropSpheres,
//         () => {
//             DEBUG_CONFIG.showPropSpheres = !DEBUG_CONFIG.showPropSpheres;
//             sphereBtn.innerText = `Prop Spheres: ${DEBUG_CONFIG.showPropSpheres ? 'ON' : 'OFF'}`;
//             styleToggleBtn(sphereBtn, DEBUG_CONFIG.showPropSpheres);
//         }
//     );

//     const chunkBtn = makeToggleButton(
//         `Chunk Grid: ${DEBUG_CONFIG.showChunkGrid ? 'ON' : 'OFF'}`,
//         DEBUG_CONFIG.showChunkGrid,
//         () => {
//             DEBUG_CONFIG.showChunkGrid = !DEBUG_CONFIG.showChunkGrid;
//             chunkBtn.innerText = `Chunk Grid: ${DEBUG_CONFIG.showChunkGrid ? 'ON' : 'OFF'}`;
//             styleToggleBtn(chunkBtn, DEBUG_CONFIG.showChunkGrid);
//         }
//     );

//     btnRow.append(sphereBtn, chunkBtn);
//     panelEl.appendChild(btnRow);

//     // 2. Player Walk Speed Slider
//     const speedSlider = makeSliderControl(
//         'Walk Speed',
//         1.0,
//         20.0,
//         0.5,
//         registry.walkSpeed ?? 4.5,
//         (v) => `${v.toFixed(1)} m/s`,
//         (val) => {
//             registry.walkSpeed = val;
//             if (onDebugParamChange) onDebugParamChange({ walkSpeed: val });
//         }
//     );
//     panelEl.appendChild(speedSlider.wrap);

//     // 3. Daytime Cycle Slider
//     const timeSlider = makeSliderControl(
//         'Time of Day',
//         0.0,
//         1.0,
//         0.01,
//         registry.worldTime ?? 0.28,
//         (v) => formatCycleLabel(v),
//         (val) => {
//             registry.worldTime = val;
//             if (onDebugParamChange) onDebugParamChange({ worldTime: val });
//         }
//     );
//     panelEl.appendChild(timeSlider.wrap);
//     panelEl.userData = { timeInput: timeSlider.input, timeValEl: timeSlider.valEl };

//     viewportWrap.appendChild(panelEl);
// }

// function buildDebugPanel(viewportWrap, registry) {
//     panelEl = document.createElement('div');
//     panelEl.id = 'debugPanelOverlay';
//     Object.assign(panelEl.style, {
//         position: 'absolute',
//         top: '86px',
//         left: '8px',
//         zIndex: '25',
//         display: DEBUG_CONFIG.enabled ? 'flex' : 'none',
//         flexDirection: 'column',
//         gap: '6px',
//         padding: '8px 10px',
//         background: 'rgba(10, 14, 20, 0.82)',
//         border: '1px solid rgba(0, 255, 204, 0.35)',
//         borderRadius: '4px',
//         color: '#e0fbfc',
//         fontFamily: 'monospace',
//         fontSize: '11px',
//         pointerEvents: 'auto',
//         userSelect: 'none',
//         minWidth: '240px'
//     });

//     ['mousedown', 'mouseup', 'click', 'pointerdown', 'pointerup', 'wheel'].forEach((evt) => {
//         panelEl.addEventListener(evt, (e) => e.stopPropagation());
//     });

//     // 1. Toggle Buttons Row
//     const btnRow = document.createElement('div');
//     Object.assign(btnRow.style, { display: 'flex', gap: '6px', flexWrap: 'wrap' });

//     const sphereBtn = makeToggleButton(
//         `Prop Spheres: ${DEBUG_CONFIG.showPropSpheres ? 'ON' : 'OFF'}`,
//         DEBUG_CONFIG.showPropSpheres,
//         () => {
//             DEBUG_CONFIG.showPropSpheres = !DEBUG_CONFIG.showPropSpheres;
//             sphereBtn.innerText = `Prop Spheres: ${DEBUG_CONFIG.showPropSpheres ? 'ON' : 'OFF'}`;
//             styleToggleBtn(sphereBtn, DEBUG_CONFIG.showPropSpheres);
//         }
//     );

//     const chunkBtn = makeToggleButton(
//         `Chunk Grid: ${DEBUG_CONFIG.showChunkGrid ? 'ON' : 'OFF'}`,
//         DEBUG_CONFIG.showChunkGrid,
//         () => {
//             DEBUG_CONFIG.showChunkGrid = !DEBUG_CONFIG.showChunkGrid;
//             chunkBtn.innerText = `Chunk Grid: ${DEBUG_CONFIG.showChunkGrid ? 'ON' : 'OFF'}`;
//             styleToggleBtn(chunkBtn, DEBUG_CONFIG.showChunkGrid);
//         }
//     );

//     const freeCamBtn = makeToggleButton(
//         `Free Cam: ${registry.freeCamDetached ? 'ON' : 'OFF'}`,
//         registry.freeCamDetached,
//         () => {
//             registry.freeCamDetached = !registry.freeCamDetached;
//             freeCamBtn.innerText = `Free Cam: ${registry.freeCamDetached ? 'ON' : 'OFF'}`;
//             styleToggleBtn(freeCamBtn, registry.freeCamDetached);
//         }
//     );

//     btnRow.append(sphereBtn, chunkBtn, freeCamBtn);
//     panelEl.appendChild(btnRow);

//     // 2. Player Walk Speed Slider
//     const speedSlider = makeSliderControl(
//         'Walk Speed',
//         1.0,
//         20.0,
//         0.5,
//         registry.walkSpeed ?? 4.5,
//         (v) => `${v.toFixed(1)} m/s`,
//         (val) => {
//             registry.walkSpeed = val;
//             if (onDebugParamChange) onDebugParamChange({ walkSpeed: val });
//         }
//     );
//     panelEl.appendChild(speedSlider.wrap);

//     // 3. Daytime Cycle Slider
//     const timeSlider = makeSliderControl(
//         'Time of Day',
//         0.0,
//         1.0,
//         0.01,
//         registry.worldTime ?? 0.28,
//         (v) => formatCycleLabel(v),
//         (val) => {
//             registry.worldTime = val;
//             if (onDebugParamChange) onDebugParamChange({ worldTime: val });
//         }
//     );
//     panelEl.appendChild(timeSlider.wrap);
//     panelEl.userData = { timeInput: timeSlider.input, timeValEl: timeSlider.valEl };

//     viewportWrap.appendChild(panelEl);
// }

function buildDebugPanel(viewportWrap, registry) {
    panelEl = document.createElement('div');
    panelEl.id = 'debugPanelOverlay';
    Object.assign(panelEl.style, {
        position: 'absolute',
        top: '86px',
        left: '8px',
        zIndex: '25',
        display: DEBUG_CONFIG.enabled ? 'flex' : 'none',
        flexDirection: 'column',
        gap: '6px',
        padding: '8px 10px',
        background: 'rgba(10, 14, 20, 0.82)',
        border: '1px solid rgba(0, 255, 204, 0.35)',
        borderRadius: '4px',
        color: '#e0fbfc',
        fontFamily: 'monospace',
        fontSize: '11px',
        pointerEvents: 'auto',
        userSelect: 'none',
        minWidth: '255px'
    });

    ['mousedown', 'mouseup', 'click', 'pointerdown', 'pointerup', 'wheel'].forEach((evt) => {
        panelEl.addEventListener(evt, (e) => e.stopPropagation());
    });

    // 1. Toggle Buttons Row
    const btnRow = document.createElement('div');
    Object.assign(btnRow.style, { display: 'flex', gap: '6px', flexWrap: 'wrap' });

    const sphereBtn = makeToggleButton(
        `Prop Spheres: ${DEBUG_CONFIG.showPropSpheres ? 'ON' : 'OFF'}`,
        DEBUG_CONFIG.showPropSpheres,
        () => {
            DEBUG_CONFIG.showPropSpheres = !DEBUG_CONFIG.showPropSpheres;
            sphereBtn.innerText = `Prop Spheres: ${DEBUG_CONFIG.showPropSpheres ? 'ON' : 'OFF'}`;
            styleToggleBtn(sphereBtn, DEBUG_CONFIG.showPropSpheres);
        }
    );

    const chunkBtn = makeToggleButton(
        `Chunk Grid: ${DEBUG_CONFIG.showChunkGrid ? 'ON' : 'OFF'}`,
        DEBUG_CONFIG.showChunkGrid,
        () => {
            DEBUG_CONFIG.showChunkGrid = !DEBUG_CONFIG.showChunkGrid;
            chunkBtn.innerText = `Chunk Grid: ${DEBUG_CONFIG.showChunkGrid ? 'ON' : 'OFF'}`;
            styleToggleBtn(chunkBtn, DEBUG_CONFIG.showChunkGrid);
        }
    );

    const freeCamBtn = makeToggleButton(
        `Free Cam: ${registry.freeCamDetached ? 'ON' : 'OFF'}`,
        registry.freeCamDetached,
        () => {
            registry.freeCamDetached = !registry.freeCamDetached;
            freeCamBtn.innerText = `Free Cam: ${registry.freeCamDetached ? 'ON' : 'OFF'}`;
            styleToggleBtn(freeCamBtn, registry.freeCamDetached);
        }
    );

    btnRow.append(sphereBtn, chunkBtn, freeCamBtn);
    panelEl.appendChild(btnRow);

    // 2. Player Walk Speed Slider
    const speedSlider = makeSliderControl(
        'Walk Speed', 1.0, 20.0, 0.5, registry.walkSpeed ?? 4.5,
        (v) => `${v.toFixed(1)} m/s`,
        (val) => {
            registry.walkSpeed = val;
            if (onDebugParamChange) onDebugParamChange({ walkSpeed: val });
        }
    );
    panelEl.appendChild(speedSlider.wrap);

    // 3. Daytime Cycle Slider
    const timeSlider = makeSliderControl(
        'Time of Day', 0.0, 1.0, 0.01, registry.worldTime ?? 0.28,
        (v) => formatCycleLabel(v),
        (val) => {
            registry.worldTime = val;
            if (onDebugParamChange) onDebugParamChange({ worldTime: val });
        }
    );
    panelEl.appendChild(timeSlider.wrap);

    // 4. Ambient Light Slider
    const ambientSlider = makeSliderControl(
        'Ambient Light', 0.0, 3.0, 0.05, AMBIENT_LIGHT_SCALE,
        (v) => `${v.toFixed(2)}x`,
        (val) => setLightingParams({ ambientScale: val })
    );
    panelEl.appendChild(ambientSlider.wrap);

    // 5. Cave Darkening Rate Slider (default 2.00x, adjustable 0.0 -> 4.0)
    const caveDimSlider = makeSliderControl(
        // 'Cave Darkening', 0.0, 4.0, 0.05, CAVE_DARKNESS_SCALE,
        'Cave Darkening', 0.0, 5.0, 0.05, CAVE_DARKNESS_SCALE,
        (v) => `${v.toFixed(2)}x`,
        (val) => setLightingParams({ caveDarkness: val })
    );
    panelEl.appendChild(caveDimSlider.wrap);

    // 6. Torch Intensity Slider (default 6.0, adjustable 0.0 -> 12.0)
    const torchSlider = makeSliderControl(
        // 'Torch Brightness', 0.0, 12.0, 0.2, TORCH_LIGHT_INTENSITY,
        'Torch Brightness', 0.0, 100.0, 0.2, TORCH_LIGHT_INTENSITY,
        (v) => `${v.toFixed(1)}`,
        (val) => setLightingParams({ torchIntensity: val })
    );
    panelEl.appendChild(torchSlider.wrap);

    panelEl.userData = { timeInput: timeSlider.input, timeValEl: timeSlider.valEl };
    viewportWrap.appendChild(panelEl);
}


function formatCycleLabel(t) {
    const hrs = Math.floor(t * 24) % 24;
    const mins = Math.floor((t * 24 * 60) % 60);
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')} (${t.toFixed(2)})`;
}

function makeToggleButton(label, active, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.innerText = label;
    Object.assign(btn.style, {
        padding: '4px 8px',
        borderRadius: '3px',
        fontFamily: 'monospace',
        fontSize: '11px',
        cursor: 'pointer'
    });
    styleToggleBtn(btn, active);
    btn.addEventListener('click', onClick);
    return btn;
}

function styleToggleBtn(btn, active) {
    btn.style.background = active ? 'rgba(0, 255, 204, 0.22)' : 'rgba(255, 255, 255, 0.08)';
    btn.style.border = active ? '1px solid #00ffcc' : '1px solid rgba(255,255,255,0.25)';
    btn.style.color = active ? '#00ffcc' : '#b8c4cc';
}

function makeSliderControl(label, min, max, step, initial, formatFn, onInput) {
    const wrap = document.createElement('div');
    Object.assign(wrap.style, { display: 'flex', flexDirection: 'column', gap: '2px' });

    const top = document.createElement('div');
    Object.assign(top.style, { display: 'flex', justifyContent: 'space-between' });
    const titleEl = document.createElement('span');
    titleEl.innerText = label;
    const valEl = document.createElement('span');
    valEl.style.color = '#ffd166';
    valEl.innerText = formatFn(initial);
    top.append(titleEl, valEl);

    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(initial);
    input.style.width = '100%';
    input.style.cursor = 'pointer';

    input.addEventListener('input', () => {
        const val = parseFloat(input.value);
        valEl.innerText = formatFn(val);
        onInput(val);
    });

    wrap.append(top, input);
    return { wrap, input, valEl };
}

function projectToScreen(x, y, z, camera, canvas) {
    projVec.set(x, y, z).project(camera);
    if (projVec.z > 1) return null;
    return {
        x: (projVec.x * 0.5 + 0.5) * canvas.width,
        y: (-projVec.y * 0.5 + 0.5) * canvas.height
    };
}

export function renderDebugOverlay(debugCtx, debugCanvas, camera, registry) {
    debugCtx.clearRect(0, 0, debugCanvas.width, debugCanvas.height);

    const cxMid = debugCanvas.width * 0.5;
    const cyMid = debugCanvas.height * 0.5;
    debugCtx.strokeStyle = registry.aimTarget ? '#ffd166' : 'rgba(255,255,255,0.45)';
    debugCtx.lineWidth = 1.5;
    debugCtx.beginPath();
    debugCtx.arc(cxMid, cyMid, 4, 0, Math.PI * 2);
    debugCtx.stroke();

    if (!DEBUG_CONFIG.enabled) return;

    // Keep Daytime slider readout synced with worldTime unless user is actively dragging it
    if (panelEl?.userData?.timeInput && document.activeElement !== panelEl.userData.timeInput) {
        const wt = registry.worldTime ?? 0.28;
        panelEl.userData.timeInput.value = String(wt);
        panelEl.userData.timeValEl.innerText = formatCycleLabel(wt);
    }

    debugCtx.save();
    debugCtx.font = '11px monospace';

    if (registry.aimTarget) {
        const t = registry.aimTarget;
        const label = t.itemType
            ? `ITEM #${t.id}: ${t.itemType} (${t.dist.toFixed(1)}m) [Tap E: Stow | Hold E: Equip]`
            : `ENTITY #${t.id} (${t.dist.toFixed(1)}m)`;
        debugCtx.fillStyle = '#ffd166';
        debugCtx.fillText(label, cxMid + 12, cyMid + 4);
    }

    const now = performance.now();
    registry.shotTracers = registry.shotTracers.filter(tr => tr.expires > now);
    for (const tr of registry.shotTracers) {
        const s = projectToScreen(tr.start[0], tr.start[1], tr.start[2], camera, debugCanvas);
        const e = projectToScreen(tr.end[0], tr.end[1], tr.end[2], camera, debugCanvas);
        if (s && e) {
            debugCtx.strokeStyle = tr.hit ? '#ff4d6d' : '#00ffcc';
            debugCtx.lineWidth = 2;
            debugCtx.beginPath();
            debugCtx.moveTo(s.x, s.y);
            debugCtx.lineTo(e.x, e.y);
            debugCtx.stroke();
        }
    }

    const camCx = Math.floor(camera.position.x / CHUNK_SIZE);
    const camCz = Math.floor(camera.position.z / CHUNK_SIZE);

    for (const id of Object.keys(registry.posX)) {
        if (registry.kind[id] === 'item' && registry.itemState[id] !== 'world') continue;
        const x = registry.posX[id];
        const y = registry.posY[id];
        const z = registry.posZ[id];
        const inRange = Math.abs(Math.floor(x / CHUNK_SIZE) - camCx) <= VIEW_RADIUS &&
            Math.abs(Math.floor(z / CHUNK_SIZE) - camCz) <= VIEW_RADIUS;

        const scr = projectToScreen(x, y + (registry.kind[id] === 'item' ? 0.45 : 2.0), z, camera, debugCanvas);
        if (scr) {
            const name = registry.kind[id] === 'item' ? registry.itemType[id] : `#${id}`;
            debugCtx.fillStyle = inRange ? '#ffffff' : 'rgba(255,255,255,0.4)';
            debugCtx.fillText(`${name}${inRange ? '' : ' [CULLED]'}`, scr.x - 24, scr.y);
        }
    }

    const lid = registry.localId;
    const lx = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : 0;
    const ly = lid && registry.posY[lid] !== undefined ? registry.posY[lid] : 0;
    const lz = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : 0;
    const pCx = Math.floor(lx / CHUNK_SIZE);
    const pCy = Math.floor(ly / CHUNK_SIZE);
    const pCz = Math.floor(lz / CHUNK_SIZE);

    const heldId = lid ? registry.heldItem[lid] : null;
    const invCount = lid && registry.inventory[lid] ? registry.inventory[lid].length : 0;
    const rs = registry.renderStats || { drawCalls: 0, triangles: 0, instancedProps: 0, culledObjects: 0 };

    const lines = [
        `[3D DEBUG ${DEBUG_CONFIG.toggleKey}: ON | VPAD F4] FPS: ${registry.fps} | Ping: ${registry.pingMs}ms`,
        `GPU: ${rs.drawCalls} DrawCalls | ${rs.triangles} Tris | ${rs.instancedProps} InstProps | ${rs.culledObjects} Culled`,
        `Player XYZ: (${lx.toFixed(1)}, ${ly.toFixed(1)}, ${lz.toFixed(1)}) | Chunk3D: [${pCx}, ${pCy}, ${pCz}]`,
        `Sculpt Edits: ${getAppliedEditCount()} | Held: ${heldId ? `#${heldId} (${registry.itemType[heldId]})` : 'Empty'} | Inv: ${invCount}`
    ];

    debugCtx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    debugCtx.fillRect(8, 8, 490, lines.length * 16 + 8);
    debugCtx.fillStyle = '#00ffcc';
    lines.forEach((line, i) => debugCtx.fillText(line, 14, 22 + i * 16));

    debugCtx.restore();
}




















// import * as THREE from 'three';
// import { CHUNK_SIZE, VIEW_RADIUS, getAppliedEditCount } from './worldClient.js';

// export const DEBUG_CONFIG = {
//     enabled: false, // Off by default; press F3 to toggle 3D debug visuals & HUD
//     toggleKey: 'F3'
// };

// const projVec = new THREE.Vector3();

// export function initDebugControls() {
//     window.addEventListener('keydown', (e) => {
//         if (e.key === DEBUG_CONFIG.toggleKey) {
//             e.preventDefault();
//             DEBUG_CONFIG.enabled = !DEBUG_CONFIG.enabled;
//         }
//     });
// }

// function projectToScreen(x, y, z, camera, canvas) {
//     projVec.set(x, y, z).project(camera);
//     if (projVec.z > 1) return null;
//     return {
//         x: (projVec.x * 0.5 + 0.5) * canvas.width,
//         y: (-projVec.y * 0.5 + 0.5) * canvas.height
//     };
// }

// export function renderDebugOverlay(debugCtx, debugCanvas, camera, registry) {
//     debugCtx.clearRect(0, 0, debugCanvas.width, debugCanvas.height);

//     // Subtle center aim reticle remains active even when F3 debug HUD is off
//     const cxMid = debugCanvas.width * 0.5;
//     const cyMid = debugCanvas.height * 0.5;
//     debugCtx.strokeStyle = registry.aimTarget ? '#ffd166' : 'rgba(255,255,255,0.45)';
//     debugCtx.lineWidth = 1.5;
//     debugCtx.beginPath();
//     debugCtx.arc(cxMid, cyMid, 4, 0, Math.PI * 2);
//     debugCtx.stroke();

//     if (!DEBUG_CONFIG.enabled) return;

//     debugCtx.save();
//     debugCtx.font = '11px monospace';

//     // 1. Aim target readout beside reticle
//     if (registry.aimTarget) {
//         const t = registry.aimTarget;
//         const label = t.itemType
//             ? `ITEM #${t.id}: ${t.itemType} (${t.dist.toFixed(1)}m) [Tap E: Stow | Hold E: Equip]`
//             : `ENTITY #${t.id} (${t.dist.toFixed(1)}m)`;
//         debugCtx.fillStyle = '#ffd166';
//         debugCtx.fillText(label, cxMid + 12, cyMid + 4);
//     }

//     // 2. Shot tracers
//     const now = performance.now();
//     registry.shotTracers = registry.shotTracers.filter(tr => tr.expires > now);
//     for (const tr of registry.shotTracers) {
//         const s = projectToScreen(tr.start[0], tr.start[1], tr.start[2], camera, debugCanvas);
//         const e = projectToScreen(tr.end[0], tr.end[1], tr.end[2], camera, debugCanvas);
//         if (s && e) {
//             debugCtx.strokeStyle = tr.hit ? '#ff4d6d' : '#00ffcc';
//             debugCtx.lineWidth = 2;
//             debugCtx.beginPath();
//             debugCtx.moveTo(s.x, s.y);
//             debugCtx.lineTo(e.x, e.y);
//             debugCtx.stroke();
//         }
//     }

//     // 3. Entity floating labels
//     const camCx = Math.floor(camera.position.x / CHUNK_SIZE);
//     const camCy = Math.floor(camera.position.y / CHUNK_SIZE);
//     const camCz = Math.floor(camera.position.z / CHUNK_SIZE);

//     for (const id of Object.keys(registry.posX)) {
//         if (registry.kind[id] === 'item' && registry.itemState[id] !== 'world') continue;
//         const x = registry.posX[id];
//         const y = registry.posY[id];
//         const z = registry.posZ[id];
//         const inRange = Math.abs(Math.floor(x / CHUNK_SIZE) - camCx) <= VIEW_RADIUS &&
//             Math.abs(Math.floor(z / CHUNK_SIZE) - camCz) <= VIEW_RADIUS;

//         const scr = projectToScreen(x, y + (registry.kind[id] === 'item' ? 0.45 : 2.0), z, camera, debugCanvas);
//         if (scr) {
//             const name = registry.kind[id] === 'item' ? registry.itemType[id] : `#${id}`;
//             debugCtx.fillStyle = inRange ? '#ffffff' : 'rgba(255,255,255,0.4)';
//             debugCtx.fillText(`${name}${inRange ? '' : ' [CULLED]'}`, scr.x - 24, scr.y);
//         }
//     }

//     // 4. Top-left 3D Volumetric & GPU Telemetry HUD
//     const lid = registry.localId;
//     const lx = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : 0;
//     const ly = lid && registry.posY[lid] !== undefined ? registry.posY[lid] : 0;
//     const lz = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : 0;
//     const pCx = Math.floor(lx / CHUNK_SIZE);
//     const pCy = Math.floor(ly / CHUNK_SIZE);
//     const pCz = Math.floor(lz / CHUNK_SIZE);

//     const heldId = lid ? registry.heldItem[lid] : null;
//     const invCount = lid && registry.inventory[lid] ? registry.inventory[lid].length : 0;
//     const rs = registry.renderStats || { drawCalls: 0, triangles: 0, instancedProps: 0, culledObjects: 0 };

//     const lines = [
//         `[3D DEBUG ${DEBUG_CONFIG.toggleKey}: ON | VPAD F4] FPS: ${registry.fps} | Ping: ${registry.pingMs}ms`,
//         `GPU: ${rs.drawCalls} DrawCalls | ${rs.triangles} Tris | ${rs.instancedProps} InstProps | ${rs.culledObjects} Culled`,
//         `Player XYZ: (${lx.toFixed(1)}, ${ly.toFixed(1)}, ${lz.toFixed(1)}) | Chunk3D: [${pCx}, ${pCy}, ${pCz}]`,
//         `Sculpt Edits: ${getAppliedEditCount()} | Held: ${heldId ? `#${heldId} (${registry.itemType[heldId]})` : 'Empty'} | Inv: ${invCount}`
//     ];

//     debugCtx.fillStyle = 'rgba(0, 0, 0, 0.72)';
//     debugCtx.fillRect(8, 8, 490, lines.length * 16 + 8);
//     debugCtx.fillStyle = '#00ffcc';
//     lines.forEach((line, i) => debugCtx.fillText(line, 14, 22 + i * 16));

//     debugCtx.restore();
// }