import random
from services.app.world_server import WORLD_SEED, get_terrain_height

SKIN_TONES = ["#f1c27d", "#e0ac69", "#c68642", "#8d5524", "#d8a48f"]
BODY_TYPES = ["adult_male", "adult_female", "child"]

def create_registry() -> dict:
    return {
        "seed": WORLD_SEED,
        "next_id": 1,
        "walk_speed": 4.5,  # 4.5 m/s realistic jog
        "ws_to_id": {},
        "id_to_ws": {},
        "account_to_id": {},
        # 3D Spatial & Archetype arrays (indexed by entity_id)
        "pos_x": {},
        "pos_y": {},
        "pos_z": {},
        "vel_x": {},
        "vel_z": {},
        "yaw": {},
        "layer": {},
        "connected": {},
        "race": {},
        "body_type": {},
        "skin_tone": {},
        "inputs": {},
    }

def spawn_or_link_player(registry: dict, websocket, account_id: str | None = None) -> int:
    if account_id and account_id in registry["account_to_id"]:
        eid = registry["account_to_id"][account_id]
        registry["ws_to_id"][websocket] = eid
        registry["id_to_ws"][eid] = websocket
        registry["connected"][eid] = True
        return eid

    eid = registry["next_id"]
    registry["next_id"] += 1
    if account_id:
        registry["account_to_id"][account_id] = eid

    registry["ws_to_id"][websocket] = eid
    registry["id_to_ws"][eid] = websocket

    sx = round(random.uniform(-12.0, 12.0), 2)
    sz = round(random.uniform(-12.0, 12.0), 2)
    registry["pos_x"][eid] = sx
    registry["pos_z"][eid] = sz
    registry["pos_y"][eid] = get_terrain_height(registry["seed"], sx, sz, 0)
    registry["vel_x"][eid] = 0.0
    registry["vel_z"][eid] = 0.0
    registry["yaw"][eid] = 0.0
    registry["layer"][eid] = 0
    registry["connected"][eid] = True
    registry["race"][eid] = "humanoid"
    registry["body_type"][eid] = BODY_TYPES[(eid - 1) % len(BODY_TYPES)]
    registry["skin_tone"][eid] = SKIN_TONES[(eid - 1) % len(SKIN_TONES)]
    registry["inputs"][eid] = {"move_x": 0.0, "move_z": 0.0, "yaw": 0.0, "sprint": False}
    return eid

def disconnect_player(registry: dict, websocket) -> int | None:
    eid = registry["ws_to_id"].pop(websocket, None)
    if eid is None:
        return None
    registry["id_to_ws"].pop(eid, None)
    registry["connected"][eid] = False
    registry["vel_x"][eid] = 0.0
    registry["vel_z"][eid] = 0.0
    registry["inputs"][eid] = {"move_x": 0.0, "move_z": 0.0, "yaw": registry["yaw"][eid], "sprint": False}
    return eid
