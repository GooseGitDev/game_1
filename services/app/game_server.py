import asyncio
import math
import time
import traceback
from services.app.ecs_registry_server import create_registry
from services.app.network_server import broadcast_state
from services.app.world_server import solve_character_move

server_registry = create_registry()

def movement_system(registry: dict, dt: float):
    base_speed = registry["walk_speed"]
    seed = registry["seed"]
    vel_y_store = registry.setdefault("vel_y", {})

    for eid, inp in list(registry["inputs"].items()):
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

        wish_vx = (fwd_x * forward + right_x * strafe) * speed
        wish_vz = (fwd_z * forward + right_z * strafe) * speed

        nx, ny, nz, vx, vy, vz, _grounded = solve_character_move(
            seed,
            registry["pos_x"][eid],
            registry["pos_y"][eid],
            registry["pos_z"][eid],
            registry["vel_x"][eid],
            vel_y_store.get(eid, 0.0),
            registry["vel_z"][eid],
            wish_vx,
            wish_vz,
            0.05,  # air_control (5% mid-air steering; future Agility/Acrobatics stat)
            dt,
        )
        registry["pos_x"][eid] = nx
        registry["pos_y"][eid] = ny
        registry["pos_z"][eid] = nz
        registry["vel_x"][eid] = vx
        vel_y_store[eid] = vy
        registry["vel_z"][eid] = vz

async def run_server_loop(registry: dict, tick_rate: int = 30):
    tick_duration = 1.0 / tick_rate
    last_time = time.perf_counter()
    while True:
        now = time.perf_counter()
        dt = min(0.1, now - last_time)
        last_time = now
        try:
            movement_system(registry, dt)
            await broadcast_state(registry)
        except Exception:
            traceback.print_exc()
        elapsed = time.perf_counter() - now
        await asyncio.sleep(max(0.0, tick_duration - elapsed))




















# # In services/app/game_server.py:
# import asyncio
# import math
# import time
# from services.app.ecs_registry_server import create_registry
# from services.app.network_server import broadcast_state
# # from services.app.world_server import resolve_ground_y
# from services.app.world_server import solve_character_move

# server_registry = create_registry()

# def movement_system(registry: dict, dt: float):
#     base_speed = registry["walk_speed"]
#     seed = registry["seed"]

#     for eid, inp in registry["inputs"].items():
#         if not registry["connected"].get(eid, False):
#             continue

#         yaw = inp.get("yaw", 0.0)
#         registry["yaw"][eid] = yaw

#         strafe = inp.get("move_x", 0.0)
#         forward = inp.get("move_z", 0.0)
#         mag = math.hypot(strafe, forward)
#         if mag > 1.0:
#             strafe /= mag
#             forward /= mag

#         speed = base_speed * (1.65 if inp.get("sprint") else 1.0)
#         fwd_x, fwd_z = -math.sin(yaw), -math.cos(yaw)
#         right_x, right_z = math.cos(yaw), -math.sin(yaw)

#         vx = (fwd_x * forward + right_x * strafe) * speed
#         vz = (fwd_z * forward + right_z * strafe) * speed

#         # registry["vel_x"][eid] = vx
#         # registry["vel_z"][eid] = vz

#         # nx = registry["pos_x"][eid] + vx * dt
#         # nz = registry["pos_z"][eid] + vz * dt
#         # ny = resolve_ground_y(seed, nx, registry["pos_y"][eid], nz, dt)

#         # registry["pos_x"][eid] = nx
#         # registry["pos_y"][eid] = ny
#         # registry["pos_z"][eid] = nz

#         nx, ny, nz, vx, vy, vz = solve_character_move(
#             seed,
#             registry["pos_x"][eid],
#             registry["pos_y"][eid],
#             registry["pos_z"][eid],
#             vx,
#             registry["vel_y"].get(eid, 0.0),
#             vz,
#             dt,
#         )
#         registry["pos_x"][eid] = nx
#         registry["pos_y"][eid] = ny
#         registry["pos_z"][eid] = nz
#         registry["vel_x"][eid] = vx
#         registry["vel_y"][eid] = vy
#         registry["vel_z"][eid] = vz



# async def run_server_loop(registry: dict, tick_rate: int = 30):
#     tick_duration = 1.0 / tick_rate
#     last_time = time.perf_counter()
#     while True:
#         now = time.perf_counter()
#         dt = now - last_time
#         last_time = now
#         movement_system(registry, dt)
#         await broadcast_state(registry)
#         elapsed = time.perf_counter() - now
#         await asyncio.sleep(max(0.0, tick_duration - elapsed))
