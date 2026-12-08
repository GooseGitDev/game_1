import random
from services.app.world_server import WORLD_SEED, find_spawn_y

SKIN_TONES = ["#f1c27d", "#e0ac69", "#c68642", "#8d5524", "#d8a48f"]
BODY_TYPES = ["adult_male", "adult_female", "child"]

def create_registry() -> dict:
    return {
        "seed": WORLD_SEED,
        "world_time": 0.28,  # 0.0=midnight, 0.25=sunrise, 0.5=noon, 0.75=sunset
        "next_id": 1,
        "walk_speed": 4.5,
        "ws_to_id": {},
        "id_to_ws": {},
        "account_to_id": {},
        # Unified Entity Component Arrays (indexed by entity_id)
        "kind": {},          # "character" | "item"
        "pos_x": {},
        "pos_y": {},
        "pos_z": {},
        "vel_x": {},
        "vel_z": {},
        "vel_y": {},
        "yaw": {},
        "pitch": {},
        "layer": {},
        "connected": {},
        # Character-specific fields
        "race": {},
        "body_type": {},
        "skin_tone": {},
        "held_item": {},     # entity_id of equipped right-hand item or None
        "left_hand": {},     # entity_id of equipped left-hand item (e.g. torch) or None
        "inventory": {},     # list of item entity_ids
        "inputs": {},
        # Item-specific fields
        "item_type": {},     # "crossbow" | "pickaxe" | "torch"
        "item_state": {},    # "world" | "equipped" | "equipped_left" | "inventory"
        "owner_id": {},      # entity_id of holder or None
    }

def seed_initial_world_entities(registry: dict):
    """Spawns initial crossbows, pickaxes, torches, and an idle NPC near world origin."""
    if registry["next_id"] > 1:
        return
    for pos in [(2.5, -3.0), (-4.0, -5.0), (5.0, 4.0)]:
        spawn_world_item(registry, "crossbow", pos[0], pos[1], 0)
    for pos in [(-2.0, -2.5), (1.8, 2.2), (-3.5, 3.0), (4.0, -1.5)]:
        spawn_world_item(registry, "pickaxe", pos[0], pos[1], 0)
    for pos in [(1.5, -1.8), (-1.5, -3.5), (3.2, 1.5)]:
        spawn_world_item(registry, "torch", pos[0], pos[1], 0)
    spawn_character(registry, sx=0.0, sz=-8.0, connected=False)

def spawn_world_item(registry: dict, item_type: str, x: float, z: float, layer: int = 0) -> int:
    eid = registry["next_id"]
    registry["next_id"] += 1
    registry["kind"][eid] = "item"
    registry["item_type"][eid] = item_type
    registry["item_state"][eid] = "world"
    registry["owner_id"][eid] = None
    registry["pos_x"][eid] = round(x, 2)
    registry["pos_z"][eid] = round(z, 2)
    registry["pos_y"][eid] = find_spawn_y(registry["seed"], x, z)
    registry["vel_x"][eid] = 0.0
    registry["vel_z"][eid] = 0.0
    registry["vel_y"][eid] = 0.0
    registry["yaw"][eid] = round(random.uniform(0, 6.28), 2)
    registry["pitch"][eid] = 0.0
    registry["layer"][eid] = layer
    registry["connected"][eid] = False
    return eid

def spawn_character(registry: dict, sx: float | None = None, sz: float | None = None, connected: bool = True) -> int:
    eid = registry["next_id"]
    registry["next_id"] += 1
    x = round(random.uniform(-6.0, 6.0), 2) if sx is None else sx
    z = round(random.uniform(-6.0, 6.0), 2) if sz is None else sz

    registry["kind"][eid] = "character"
    registry["pos_x"][eid] = x
    registry["pos_z"][eid] = z
    registry["pos_y"][eid] = find_spawn_y(registry["seed"], x, z)
    registry["vel_x"][eid] = 0.0
    registry["vel_z"][eid] = 0.0
    registry["vel_y"][eid] = 0.0
    registry["yaw"][eid] = 0.0
    registry["pitch"][eid] = 0.0
    registry["layer"][eid] = 0
    registry["connected"][eid] = connected
    registry["race"][eid] = "humanoid"
    registry["body_type"][eid] = BODY_TYPES[(eid - 1) % len(BODY_TYPES)]
    registry["skin_tone"][eid] = SKIN_TONES[(eid - 1) % len(SKIN_TONES)]
    registry["held_item"][eid] = None
    registry["left_hand"][eid] = None
    registry["inventory"][eid] = []
    registry["inputs"][eid] = {"move_x": 0.0, "move_z": 0.0, "yaw": 0.0, "pitch": 0.0, "sprint": False}
    return eid

def spawn_or_link_player(registry: dict, websocket, account_id: str | None = None) -> int:
    seed_initial_world_entities(registry)
    if account_id and account_id in registry["account_to_id"]:
        eid = registry["account_to_id"][account_id]
        registry["ws_to_id"][websocket] = eid
        registry["id_to_ws"][eid] = websocket
        registry["connected"][eid] = True
        return eid

    eid = spawn_character(registry, connected=True)
    if account_id:
        registry["account_to_id"][account_id] = eid
    registry["ws_to_id"][websocket] = eid
    registry["id_to_ws"][eid] = websocket
    return eid

def disconnect_player(registry: dict, websocket) -> int | None:
    eid = registry["ws_to_id"].pop(websocket, None)
    if eid is None:
        return None
    registry["id_to_ws"].pop(eid, None)
    registry["connected"][eid] = False
    registry["vel_x"][eid] = 0.0
    registry["vel_z"][eid] = 0.0
    registry["vel_y"][eid] = 0.0
    registry["inputs"][eid] = {"move_x": 0.0, "move_z": 0.0, "yaw": registry["yaw"][eid], "pitch": 0.0, "sprint": False}
    return eid












# import random
# from services.app.world_server import WORLD_SEED, find_spawn_y

# SKIN_TONES = ["#f1c27d", "#e0ac69", "#c68642", "#8d5524", "#d8a48f"]
# BODY_TYPES = ["adult_male", "adult_female", "child"]

# def create_registry() -> dict:
#     return {
#         "seed": WORLD_SEED,
#         "next_id": 1,
#         "walk_speed": 4.5,
#         "ws_to_id": {},
#         "id_to_ws": {},
#         "account_to_id": {},
#         # Unified Entity Component Arrays (indexed by entity_id)
#         "kind": {},          # "character" | "item"
#         "pos_x": {},
#         "pos_y": {},
#         "pos_z": {},
#         "vel_x": {},
#         "vel_z": {},
#         "vel_y": {},
#         "yaw": {},
#         "pitch": {},
#         "layer": {},
#         "connected": {},
#         # Character-specific fields
#         "race": {},
#         "body_type": {},
#         "skin_tone": {},
#         "held_item": {},     # entity_id of equipped right-hand item or None
#         "inventory": {},     # list of item entity_ids
#         "inputs": {},
#         # Item-specific fields
#         "item_type": {},     # e.g. "crossbow"
#         "item_state": {},    # "world" | "equipped" | "inventory"
#         "owner_id": {},      # entity_id of holder or None
#     }

# def seed_initial_world_entities(registry: dict):
#     """Spawns initial crossbows, pickaxes, and an idle NPC near world origin."""
#     if registry["next_id"] > 1:
#         return
#     for pos in [(2.5, -3.0), (-4.0, -5.0), (5.0, 4.0)]:
#         spawn_world_item(registry, "crossbow", pos[0], pos[1], 0)
#     for pos in [(-2.0, -2.5), (1.8, 2.2), (-3.5, 3.0), (4.0, -1.5)]:
#         spawn_world_item(registry, "pickaxe", pos[0], pos[1], 0)
#     spawn_character(registry, sx=0.0, sz=-8.0, connected=False)

# def spawn_world_item(registry: dict, item_type: str, x: float, z: float, layer: int = 0) -> int:
#     eid = registry["next_id"]
#     registry["next_id"] += 1
#     registry["kind"][eid] = "item"
#     registry["item_type"][eid] = item_type
#     registry["item_state"][eid] = "world"
#     registry["owner_id"][eid] = None
#     registry["pos_x"][eid] = round(x, 2)
#     registry["pos_z"][eid] = round(z, 2)
#     registry["pos_y"][eid] = find_spawn_y(registry["seed"], x, z)
#     registry["vel_x"][eid] = 0.0
#     registry["vel_z"][eid] = 0.0
#     registry["vel_y"][eid] = 0.0
#     registry["yaw"][eid] = round(random.uniform(0, 6.28), 2)
#     registry["pitch"][eid] = 0.0
#     registry["layer"][eid] = layer
#     registry["connected"][eid] = False
#     return eid

# def spawn_character(registry: dict, sx: float | None = None, sz: float | None = None, connected: bool = True) -> int:
#     eid = registry["next_id"]
#     registry["next_id"] += 1
#     x = round(random.uniform(-6.0, 6.0), 2) if sx is None else sx
#     z = round(random.uniform(-6.0, 6.0), 2) if sz is None else sz

#     registry["kind"][eid] = "character"
#     registry["pos_x"][eid] = x
#     registry["pos_z"][eid] = z
#     registry["pos_y"][eid] = find_spawn_y(registry["seed"], x, z)
#     registry["vel_x"][eid] = 0.0
#     registry["vel_z"][eid] = 0.0
#     registry["vel_y"][eid] = 0.0
#     registry["yaw"][eid] = 0.0
#     registry["pitch"][eid] = 0.0
#     registry["layer"][eid] = 0
#     registry["connected"][eid] = connected
#     registry["race"][eid] = "humanoid"
#     registry["body_type"][eid] = BODY_TYPES[(eid - 1) % len(BODY_TYPES)]
#     registry["skin_tone"][eid] = SKIN_TONES[(eid - 1) % len(SKIN_TONES)]
#     registry["held_item"][eid] = None
#     registry["inventory"][eid] = []
#     registry["inputs"][eid] = {"move_x": 0.0, "move_z": 0.0, "yaw": 0.0, "pitch": 0.0, "sprint": False}
#     return eid

# def spawn_or_link_player(registry: dict, websocket, account_id: str | None = None) -> int:
#     seed_initial_world_entities(registry)
#     if account_id and account_id in registry["account_to_id"]:
#         eid = registry["account_to_id"][account_id]
#         registry["ws_to_id"][websocket] = eid
#         registry["id_to_ws"][eid] = websocket
#         registry["connected"][eid] = True
#         return eid

#     eid = spawn_character(registry, connected=True)
#     if account_id:
#         registry["account_to_id"][account_id] = eid
#     registry["ws_to_id"][websocket] = eid
#     registry["id_to_ws"][eid] = websocket
#     return eid

# def disconnect_player(registry: dict, websocket) -> int | None:
#     eid = registry["ws_to_id"].pop(websocket, None)
#     if eid is None:
#         return None
#     registry["id_to_ws"].pop(eid, None)
#     registry["connected"][eid] = False
#     registry["vel_x"][eid] = 0.0
#     registry["vel_z"][eid] = 0.0
#     registry["vel_y"][eid] = 0.0
#     registry["inputs"][eid] = {"move_x": 0.0, "move_z": 0.0, "yaw": registry["yaw"][eid], "pitch": 0.0, "sprint": False}
#     return eid
