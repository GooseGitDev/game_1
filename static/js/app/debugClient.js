// static/js/app/debugClient.js (Crosshair, Aim ID, Shot Hit/Miss Telemetry & 3D Bolt Tracers)
import * as THREE from 'three';
import { CHUNK_SIZE, VIEW_RADIUS } from './worldClient.js';

export const DEBUG_CONFIG = {
    enabled: true,
    toggleKey: 'F3'
};

const projVec = new THREE.Vector3();

export function initDebugControls() {
    window.addEventListener('keydown', (e) => {
        if (e.key === DEBUG_CONFIG.toggleKey) {
            e.preventDefault();
            DEBUG_CONFIG.enabled = !DEBUG_CONFIG.enabled;
        }
    });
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

    // Always draw subtle center aim reticle so player can aim even when F3 HUD is hidden
    const cxMid = debugCanvas.width * 0.5;
    const cyMid = debugCanvas.height * 0.5;
    debugCtx.strokeStyle = registry.aimTarget ? '#ffd166' : 'rgba(255,255,255,0.45)';
    debugCtx.lineWidth = 1.5;
    debugCtx.beginPath();
    debugCtx.arc(cxMid, cyMid, 4, 0, Math.PI * 2);
    debugCtx.stroke();

    if (!DEBUG_CONFIG.enabled) return;

    debugCtx.save();
    debugCtx.font = '11px monospace';

    // 1. Aim Raycast Target ID readout right beside reticle
    if (registry.aimTarget) {
        const t = registry.aimTarget;
        const label = t.itemType ? `ITEM #${t.id}: ${t.itemType} (${t.dist.toFixed(1)}m) [Tap E: Stow | Hold E: Equip]` : `ENTITY #${t.id} (${t.dist.toFixed(1)}m)`;
        debugCtx.fillStyle = '#ffd166';
        debugCtx.fillText(label, cxMid + 12, cyMid + 4);
    }

    // 2. Shot Bolt Tracers (1.5s lifetime)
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

    // 3. Entity floating labels (indicating [CULLED] if outside camera chunk radius)
    const camCx = Math.floor(camera.position.x / CHUNK_SIZE);
    const camCz = Math.floor(camera.position.z / CHUNK_SIZE);

    for (const id of Object.keys(registry.posX)) {
        if (registry.kind[id] === 'item' && registry.itemState[id] !== 'world') continue;
        const x = registry.posX[id];
        const y = registry.posY[id];
        const z = registry.posZ[id];
        const inRange = Math.abs(Math.floor(x / CHUNK_SIZE) - camCx) <= VIEW_RADIUS && Math.abs(Math.floor(z / CHUNK_SIZE) - camCz) <= VIEW_RADIUS;

        const scr = projectToScreen(x, y + (registry.kind[id] === 'item' ? 0.45 : 2.0), z, camera, debugCanvas);
        if (scr) {
            const name = registry.kind[id] === 'item' ? registry.itemType[id] : `#${id}`;
            debugCtx.fillStyle = inRange ? '#ffffff' : 'rgba(255,255,255,0.4)';
            debugCtx.fillText(`${name}${inRange ? '' : ' [CULLED]'}`, scr.x - 24, scr.y);
        }
    }

    // 4. Top-left telemetry HUD
    const lid = registry.localId;
    const heldId = lid ? registry.heldItem[lid] : null;
    const invCount = lid && registry.inventory[lid] ? registry.inventory[lid].length : 0;
    const shotInfo = registry.lastShot
        ? (registry.lastShot.hitId ? `HIT #${registry.lastShot.hitId} @ ${registry.lastShot.dist}m` : `MISS (${registry.lastShot.dist}m)`)
        : 'None';

    const rs = registry.renderStats || { drawCalls: 0, triangles: 0, instancedTrees: 0, culledObjects: 0 };
    const lines = [
        `[3D DEBUG ${DEBUG_CONFIG.toggleKey}: ON | VPAD F4] FPS: ${registry.fps} | Ping: ${registry.pingMs}ms`,
        `GPU: ${rs.drawCalls} DrawCalls | ${rs.triangles} Tris | ${rs.instancedProps} InstTrees | ${rs.culledObjects} Culled`,
        `Cam Chunk: [${camCx}, ${camCz}] | Held: ${heldId ? `#${heldId} (${registry.itemType[heldId]})` : 'Empty'} | Inv: ${invCount}`,
        `Last Shot: ${shotInfo} | Tap E/△=Stow | Hold E/△=Equip | Hold F/□=Drop`
    ];

    // const lines = [
    //     `[3D DEBUG ${DEBUG_CONFIG.toggleKey}: ON | VPAD F4] FPS: ${registry.fps} | Ping: ${registry.pingMs}ms`,
    //     `Cam Chunk: [${camCx}, ${camCz}] | Held: ${heldId ? `#${heldId} (${registry.itemType[heldId]})` : 'Empty'} | Inv: ${invCount}`,
    //     `Last Shot: ${shotInfo}`,
    //     `Controls: Tap E/△=Stow | Hold E/△=Equip | Hold F/□=Drop | Click/R2=Fire`
    // ];

    debugCtx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    debugCtx.fillRect(8, 8, 435, lines.length * 16 + 8);
    debugCtx.fillStyle = '#00ffcc';
    lines.forEach((line, i) => debugCtx.fillText(line, 14, 22 + i * 16));

    debugCtx.restore();
}
