import asyncio
import time
from services.app.ecs_registry_server import create_registry
from services.app.network_server import broadcast_state

# Shared single-source-of-truth world state
server_registry = create_registry()

def movement_system(registry: dict, dt: float):
    speed = registry["speed"]
    max_x = registry["world_width"] - 10
    max_y = registry["world_height"] - 10

    for eid, inp in registry["inputs"].items():
        dx = float(inp["right"]) - float(inp["left"])
        dy = float(inp["down"]) - float(inp["up"])

        # Normalize diagonal movement
        if dx != 0.0 and dy != 0.0:
            dx *= 0.7071
            dy *= 0.7071

        vx = dx * speed
        vy = dy * speed
        registry["vel_x"][eid] = vx
        registry["vel_y"][eid] = vy

        nx = max(10.0, min(max_x, registry["pos_x"][eid] + vx * dt))
        ny = max(10.0, min(max_y, registry["pos_y"][eid] + vy * dt))
        registry["pos_x"][eid] = nx
        registry["pos_y"][eid] = ny

async def run_server_loop(registry: dict, tick_rate: int = 30):
    tick_duration = 1.0 / tick_rate
    last_time = time.perf_counter()

    while True:
        now = time.perf_counter()
        dt = now - last_time
        last_time = now

        movement_system(registry, dt)
        await broadcast_state(registry)

        elapsed = time.perf_counter() - now
        await asyncio.sleep(max(0.0, tick_duration - elapsed))
