import random

COLORS = ["#00ffcc", "#ff4d6d", "#ffd166", "#4cc9f0", "#c77dff", "#80ed99"]

def create_registry() -> dict:
    return {
        "next_id": 1,
        "world_width": 600,
        "world_height": 400,
        "speed": 220.0,
        # Connection mappings
        "ws_to_id": {},
        "id_to_ws": {},
        # Component arrays (indexed by entity_id)
        "pos_x": {},
        "pos_y": {},
        "vel_x": {},
        "vel_y": {},
        "color": {},
        "inputs": {},
    }

def spawn_player(registry: dict, websocket) -> int:
    eid = registry["next_id"]
    registry["next_id"] += 1

    registry["ws_to_id"][websocket] = eid
    registry["id_to_ws"][eid] = websocket

    registry["pos_x"][eid] = round(random.uniform(60, registry["world_width"] - 60), 1)
    registry["pos_y"][eid] = round(random.uniform(60, registry["world_height"] - 60), 1)
    registry["vel_x"][eid] = 0.0
    registry["vel_y"][eid] = 0.0
    registry["color"][eid] = COLORS[(eid - 1) % len(COLORS)]
    registry["inputs"][eid] = {"up": False, "down": False, "left": False, "right": False}
    return eid

def destroy_player(registry: dict, websocket) -> int | None:
    eid = registry["ws_to_id"].pop(websocket, None)
    if eid is None:
        return None

    registry["id_to_ws"].pop(eid, None)
    for store in ("pos_x", "pos_y", "vel_x", "vel_y", "color", "inputs"):
        registry[store].pop(eid, None)
    return eid
