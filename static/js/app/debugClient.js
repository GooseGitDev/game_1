import * as THREE from 'three';
import { CHUNK_SIZE } from './worldClient.js';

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
    if (projVec.z > 1) return null; // Behind camera
    return {
        x: (projVec.x * 0.5 + 0.5) * canvas.width,
        y: (-projVec.y * 0.5 + 0.5) * canvas.height
    };
}

export function renderDebugOverlay(debugCtx, debugCanvas, camera, registry) {
    debugCtx.clearRect(0, 0, debugCanvas.width, debugCanvas.height);
    if (!DEBUG_CONFIG.enabled) {
        registry.debugQueue.length = 0;
        return;
    }

    debugCtx.save();

    // 1. Project 3D Compass Labels (+X East, +Y Up, -Z North)
    const compassPoints = [
        { pos: [10.5, 0.4, 0], label: '+X EAST', color: '#ff4d6d' },
        { pos: [0, 10.5, 0], label: '+Y UP (10m)', color: '#80ed99' },
        { pos: [0, 0.4, -10.5], label: '-Z NORTH', color: '#00ffcc' }
    ];
    debugCtx.font = '11px monospace';
    for (const pt of compassPoints) {
        const scr = projectToScreen(pt.pos[0], pt.pos[1], pt.pos[2], camera, debugCanvas);
        if (scr) {
            debugCtx.fillStyle = pt.color;
            debugCtx.fillText(pt.label, scr.x, scr.y);
        }
    }

    // 2. Project entity tags & heading arrows
    for (const id of Object.keys(registry.posX)) {
        const x = registry.posX[id];
        const y = registry.posY[id];
        const z = registry.posZ[id];
        const yaw = registry.yaw[id] || 0;

        const headScr = projectToScreen(x, y + 2.05, z, camera, debugCanvas);
        if (headScr) {
            const stateTag = registry.online[id] === false ? ' [OFFLINE]' : '';
            debugCtx.fillStyle = '#ffffff';
            debugCtx.fillText(`#${id}${stateTag} (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)})`, headScr.x - 35, headScr.y);
        }

        // Heading arrow 1.5m forward
        const baseScr = projectToScreen(x, y + 0.15, z, camera, debugCanvas);
        const tipScr = projectToScreen(x - Math.sin(yaw) * 1.6, y + 0.15, z - Math.cos(yaw) * 1.6, camera, debugCanvas);
        if (baseScr && tipScr) {
            debugCtx.strokeStyle = '#ffd166';
            debugCtx.lineWidth = 2;
            debugCtx.beginPath();
            debugCtx.moveTo(baseScr.x, baseScr.y);
            debugCtx.lineTo(tipScr.x, tipScr.y);
            debugCtx.stroke();
        }
    }

    // 3. Top-left 3D spatial & chunk telemetry HUD
    const lid = registry.localId;
    const lx = lid && registry.posX[lid] !== undefined ? registry.posX[lid] : 0;
    const ly = lid && registry.posY[lid] !== undefined ? registry.posY[lid] : 0;
    const lz = lid && registry.posZ[lid] !== undefined ? registry.posZ[lid] : 0;
    const cx = Math.floor(lx / CHUNK_SIZE);
    const cz = Math.floor(lz / CHUNK_SIZE);

    const lines = [
        `[3D DEBUG ${DEBUG_CONFIG.toggleKey}: ON] Seed: ${registry.seed}`,
        `FPS: ${registry.fps} | Ping: ${registry.pingMs}ms | Entities: ${Object.keys(registry.posX).length}`,
        `XYZ: ${lx.toFixed(1)}m, ${ly.toFixed(1)}m, ${lz.toFixed(1)}m (Layer ${registry.activeLayer})`,
        `Chunk: [${cx}, ${cz}] | Yaw: ${(registry.cameraYaw * 57.2958).toFixed(0)}° (Drag Mouse to Orbit)`
    ];

    debugCtx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    debugCtx.fillRect(8, 8, 330, lines.length * 16 + 8);
    debugCtx.fillStyle = '#00ffcc';
    debugCtx.font = '11px monospace';
    lines.forEach((line, i) => debugCtx.fillText(line, 14, 22 + i * 16));

    debugCtx.restore();
}
