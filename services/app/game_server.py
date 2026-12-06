# In services/app/game_server.py:
import asyncio
import math
import time
from services.app.ecs_registry_server import create_registry
from services.app.network_server import broadcast_state
from services.app.world_server import resolve_ground_y

server_registry = create_registry()

def movement_system(registry: dict, dt: float):
    base_speed = registry["walk_speed"]
    seed = registry["seed"]

    for eid, inp in registry["inputs"].items():
        if not registry["connected"].get(eid, False):
            continue

        yaw = inp.get("yaw", 0.0)
        registry["yaw"][eid] = yaw

        strafe = inp.get("move_x", 0.0)
        forward = inp.get("move_z", 0.0)
        mag = math.hypot(strafe, forward)
        if mag > 1.0:
            strafe /= mag
            forward /= mag

        speed = base_speed * (1.65 if inp.get("sprint") else 1.0)
        fwd_x, fwd_z = -math.sin(yaw), -math.cos(yaw)
        right_x, right_z = math.cos(yaw), -math.sin(yaw)

        vx = (fwd_x * forward + right_x * strafe) * speed
        vz = (fwd_z * forward + right_z * strafe) * speed

        registry["vel_x"][eid] = vx
        registry["vel_z"][eid] = vz

        nx = registry["pos_x"][eid] + vx * dt
        nz = registry["pos_z"][eid] + vz * dt
        ny = resolve_ground_y(seed, nx, registry["pos_y"][eid], nz, dt)

        registry["pos_x"][eid] = nx
        registry["pos_y"][eid] = ny
        registry["pos_z"][eid] = nz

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
