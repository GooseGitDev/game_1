import { applyServerSnapshot } from './ecsRegistryClient.js';

let socket = null;
let pingInterval = null;

export function connectSocket(registry) {
    const protocol = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
    const wsUrl = `${protocol}${window.location.host}/ws`;
    const statusEl = document.getElementById('status');

    socket = new WebSocket(wsUrl);

    socket.onopen = () => {
        registry.connected = true;
        if (statusEl) {
            statusEl.innerText = "Network Engine Status: Secured WebSocket Connected!";
            statusEl.style.color = "#00ffcc";
        }
        socket.send(JSON.stringify({ type: "AUTH", token: window.AUTH_TOKEN || null }));

        pingInterval = setInterval(() => {
            if (socket && socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({ type: "PING", t: performance.now() }));
            }
        }, 2000);
    };

    socket.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.type === "WELCOME") {
            registry.localId = String(data.id);
        } else if (data.type === "STATE") {
            applyServerSnapshot(registry, data.entities);
        } else if (data.type === "PONG") {
            registry.pingMs = Math.round(performance.now() - data.t);
        }
    };

    socket.onclose = () => {
        registry.connected = false;
        clearInterval(pingInterval);
        if (statusEl) {
            statusEl.innerText = "Network Engine Status: Closed Connection Event Pipeline.";
            statusEl.style.color = "#ff3333";
        }
    };
}

export function sendInputIfChanged(registry) {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;

    const serialized = JSON.stringify(registry.keys);
    if (serialized !== registry.lastSentKeys) {
        registry.lastSentKeys = serialized;
        socket.send(JSON.stringify({ type: "INPUT", keys: registry.keys }));
    }
}
