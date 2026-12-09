
// static/js/app/networkClient.js
import { applyServerSnapshot } from './ecsRegistryClient.js';
import { applyTerrainEdit, getAppliedEditCount } from './worldClient.js';

let socket = null;
let pingInterval = null;
let lastInputSendTime = 0;

export function connectSocket(registry) {
    const protocol = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
    const wsUrl = `${protocol}${window.location.host}/ws`;
    const statusEl = document.getElementById('status');

    socket = new WebSocket(wsUrl);

    socket.onopen = () => {
        registry.connected = true;
        if (statusEl) {
            statusEl.innerText = "Network Engine Status: Secured 3D WebSocket Connected!";
            statusEl.style.color = "#00ffcc";
        }
        socket.send(JSON.stringify({
            type: "AUTH",
            userId: registry.auth?.userId || null,
            token: registry.auth?.token || null
        }));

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
            if (data.seed !== undefined) registry.seed = data.seed;
            if (Array.isArray(data.edits)) {
                for (const ed of data.edits) applyTerrainEdit(ed);
            }
        } else if (data.type === "SYNC_EDITS") {
            if (Array.isArray(data.edits)) {
                for (const ed of data.edits) applyTerrainEdit(ed);
            }
        } else if (data.type === "STATE") {
            if (typeof data.time === "number") registry.worldTime = data.time;
            applyServerSnapshot(registry, data.entities);
            if (typeof data.editCount === "number" && data.editCount > getAppliedEditCount()) {
                socket.send(JSON.stringify({ type: "REQUEST_EDITS" }));
            }
        } else if (data.type === "SWING") {
            registry.activeSwings[String(data.actorId)] = performance.now();
            if (data.edit) applyTerrainEdit(data.edit);
        } else if (data.type === "SHOT") {
            registry.lastShot = data;
            registry.shotTracers.push({ start: data.start, end: data.end, hit: data.hitId !== null, expires: performance.now() + 1500 });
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

export function sendNetworkActions(registry, aimRay) {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;

    const now = performance.now();
    const lid = registry.localId;
    const mxVal = registry.freeCamDetached ? 0 : registry.input.moveX;
    const mzVal = registry.freeCamDetached ? 0 : registry.input.moveZ;

    const packet = {
        type: "INPUT",
        mx: Number(mxVal.toFixed(2)),
        mz: Number(mzVal.toFixed(2)),
        yaw: Number(registry.cameraYaw.toFixed(3)),
        pitch: Number(registry.cameraPitch.toFixed(3)),
        nyaw: Number((registry.freeLookYaw || 0).toFixed(3)),
        npitch: Number((registry.freeLookPitch || 0).toFixed(3)),
        sprint: registry.input.sprint,
        x: lid && registry.posX[lid] !== undefined ? Number(registry.posX[lid].toFixed(3)) : null,
        y: lid && registry.posY[lid] !== undefined ? Number(registry.posY[lid].toFixed(3)) : null,
        z: lid && registry.posZ[lid] !== undefined ? Number(registry.posZ[lid].toFixed(3)) : null,
        vx: lid ? Number((registry.velX[lid] || 0).toFixed(2)) : 0,
        vz: lid ? Number((registry.velZ[lid] || 0).toFixed(2)) : 0
    };
    const serialized = JSON.stringify(packet);
    if (serialized !== registry.lastSentPacket && (now - lastInputSendTime) >= 33) {
        registry.lastSentPacket = serialized;
        lastInputSendTime = now;
        socket.send(serialized);
    }

    const ev = registry.input.events;
    if (ev.interactTap || ev.interactHold) {
        socket.send(JSON.stringify({
            type: "INTERACT",
            mode: ev.interactHold ? "hold" : "tap",
            targetId: registry.aimTarget?.id || null
        }));
    }
    if (ev.dropHold) {
        socket.send(JSON.stringify({ type: "DROP" }));
    }
    if (ev.fireTrigger && aimRay) {
        socket.send(JSON.stringify({ type: "FIRE", origin: aimRay.origin, dir: aimRay.dir }));
    }
}

export function sendDebugUpdate(changes) {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify({ type: "DEBUG_SET", ...changes }));
}



























// // static/js/app/networkClient.js
// import { applyServerSnapshot } from './ecsRegistryClient.js';
// import { applyTerrainEdit, getAppliedEditCount } from './worldClient.js';

// let socket = null;
// let pingInterval = null;
// let lastInputSendTime = 0;

// export function connectSocket(registry) {
//     const protocol = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
//     const wsUrl = `${protocol}${window.location.host}/ws`;
//     const statusEl = document.getElementById('status');

//     socket = new WebSocket(wsUrl);

//     socket.onopen = () => {
//         registry.connected = true;
//         if (statusEl) {
//             statusEl.innerText = "Network Engine Status: Secured 3D WebSocket Connected!";
//             statusEl.style.color = "#00ffcc";
//         }
//         socket.send(JSON.stringify({
//             type: "AUTH",
//             userId: registry.auth?.userId || null,
//             token: registry.auth?.token || null
//         }));

//         pingInterval = setInterval(() => {
//             if (socket && socket.readyState === WebSocket.OPEN) {
//                 socket.send(JSON.stringify({ type: "PING", t: performance.now() }));
//             }
//         }, 2000);
//     };

//     socket.onmessage = (event) => {
//         const data = JSON.parse(event.data);
//         if (data.type === "WELCOME") {
//             registry.localId = String(data.id);
//             if (data.seed !== undefined) registry.seed = data.seed;
//             if (Array.isArray(data.edits)) {
//                 for (const ed of data.edits) applyTerrainEdit(ed);
//             }
//         } else if (data.type === "SYNC_EDITS") {
//             if (Array.isArray(data.edits)) {
//                 for (const ed of data.edits) applyTerrainEdit(ed);
//             }
//         } else if (data.type === "STATE") {
//             if (typeof data.time === "number") registry.worldTime = data.time;
//             applyServerSnapshot(registry, data.entities);
//             if (typeof data.editCount === "number" && data.editCount > getAppliedEditCount()) {
//                 socket.send(JSON.stringify({ type: "REQUEST_EDITS" }));
//             }
//         } else if (data.type === "SWING") {
//             registry.activeSwings[String(data.actorId)] = performance.now();
//             if (data.edit) applyTerrainEdit(data.edit);
//         } else if (data.type === "SHOT") {
//             registry.lastShot = data;
//             registry.shotTracers.push({ start: data.start, end: data.end, hit: data.hitId !== null, expires: performance.now() + 1500 });
//         } else if (data.type === "PONG") {
//             registry.pingMs = Math.round(performance.now() - data.t);
//         }
//     };

//     socket.onclose = () => {
//         registry.connected = false;
//         clearInterval(pingInterval);
//         if (statusEl) {
//             statusEl.innerText = "Network Engine Status: Closed Connection Event Pipeline.";
//             statusEl.style.color = "#ff3333";
//         }
//     };
// }

// // export function sendNetworkActions(registry, aimRay) {
// //     if (!socket || socket.readyState !== WebSocket.OPEN) return;

// //     const now = performance.now();
// //     const lid = registry.localId;
// //     const packet = {
// //         type: "INPUT",
// //         mx: Number(registry.input.moveX.toFixed(2)),
// //         mz: Number(registry.input.moveZ.toFixed(2)),
// //         yaw: Number(registry.cameraYaw.toFixed(3)),
// //         pitch: Number(registry.cameraPitch.toFixed(3)),
// //         sprint: registry.input.sprint,
// //         x: lid && registry.posX[lid] !== undefined ? Number(registry.posX[lid].toFixed(3)) : null,
// //         y: lid && registry.posY[lid] !== undefined ? Number(registry.posY[lid].toFixed(3)) : null,
// //         z: lid && registry.posZ[lid] !== undefined ? Number(registry.posZ[lid].toFixed(3)) : null,
// //         vx: lid ? Number((registry.velX[lid] || 0).toFixed(2)) : 0,
// //         vz: lid ? Number((registry.velZ[lid] || 0).toFixed(2)) : 0
// //     };
// //     const serialized = JSON.stringify(packet);
// //     if (serialized !== registry.lastSentPacket && (now - lastInputSendTime) >= 33) {
// //         registry.lastSentPacket = serialized;
// //         lastInputSendTime = now;
// //         socket.send(serialized);
// //     }

// //     const ev = registry.input.events;
// //     if (ev.interactTap || ev.interactHold) {
// //         socket.send(JSON.stringify({
// //             type: "INTERACT",
// //             mode: ev.interactHold ? "hold" : "tap",
// //             targetId: registry.aimTarget?.id || null
// //         }));
// //     }
// //     if (ev.dropHold) {
// //         socket.send(JSON.stringify({ type: "DROP" }));
// //     }
// //     if (ev.fireTrigger && aimRay) {
// //         socket.send(JSON.stringify({ type: "FIRE", origin: aimRay.origin, dir: aimRay.dir }));
// //     }
// // }


// export function sendNetworkActions(registry, aimRay) {
//     if (!socket || socket.readyState !== WebSocket.OPEN) return;

//     const now = performance.now();
//     const lid = registry.localId;
//     const packet = {
//         type: "INPUT",
//         mx: Number(registry.input.moveX.toFixed(2)),
//         mz: Number(registry.input.moveZ.toFixed(2)),
//         yaw: Number(registry.cameraYaw.toFixed(3)),
//         pitch: Number(registry.cameraPitch.toFixed(3)),
//         nyaw: Number((registry.freeLookYaw || 0).toFixed(3)),
//         npitch: Number((registry.freeLookPitch || 0).toFixed(3)),
//         sprint: registry.input.sprint,
//         x: lid && registry.posX[lid] !== undefined ? Number(registry.posX[lid].toFixed(3)) : null,
//         y: lid && registry.posY[lid] !== undefined ? Number(registry.posY[lid].toFixed(3)) : null,
//         z: lid && registry.posZ[lid] !== undefined ? Number(registry.posZ[lid].toFixed(3)) : null,
//         vx: lid ? Number((registry.velX[lid] || 0).toFixed(2)) : 0,
//         vz: lid ? Number((registry.velZ[lid] || 0).toFixed(2)) : 0
//     };
//     const serialized = JSON.stringify(packet);
//     if (serialized !== registry.lastSentPacket && (now - lastInputSendTime) >= 33) {
//         registry.lastSentPacket = serialized;
//         lastInputSendTime = now;
//         socket.send(serialized);
//     }

//     const ev = registry.input.events;
//     if (ev.interactTap || ev.interactHold) {
//         socket.send(JSON.stringify({
//             type: "INTERACT",
//             mode: ev.interactHold ? "hold" : "tap",
//             targetId: registry.aimTarget?.id || null
//         }));
//     }
//     if (ev.dropHold) {
//         socket.send(JSON.stringify({ type: "DROP" }));
//     }
//     if (ev.fireTrigger && aimRay) {
//         socket.send(JSON.stringify({ type: "FIRE", origin: aimRay.origin, dir: aimRay.dir }));
//     }
// }



// export function sendDebugUpdate(changes) {
//     if (!socket || socket.readyState !== WebSocket.OPEN) return;
//     socket.send(JSON.stringify({ type: "DEBUG_SET", ...changes }));
// }














/////////////////////////////////////////////








// import { applyServerSnapshot } from './ecsRegistryClient.js';
// import { applyTerrainEdit, getAppliedEditCount } from './worldClient.js';

// let socket = null;
// let pingInterval = null;
// let lastInputSendTime = 0;

// export function connectSocket(registry) {
//     const protocol = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
//     const wsUrl = `${protocol}${window.location.host}/ws`;
//     const statusEl = document.getElementById('status');

//     socket = new WebSocket(wsUrl);

//     socket.onopen = () => {
//         registry.connected = true;
//         if (statusEl) {
//             statusEl.innerText = "Network Engine Status: Secured 3D WebSocket Connected!";
//             statusEl.style.color = "#00ffcc";
//         }
//         socket.send(JSON.stringify({
//             type: "AUTH",
//             userId: registry.auth?.userId || null,
//             token: registry.auth?.token || null
//         }));

//         pingInterval = setInterval(() => {
//             if (socket && socket.readyState === WebSocket.OPEN) {
//                 socket.send(JSON.stringify({ type: "PING", t: performance.now() }));
//             }
//         }, 2000);
//     };

//     socket.onmessage = (event) => {
//         const data = JSON.parse(event.data);
//         if (data.type === "WELCOME") {
//             registry.localId = String(data.id);
//             if (data.seed !== undefined) registry.seed = data.seed;
//             if (Array.isArray(data.edits)) {
//                 for (const ed of data.edits) applyTerrainEdit(ed);
//             }
//         } else if (data.type === "SYNC_EDITS") {
//             if (Array.isArray(data.edits)) {
//                 for (const ed of data.edits) applyTerrainEdit(ed);
//             }
//         } else if (data.type === "STATE") {
//             applyServerSnapshot(registry, data.entities);
//             if (typeof data.editCount === "number" && data.editCount > getAppliedEditCount()) {
//                 socket.send(JSON.stringify({ type: "REQUEST_EDITS" }));
//             }
//         } else if (data.type === "SWING") {
//             registry.activeSwings[String(data.actorId)] = performance.now();
//             if (data.edit) applyTerrainEdit(data.edit);
//         } else if (data.type === "SHOT") {
//             registry.lastShot = data;
//             registry.shotTracers.push({ start: data.start, end: data.end, hit: data.hitId !== null, expires: performance.now() + 1500 });
//         } else if (data.type === "PONG") {
//             registry.pingMs = Math.round(performance.now() - data.t);
//         }
//     };

//     socket.onclose = () => {
//         registry.connected = false;
//         clearInterval(pingInterval);
//         if (statusEl) {
//             statusEl.innerText = "Network Engine Status: Closed Connection Event Pipeline.";
//             statusEl.style.color = "#ff3333";
//         }
//     };
// }

// export function sendNetworkActions(registry, aimRay) {
//     if (!socket || socket.readyState !== WebSocket.OPEN) return;

//     const now = performance.now();
//     // const packet = {
//     //     type: "INPUT",
//     //     mx: Number(registry.input.moveX.toFixed(2)),
//     //     mz: Number(registry.input.moveZ.toFixed(2)),
//     //     yaw: Number(registry.cameraYaw.toFixed(3)),
//     //     pitch: Number(registry.cameraPitch.toFixed(3)),
//     //     sprint: registry.input.sprint
//     // };

//     const lid = registry.localId;
//     const packet = {
//         type: "INPUT",
//         mx: Number(registry.input.moveX.toFixed(2)),
//         mz: Number(registry.input.moveZ.toFixed(2)),
//         yaw: Number(registry.cameraYaw.toFixed(3)),
//         pitch: Number(registry.cameraPitch.toFixed(3)),
//         sprint: registry.input.sprint,
//         x: lid ? Number(registry.posX[lid].toFixed(3)) : null,
//         y: lid ? Number(registry.posY[lid].toFixed(3)) : null,
//         z: lid ? Number(registry.posZ[lid].toFixed(3)) : null,
//         vx: lid ? Number((registry.velX[lid] || 0).toFixed(2)) : 0,
//         vz: lid ? Number((registry.velZ[lid] || 0).toFixed(2)) : 0
//     };


//     const serialized = JSON.stringify(packet);
//     if (serialized !== registry.lastSentPacket && (now - lastInputSendTime) >= 33) {
//         registry.lastSentPacket = serialized;
//         lastInputSendTime = now;
//         socket.send(serialized);
//     }

//     const ev = registry.input.events;
//     if (ev.interactTap || ev.interactHold) {
//         socket.send(JSON.stringify({
//             type: "INTERACT",
//             mode: ev.interactHold ? "hold" : "tap",
//             targetId: registry.aimTarget?.id || null
//         }));
//     }
//     if (ev.dropHold) {
//         socket.send(JSON.stringify({ type: "DROP" }));
//     }
//     if (ev.fireTrigger && aimRay) {
//         socket.send(JSON.stringify({ type: "FIRE", origin: aimRay.origin, dir: aimRay.dir }));
//     }
// }






// // static/js/app/networkClient.js (Sends Interact, Drop, Fire & Logs Shot Results)
// import { applyServerSnapshot } from './ecsRegistryClient.js';

// let socket = null;
// let pingInterval = null;

// let lastInputSendTime = 0;


// export function connectSocket(registry) {
//     const protocol = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
//     const wsUrl = `${protocol}${window.location.host}/ws`;
//     const statusEl = document.getElementById('status');

//     socket = new WebSocket(wsUrl);

//     socket.onopen = () => {
//         registry.connected = true;
//         if (statusEl) {
//             statusEl.innerText = "Network Engine Status: Secured 3D WebSocket Connected!";
//             statusEl.style.color = "#00ffcc";
//         }
//         socket.send(JSON.stringify({
//             type: "AUTH",
//             userId: registry.auth?.userId || null,
//             token: registry.auth?.token || null
//         }));

//         pingInterval = setInterval(() => {
//             if (socket && socket.readyState === WebSocket.OPEN) {
//                 socket.send(JSON.stringify({ type: "PING", t: performance.now() }));
//             }
//         }, 2000);
//     };

//     socket.onmessage = (event) => {
//         const data = JSON.parse(event.data);
//         if (data.type === "WELCOME") {
//             registry.localId = String(data.id);
//             if (data.seed !== undefined) registry.seed = data.seed;
//         } else if (data.type === "STATE") {
//             applyServerSnapshot(registry, data.entities);
//         } else if (data.type === "SWING") {
//         registry.activeSwings[String(data.actorId)] = performance.now();
//         } else if (data.type === "SHOT") {
//             registry.lastShot = data;
//             registry.shotTracers.push({ start: data.start, end: data.end, hit: data.hitId !== null, expires: performance.now() + 1500 });
//         } else if (data.type === "PONG") {
//             registry.pingMs = Math.round(performance.now() - data.t);
//         }
//     };

//     socket.onclose = () => {
//         registry.connected = false;
//         clearInterval(pingInterval);
//         if (statusEl) {
//             statusEl.innerText = "Network Engine Status: Closed Connection Event Pipeline.";
//             statusEl.style.color = "#ff3333";
//         }
//     };
// }

// // export function sendNetworkActions(registry, aimRay) {
// //     if (!socket || socket.readyState !== WebSocket.OPEN) return;

// //     const packet = {
// //         type: "INPUT",
// //         mx: Number(registry.input.moveX.toFixed(2)),
// //         mz: Number(registry.input.moveZ.toFixed(2)),
// //         yaw: Number(registry.cameraYaw.toFixed(3)),
// //         pitch: Number(registry.cameraPitch.toFixed(3)),
// //         sprint: registry.input.sprint
// //     };
// //     const serialized = JSON.stringify(packet);
// //     if (serialized !== registry.lastSentPacket) {
// //         registry.lastSentPacket = serialized;
// //         socket.send(serialized);
// //     }

// //     const ev = registry.input.events;
// //     if (ev.interactTap || ev.interactHold) {
// //         socket.send(JSON.stringify({
// //             type: "INTERACT",
// //             mode: ev.interactHold ? "hold" : "tap",
// //             targetId: registry.aimTarget?.id || null
// //         }));
// //     }
// //     if (ev.dropHold) {
// //         socket.send(JSON.stringify({ type: "DROP" }));
// //     }
// //     if (ev.fireTrigger && aimRay) {
// //         socket.send(JSON.stringify({ type: "FIRE", origin: aimRay.origin, dir: aimRay.dir }));
// //     }
// // }
// export function sendNetworkActions(registry, aimRay) {
//     if (!socket || socket.readyState !== WebSocket.OPEN) return;

//     const now = performance.now();
//     const packet = {
//         type: "INPUT",
//         mx: Number(registry.input.moveX.toFixed(2)),
//         mz: Number(registry.input.moveZ.toFixed(2)),
//         yaw: Number(registry.cameraYaw.toFixed(3)),
//         pitch: Number(registry.cameraPitch.toFixed(3)),
//         sprint: registry.input.sprint
//     };
//     const serialized = JSON.stringify(packet);
//     if (serialized !== registry.lastSentPacket && (now - lastInputSendTime) >= 33) {
//         registry.lastSentPacket = serialized;
//         lastInputSendTime = now;
//         socket.send(serialized);
//     }

//     const ev = registry.input.events;
//     if (ev.interactTap || ev.interactHold) {
//         socket.send(JSON.stringify({
//             type: "INTERACT",
//             mode: ev.interactHold ? "hold" : "tap",
//             targetId: registry.aimTarget?.id || null
//         }));
//     }
//     if (ev.dropHold) {
//         socket.send(JSON.stringify({ type: "DROP" }));
//     }
//     if (ev.fireTrigger && aimRay) {
//         socket.send(JSON.stringify({ type: "FIRE", origin: aimRay.origin, dir: aimRay.dir }));
//     }
// }