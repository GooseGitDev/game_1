import { sendInputIfChanged } from './networkClient.js';
import { renderDebugOverlay, debugVector } from './debugClient.js';

const KEY_MAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right'
};

export function initInputListeners(canvas, registry) {
    window.addEventListener('keydown', (e) => {
        if (KEY_MAP[e.code]) registry.keys[KEY_MAP[e.code]] = true;
    });
    window.addEventListener('keyup', (e) => {
        if (KEY_MAP[e.code]) registry.keys[KEY_MAP[e.code]] = false;
    });
    canvas.addEventListener('mousemove', (e) => {
        const rect = canvas.getBoundingClientRect();
        registry.mouse.x = e.clientX - rect.left;
        registry.mouse.y = e.clientY - rect.top;
        registry.mouse.inside = true;
    });
    canvas.addEventListener('mouseleave', () => {
        registry.mouse.inside = false;
    });
}

export function renderSystem(ctx, canvas, registry) {
    ctx.fillStyle = '#11141a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (const id of Object.keys(registry.posX)) {
        const x = registry.posX[id];
        const y = registry.posY[id];
        const isLocal = id === registry.localId;

        ctx.beginPath();
        ctx.arc(x, y, isLocal ? 10 : 8, 0, Math.PI * 2);
        ctx.fillStyle = registry.color[id] || '#ffffff';
        ctx.fill();

        if (isLocal) {
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();

            // Example debug pointer from your dot toward your mouse cursor
            if (registry.mouse.inside) {
                debugVector(registry, x, y, registry.mouse.x - x, registry.mouse.y - y, 'rgba(255,255,255,0.25)');
            }
        }
    }
}

export function startClientLoop(canvas, ctx, registry) {
    let lastTime = performance.now();

    function frame(now) {
        const dt = (now - lastTime) / 1000;
        lastTime = now;
        registry.fps = dt > 0 ? Math.round(1 / dt) : 0;

        sendInputIfChanged(registry);
        renderSystem(ctx, canvas, registry);
        renderDebugOverlay(ctx, canvas, registry);

        requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);
}
