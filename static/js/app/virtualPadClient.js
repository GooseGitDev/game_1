export const VIRTUAL_PAD_CONFIG = {
    visible: ('ontouchstart' in window) || (navigator.maxTouchPoints > 0),
    toggleKey: 'F4'
};

export function initVirtualPad(containerEl, rawInput) {
    if (!containerEl) return;

    containerEl.innerHTML = `
        <style>
            .vpad-root { position: absolute; inset: 0; display: flex; justify-content: space-between; align-items: flex-end; padding: 14px; pointer-events: none; }
            .vpad-root.hidden { display: none; }
            .vpad-cluster { display: flex; flex-direction: column; gap: 8px; pointer-events: auto; }
            .vpad-row { display: flex; gap: 6px; justify-content: center; }
            .vpad-btn { background: rgba(25, 30, 40, 0.72); border: 1px solid rgba(0, 255, 204, 0.35); color: #e0f7fa; font: bold 11px monospace; border-radius: 6px; padding: 7px 10px; touch-action: none; }
            .vpad-btn:active, .vpad-btn.active { background: rgba(0, 255, 204, 0.35); border-color: #00ffcc; }
            .vpad-diamond { display: grid; grid-template-columns: repeat(3, 34px); grid-template-rows: repeat(3, 34px); gap: 2px; }
            .vpad-diamond .vpad-btn { padding: 0; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
            .vpad-stick { position: relative; width: 92px; height: 92px; border-radius: 50%; background: rgba(255,255,255,0.06); border: 1px solid rgba(0,255,204,0.3); touch-action: none; }
            .vpad-nub { position: absolute; width: 34px; height: 34px; left: 29px; top: 29px; border-radius: 50%; background: rgba(0,255,204,0.45); pointer-events: none; }
        </style>
        <div class="vpad-root ${VIRTUAL_PAD_CONFIG.visible ? '' : 'hidden'}" id="vpadRoot">
            <div class="vpad-cluster">
                <div class="vpad-row">
                    <button class="vpad-btn" data-btn="l2">L2</button>
                    <button class="vpad-btn" data-btn="l1">L1</button>
                    <button class="vpad-btn" data-btn="select">SEL</button>
                </div>
                <div class="vpad-diamond">
                    <div></div><button class="vpad-btn" data-btn="dpadUp">▲</button><div></div>
                    <button class="vpad-btn" data-btn="dpadLeft">◀</button><div></div><button class="vpad-btn" data-btn="dpadRight">▶</button>
                    <div></div><button class="vpad-btn" data-btn="dpadDown">▼</button><div></div>
                </div>
                <div class="vpad-stick" id="vpadLeftStick"><div class="vpad-nub" id="vpadLeftNub"></div></div>
            </div>
            <div class="vpad-cluster">
                <div class="vpad-row">
                    <button class="vpad-btn" data-btn="start">START</button>
                    <button class="vpad-btn" data-btn="r1">R1</button>
                    <button class="vpad-btn" data-btn="r2">R2</button>
                </div>
                <div class="vpad-diamond">
                    <div></div><button class="vpad-btn" data-btn="triangle">△</button><div></div>
                    <button class="vpad-btn" data-btn="square">□</button><div></div><button class="vpad-btn" data-btn="circle">○</button>
                    <div></div><button class="vpad-btn" data-btn="cross">×</button><div></div>
                </div>
                <div class="vpad-stick" id="vpadRightStick"><div class="vpad-nub" id="vpadRightNub"></div></div>
            </div>
        </div>
    `;

    const root = containerEl.querySelector('#vpadRoot');
    window.addEventListener('keydown', (e) => {
        if (e.key === VIRTUAL_PAD_CONFIG.toggleKey) {
            e.preventDefault();
            VIRTUAL_PAD_CONFIG.visible = !VIRTUAL_PAD_CONFIG.visible;
            root.classList.toggle('hidden', !VIRTUAL_PAD_CONFIG.visible);
        }
    });

    // Bind digital buttons
    containerEl.querySelectorAll('[data-btn]').forEach((btn) => {
        const name = btn.dataset.btn;
        const setBtn = (down) => {
            rawInput.touchButtons[name] = down;
            btn.classList.toggle('active', down);
        };
        btn.addEventListener('pointerdown', (e) => { e.preventDefault(); btn.setPointerCapture(e.pointerId); setBtn(true); });
        btn.addEventListener('pointerup', () => setBtn(false));
        btn.addEventListener('pointercancel', () => setBtn(false));
    });

    // Bind analog sticks
    bindStick(containerEl.querySelector('#vpadLeftStick'), containerEl.querySelector('#vpadLeftNub'), (nx, ny) => {
        rawInput.touchLeftStick.x = nx;
        rawInput.touchLeftStick.y = -ny; // Up is +Z forward
    });
    bindStick(containerEl.querySelector('#vpadRightStick'), containerEl.querySelector('#vpadRightNub'), (nx, ny) => {
        rawInput.touchRightStick.x = nx;
        rawInput.touchRightStick.y = ny;
    });
}

function bindStick(baseEl, nubEl, onMove) {
    const maxR = 28;
    let activeId = null;

    const update = (clientX, clientY) => {
        const rect = baseEl.getBoundingClientRect();
        const dx = clientX - (rect.left + rect.width * 0.5);
        const dy = clientY - (rect.top + rect.height * 0.5);
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(dist, maxR);
        const angle = Math.atan2(dy, dx);
        const ox = Math.cos(angle) * clamped;
        const oy = Math.sin(angle) * clamped;

        nubEl.style.transform = `translate(${ox}px, ${oy}px)`;
        onMove(ox / maxR, oy / maxR);
    };

    baseEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        activeId = e.pointerId;
        baseEl.setPointerCapture(e.pointerId);
        update(e.clientX, e.clientY);
    });
    baseEl.addEventListener('pointermove', (e) => {
        if (e.pointerId === activeId) update(e.clientX, e.clientY);
    });
    const reset = (e) => {
        if (e.pointerId !== activeId) return;
        activeId = null;
        nubEl.style.transform = 'translate(0px, 0px)';
        onMove(0, 0);
    };
    baseEl.addEventListener('pointerup', reset);
    baseEl.addEventListener('pointercancel', reset);
}
