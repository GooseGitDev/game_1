export const DEBUG_CONFIG = {
    enabled: true,
    toggleKey: 'F3'
};

export function initDebugControls() {
    window.addEventListener('keydown', (e) => {
        if (e.key === DEBUG_CONFIG.toggleKey) {
            e.preventDefault();
            DEBUG_CONFIG.enabled = !DEBUG_CONFIG.enabled;
        }
    });
}

// Helper for any system to queue a custom pointer/vector for this frame
export function debugVector(registry, x, y, vx, vy, color = '#ffff00', label = '') {
    if (!DEBUG_CONFIG.enabled) return;
    registry.debugQueue.push({ type: 'vector', x, y, vx, vy, color, label });
}

export function renderDebugOverlay(ctx, canvas, registry) {
    if (!DEBUG_CONFIG.enabled) {
        registry.debugQueue.length = 0;
        return;
    }

    ctx.save();

    // 1. Velocity vectors & coordinate tags for all players
    for (const id of Object.keys(registry.posX)) {
        const x = registry.posX[id];
        const y = registry.posY[id];
        const vx = registry.velX[id];
        const vy = registry.velY[id];

        drawArrow(ctx, x, y, x + vx * 0.25, y + vy * 0.25, '#ffd166');
        ctx.fillStyle = '#aaaaaa';
        ctx.font = '10px monospace';
        ctx.fillText(`#${id} (${Math.round(x)},${Math.round(y)})`, x + 12, y + 4);
    }

    // 2. Custom queued vectors/pointers from systems
    for (const cmd of registry.debugQueue) {
        if (cmd.type === 'vector') {
            drawArrow(ctx, cmd.x, cmd.y, cmd.x + cmd.vx, cmd.y + cmd.vy, cmd.color);
            if (cmd.label) {
                ctx.fillStyle = cmd.color;
                ctx.fillText(cmd.label, cmd.x + cmd.vx + 4, cmd.y + cmd.vy);
            }
        }
    }
    registry.debugQueue.length = 0;

    // 3. Mouse crosshair & pointer coordinates
    if (registry.mouse.inside) {
        const { x, y } = registry.mouse;
        ctx.strokeStyle = 'rgba(0, 255, 204, 0.5)';
        ctx.beginPath();
        ctx.moveTo(x - 8, y); ctx.lineTo(x + 8, y);
        ctx.moveTo(x, y - 8); ctx.lineTo(x, y + 8);
        ctx.stroke();

        ctx.fillStyle = '#00ffcc';
        ctx.font = '11px monospace';
        ctx.fillText(`ptr: ${Math.round(x)}, ${Math.round(y)}`, x + 10, y - 8);
    }

    // 4. Top-left telemetry HUD
    const playerCount = Object.keys(registry.posX).length;
    const lines = [
        `[DEBUG ${DEBUG_CONFIG.toggleKey}: ON]`,
        `FPS: ${registry.fps} | Ping: ${registry.pingMs}ms`,
        `Local ID: #${registry.localId ?? '?'} | Players: ${playerCount}`,
        `Keys: U:${+registry.keys.up} D:${+registry.keys.down} L:${+registry.keys.left} R:${+registry.keys.right}`
    ];

    ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.fillRect(6, 6, 235, lines.length * 15 + 8);
    ctx.fillStyle = '#00ffcc';
    ctx.font = '11px monospace';
    lines.forEach((line, i) => ctx.fillText(line, 12, 20 + i * 15));

    ctx.restore();
}

function drawArrow(ctx, x1, y1, x2, y2, color) {
    if (Math.hypot(x2 - x1, y2 - y1) < 2) return;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2 - 6 * Math.cos(angle - 0.5), y2 - 6 * Math.sin(angle - 0.5));
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - 6 * Math.cos(angle + 0.5), y2 - 6 * Math.sin(angle + 0.5));
    ctx.stroke();
}
