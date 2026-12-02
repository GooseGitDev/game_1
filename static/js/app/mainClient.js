import { createRegistry } from './ecsRegistryClient.js';
import { connectSocket } from './networkClient.js';
import { initInputListeners, startClientLoop } from './gameClient.js';
import { initDebugControls } from './debugClient.js';

export function initGame(user) {
    console.log("🚀 Game Application Initialization Engine Triggered Manually");

    const emailBadge = document.getElementById('game-user-email');
    const homeBtn = document.getElementById('return-home-btn');
    const logoutBtn = document.getElementById('game-logout-btn');
    const canvas = document.getElementById('gameCanvas');

    const localHome = (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
        ? "http://127.0.0.1:8080"
        : "https://landing-page-xlpu.onrender.com";

    if (homeBtn) homeBtn.href = localHome;

    if (!user) {
        if (emailBadge) emailBadge.innerText = "Verification Failure";
        alert("Session Expired or Untrusted Device Identity Status. Returning to Central Security Gateway.");
        window.location.href = localHome;
        return;
    }

    if (emailBadge) emailBadge.innerText = user.email;

    if (logoutBtn) {
        logoutBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            if (emailBadge) emailBadge.innerText = "Cleaning system pipeline...";
            try {
                if (window.supabaseClient) {
                    await window.supabaseClient.auth.signOut();
                }
            } catch (err) {
                console.warn("Storage sequence skipped or unmapped during network dump:", err);
            }
            localStorage.clear();
            sessionStorage.clear();
            window.location.replace(localHome + "?action=logout");
        });
    }

    if (canvas) {
        // Ensure canvas resolution matches server world bounds (600x400)
        canvas.width = 600;
        canvas.height = 400;

        const ctx = canvas.getContext('2d');
        if (ctx) {
            const registry = createRegistry();
            initDebugControls();
            initInputListeners(canvas, registry);
            connectSocket(registry);
            startClientLoop(canvas, ctx, registry);
        }
    }
}
