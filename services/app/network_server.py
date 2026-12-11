
import json
import math
from fastapi import WebSocket
from services.app.ecs_registry_server import spawn_or_link_player, disconnect_player
from services.app.world_server import find_spawn_y, terrain_edits, raycast_terrain_hit, add_terrain_edit

async def on_connect(registry: dict, websocket: WebSocket):
    await websocket.accept()
    eid = spawn_or_link_player(registry, websocket)
    print(f"📡 Entity #{eid} connected")
    all_edits = [ed for ed_list in terrain_edits.values() for ed in ed_list]
    await websocket.send_json({"type": "WELCOME", "id": eid, "seed": registry["seed"], "edits": all_edits})

def on_disconnect(registry: dict, websocket: WebSocket):
    eid = disconnect_player(registry, websocket)
    if eid is not None:
        print(f"💤 Entity #{eid} disconnected (persisting in world)")

# async def on_message(registry: dict, websocket: WebSocket, raw_text: str):
#     eid = registry["ws_to_id"].get(websocket)
#     if eid is None:
#         return
#     try:
#         packet = json.loads(raw_text)
#     except json.JSONDecodeError:
#         return

#     msg_type = packet.get("type")
#     if msg_type == "AUTH":
#         account_id = packet.get("userId")
#         if account_id:
#             disconnect_player(registry, websocket)
#             eid = spawn_or_link_player(registry, websocket, account_id)
#             all_edits = [ed for ed_list in terrain_edits.values() for ed in ed_list]
#             await websocket.send_json({"type": "WELCOME", "id": eid, "seed": registry["seed"], "edits": all_edits})

#     elif msg_type == "INPUT" and eid in registry["inputs"]:
#         inp = registry["inputs"][eid]
#         inp["move_x"] = max(-1.0, min(1.0, float(packet.get("mx", 0.0))))
#         inp["move_z"] = max(-1.0, min(1.0, float(packet.get("mz", 0.0))))
#         inp["yaw"] = float(packet.get("yaw", inp["yaw"]))
#         inp["pitch"] = float(packet.get("pitch", 0.0))
#         inp["sprint"] = bool(packet.get("sprint", False))
#         if packet.get("x") is not None and packet.get("y") is not None and packet.get("z") is not None:
#             inp["bvh_pos"] = (float(packet["x"]), float(packet["y"]), float(packet["z"]))
#             inp["bvh_vel"] = (float(packet.get("vx", 0.0)), float(packet.get("vz", 0.0)))

#     elif msg_type == "INTERACT":
#         handle_interact(registry, eid, packet.get("mode", "tap"), packet.get("targetId"))

#     elif msg_type == "DROP":
#         handle_drop(registry, eid)

#     elif msg_type == "FIRE":
#         await handle_fire(registry, eid, packet.get("origin"), packet.get("dir"))

#     elif msg_type == "REQUEST_EDITS":
#         all_edits = [ed for ed_list in terrain_edits.values() for ed in ed_list]
#         await websocket.send_json({"type": "SYNC_EDITS", "edits": all_edits})

#     elif msg_type == "PING":
#         await websocket.send_json({"type": "PONG", "t": packet.get("t", 0)})


async def on_message(registry: dict, websocket: WebSocket, raw_text: str):
    eid = registry["ws_to_id"].get(websocket)
    if eid is None:
        return
    try:
        packet = json.loads(raw_text)
    except json.JSONDecodeError:
        return

    msg_type = packet.get("type")
    if msg_type == "AUTH":
        account_id = packet.get("userId")
        if account_id:
            disconnect_player(registry, websocket)
            eid = spawn_or_link_player(registry, websocket, account_id)
            all_edits = [ed for ed_list in terrain_edits.values() for ed in ed_list]
            await websocket.send_json({"type": "WELCOME", "id": eid, "seed": registry["seed"], "edits": all_edits})

    elif msg_type == "INPUT" and eid in registry["inputs"]:
        inp = registry["inputs"][eid]
        inp["move_x"] = max(-1.0, min(1.0, float(packet.get("mx", 0.0))))
        inp["move_z"] = max(-1.0, min(1.0, float(packet.get("mz", 0.0))))
        inp["yaw"] = float(packet.get("yaw", inp["yaw"]))
        inp["pitch"] = float(packet.get("pitch", 0.0))
        inp["neck_yaw"] = max(-2.1, min(2.1, float(packet.get("nyaw", 0.0))))
        inp["neck_pitch"] = max(-1.4, min(1.4, float(packet.get("npitch", 0.0))))
        inp["sprint"] = bool(packet.get("sprint", False))
        if packet.get("x") is not None and packet.get("y") is not None and packet.get("z") is not None:
            inp["bvh_pos"] = (float(packet["x"]), float(packet["y"]), float(packet["z"]))
            inp["bvh_vel"] = (float(packet.get("vx", 0.0)), float(packet.get("vz", 0.0)))

    elif msg_type == "INTERACT":
        handle_interact(registry, eid, packet.get("mode", "tap"), packet.get("targetId"))

    elif msg_type == "DROP":
        handle_drop(registry, eid)

    elif msg_type == "FIRE":
        await handle_fire(registry, eid, packet.get("origin"), packet.get("dir"))

    elif msg_type == "REQUEST_EDITS":
        all_edits = [ed for ed_list in terrain_edits.values() for ed in ed_list]
        await websocket.send_json({"type": "SYNC_EDITS", "edits": all_edits})

    elif msg_type == "DEBUG_SET":
        if "worldTime" in packet:
            registry["world_time"] = max(0.0, min(1.0, float(packet["worldTime"])))
        if "walkSpeed" in packet:
            registry["walk_speed"] = max(0.5, min(30.0, float(packet["walkSpeed"])))

    elif msg_type == "PING":
        await websocket.send_json({"type": "PONG", "t": packet.get("t", 0)})


def handle_interact(registry: dict, eid: int, mode: str, target_id):
    tid = int(target_id) if target_id is not None else None
    left_store = registry.setdefault("left_hand", {})

    if tid in registry["kind"] and registry["kind"][tid] == "item" and registry["item_state"][tid] == "world":
        dist = math.hypot(registry["pos_x"][tid] - registry["pos_x"][eid], registry["pos_z"][tid] - registry["pos_z"][eid])
        if dist <= 3.5 and registry["layer"][tid] == registry["layer"][eid]:
            registry["owner_id"][tid] = eid
            itype = registry["item_type"].get(tid)

            if mode == "hold":
                if itype == "torch":
                    prev_left = left_store.get(eid)
                    if prev_left is not None:
                        registry["item_state"][prev_left] = "inventory"
                        registry["inventory"][eid].append(prev_left)
                    left_store[eid] = tid
                    registry["item_state"][tid] = "equipped_left"
                else:
                    prev_right = registry["held_item"][eid]
                    if prev_right is not None:
                        registry["item_state"][prev_right] = "inventory"
                        registry["inventory"][eid].append(prev_right)
                    registry["held_item"][eid] = tid
                    registry["item_state"][tid] = "equipped"
            else:
                registry["item_state"][tid] = "inventory"
                registry["inventory"][eid].append(tid)
            return

    if mode == "hold":
        torch_in_inv = next((i for i in registry["inventory"][eid] if registry["item_type"].get(i) == "torch"), None)
        if left_store.get(eid) is None and torch_in_inv is not None:
            registry["inventory"][eid].remove(torch_in_inv)
            left_store[eid] = torch_in_inv
            registry["item_state"][torch_in_inv] = "equipped_left"
            return

        held = registry["held_item"][eid]
        if held is not None:
            registry["item_state"][held] = "inventory"
            registry["inventory"][eid].append(held)
            registry["held_item"][eid] = None
        elif left_store.get(eid) is not None:
            l_item = left_store[eid]
            registry["item_state"][l_item] = "inventory"
            registry["inventory"][eid].append(l_item)
            left_store[eid] = None
        elif registry["inventory"][eid]:
            nxt = registry["inventory"][eid].pop(0)
            if registry["item_type"].get(nxt) == "torch":
                left_store[eid] = nxt
                registry["item_state"][nxt] = "equipped_left"
            else:
                registry["held_item"][eid] = nxt
                registry["item_state"][nxt] = "equipped"

def handle_drop(registry: dict, eid: int):
    left_store = registry.setdefault("left_hand", {})
    held = registry["held_item"][eid]
    from_left = False
    if held is None:
        held = left_store.get(eid)
        from_left = True
    if held is None:
        return

    yaw = registry["yaw"][eid]
    dx = registry["pos_x"][eid] - math.sin(yaw) * 1.1
    dz = registry["pos_z"][eid] - math.cos(yaw) * 1.1
    layer = registry["layer"][eid]

    if from_left:
        left_store[eid] = None
    else:
        registry["held_item"][eid] = None

    registry["owner_id"][held] = None
    registry["item_state"][held] = "world"
    registry["pos_x"][held] = round(dx, 2)
    registry["pos_z"][held] = round(dz, 2)
    registry["pos_y"][held] = find_spawn_y(registry["seed"], dx, dz)
    registry["yaw"][held] = round(yaw, 2)
    registry["layer"][held] = layer

# async def handle_fire(registry: dict, eid: int, origin: list | None, direction: list | None):
#     held = registry["held_item"][eid]
#     if held is None:
#         return

#     itype = registry["item_type"].get(held)
#     yaw = registry["yaw"][eid]

#     char_origin = [registry["pos_x"][eid], registry["pos_y"][eid] + 1.45, registry["pos_z"][eid]]
#     aim_dir = (direction if direction and len(direction) == 3 else [-math.sin(yaw), -0.35, -math.cos(yaw)])

#     if itype == "pickaxe":
#         hit = raycast_terrain_hit(registry["seed"], char_origin, aim_dir, max_reach=4.5)
#         edit = add_terrain_edit(hit[0], hit[1], hit[2], radius=2.4, strength=3.6) if hit else None

#         msg = json.dumps({"type": "SWING", "actorId": eid, "itemId": held, "edit": edit})
#         for ws in list(registry["ws_to_id"].keys()):
#             try:
#                 await ws.send_text(msg)
#             except Exception:
#                 pass
#         return

#     if itype != "crossbow":
#         return

#     ox, oy, oz = (origin if origin and len(origin) == 3 else char_origin)
#     dx, dy, dz = aim_dir
#     dlen = math.hypot(dx, dy, dz) or 1.0
#     dx, dy, dz = dx / dlen, dy / dlen, dz / dlen

#     max_range = 60.0
#     best_t = max_range
#     hit_id = None

#     for tid, kind in registry["kind"].items():
#         if tid == eid or registry["layer"][tid] != registry["layer"][eid]:
#             continue
#         if kind == "item" and registry["item_state"][tid] != "world":
#             continue

#         cx = registry["pos_x"][tid]
#         cy = registry["pos_y"][tid] + (0.9 if kind == "character" else 0.2)
#         cz = registry["pos_z"][tid]
#         radius = 0.55 if kind == "character" else 0.4

#         vx, vy, vz = cx - ox, cy - oy, cz - oz
#         proj = vx * dx + vy * dy + vz * dz
#         if proj < 0 or proj > best_t:
#             continue
#         dist_sq = (vx * vx + vy * vy + vz * vz) - proj * proj
#         if dist_sq <= radius * radius:
#             best_t = proj
#             hit_id = tid

#     end_pt = [round(ox + dx * best_t, 2), round(oy + dy * best_t, 2), round(oz + dz * best_t, 2)]
#     shot_msg = json.dumps({
#         "type": "SHOT",
#         "shooterId": eid,
#         "hitId": hit_id,
#         "dist": round(best_t, 1),
#         "start": [round(ox, 2), round(oy, 2), round(oz, 2)],
#         "end": end_pt
#     })
#     for ws in list(registry["ws_to_id"].keys()):
#         try:
#             await ws.send_text(shot_msg)
#         except Exception:
#             pass

# async def handle_fire(registry: dict, eid: int, origin: list | None, direction: list | None):
#     held = registry["held_item"][eid]
#     if held is None:
#         return

#     itype = registry["item_type"].get(held)
#     yaw = registry["yaw"][eid]

#     char_origin = [registry["pos_x"][eid], registry["pos_y"][eid] + 1.45, registry["pos_z"][eid]]
#     aim_dir = (direction if direction and len(direction) == 3 else [-math.sin(yaw), -0.35, -math.cos(yaw)])

#     if itype == "pickaxe":
#         hit = raycast_terrain_hit(registry["seed"], char_origin, aim_dir, max_reach=4.5)
#         edit = add_terrain_edit(registry["seed"], hit[0], hit[1], hit[2], radius=2.4, strength=3.6) if hit else None

#         msg = json.dumps({"type": "SWING", "actorId": eid, "itemId": held, "edit": edit})
#         for ws in list(registry["ws_to_id"].keys()):
#             try:
#                 await ws.send_text(msg)
#             except Exception:
#                 pass
#         return

#     if itype != "crossbow":
#         return

#     ox, oy, oz = (origin if origin and len(origin) == 3 else char_origin)
#     dx, dy, dz = aim_dir
#     dlen = math.hypot(dx, dy, dz) or 1.0
#     dx, dy, dz = dx / dlen, dy / dlen, dz / dlen

#     max_range = 60.0
#     best_t = max_range
#     hit_id = None

#     for tid, kind in registry["kind"].items():
#         if tid == eid or registry["layer"][tid] != registry["layer"][eid]:
#             continue
#         if kind == "item" and registry["item_state"][tid] != "world":
#             continue

#         cx = registry["pos_x"][tid]
#         cy = registry["pos_y"][tid] + (0.9 if kind == "character" else 0.2)
#         cz = registry["pos_z"][tid]
#         radius = 0.55 if kind == "character" else 0.4

#         vx, vy, vz = cx - ox, cy - oy, cz - oz
#         proj = vx * dx + vy * dy + vz * dz
#         if proj < 0 or proj > best_t:
#             continue
#         dist_sq = (vx * vx + vy * vy + vz * vz) - proj * proj
#         if dist_sq <= radius * radius:
#             best_t = proj
#             hit_id = tid

#     end_pt = [round(ox + dx * best_t, 2), round(oy + dy * best_t, 2), round(oz + dz * best_t, 2)]
#     shot_msg = json.dumps({
#         "type": "SHOT",
#         "shooterId": eid,
#         "hitId": hit_id,
#         "dist": round(best_t, 1),
#         "start": [round(ox, 2), round(oy, 2), round(oz, 2)],
#         "end": end_pt
#     })
#     for ws in list(registry["ws_to_id"].keys()):
#         try:
#             await ws.send_text(shot_msg)
#         except Exception:
#             pass

async def handle_fire(registry: dict, eid: int, origin: list | None, direction: list | None):
    held = registry["held_item"][eid]
    if held is None:
        return

    itype = registry["item_type"].get(held)
    yaw = registry["yaw"][eid]

    char_origin = [registry["pos_x"][eid], registry["pos_y"][eid] + 1.45, registry["pos_z"][eid]]
    ray_origin = char_origin
    if origin and len(origin) == 3:
        if math.hypot(origin[0] - char_origin[0], origin[2] - char_origin[2]) <= 4.0:
            ray_origin = [float(origin[0]), float(origin[1]), float(origin[2])]

    aim_dir = (direction if direction and len(direction) == 3 else [-math.sin(yaw), -0.35, -math.cos(yaw)])

    if itype == "pickaxe":
        hit = raycast_terrain_hit(registry["seed"], ray_origin, aim_dir, max_reach=4.8)
        edit = add_terrain_edit(registry["seed"], hit[0], hit[1], hit[2], radius=2.4, strength=3.6) if hit else None

        msg = json.dumps({"type": "SWING", "actorId": eid, "itemId": held, "edit": edit})
        for ws in list(registry["ws_to_id"].keys()):
            try:
                await ws.send_text(msg)
            except Exception:
                pass
        return

    if itype != "crossbow":
        return

    ox, oy, oz = ray_origin
    dx, dy, dz = aim_dir
    dlen = math.hypot(dx, dy, dz) or 1.0
    dx, dy, dz = dx / dlen, dy / dlen, dz / dlen

    max_range = 60.0
    best_t = max_range
    hit_id = None

    for tid, kind in registry["kind"].items():
        if tid == eid or registry["layer"][tid] != registry["layer"][eid]:
            continue
        if kind == "item" and registry["item_state"][tid] != "world":
            continue

        cx = registry["pos_x"][tid]
        cy = registry["pos_y"][tid] + (0.9 if kind == "character" else 0.2)
        cz = registry["pos_z"][tid]
        radius = 0.55 if kind == "character" else 0.4

        vx, vy, vz = cx - ox, cy - oy, cz - oz
        proj = vx * dx + vy * dy + vz * dz
        if proj < 0 or proj > best_t:
            continue
        dist_sq = (vx * vx + vy * vy + vz * vz) - proj * proj
        if dist_sq <= radius * radius:
            best_t = proj
            hit_id = tid

    end_pt = [round(ox + dx * best_t, 2), round(oy + dy * best_t, 2), round(oz + dz * best_t, 2)]
    shot_msg = json.dumps({
        "type": "SHOT",
        "shooterId": eid,
        "hitId": hit_id,
        "dist": round(best_t, 1),
        "start": [round(ox, 2), round(oy, 2), round(oz, 2)],
        "end": end_pt
    })
    for ws in list(registry["ws_to_id"].keys()):
        try:
            await ws.send_text(shot_msg)
        except Exception:
            pass



# async def broadcast_state(registry: dict):
#     if not registry["id_to_ws"]:
#         return

#     left_store = registry.get("left_hand", {})
#     entities = {}
#     for eid, kind in registry["kind"].items():
#         ent = {
#             "k": kind,
#             "x": round(registry["pos_x"][eid], 2),
#             "y": round(registry["pos_y"][eid], 2),
#             "z": round(registry["pos_z"][eid], 2),
#             "vx": round(registry["vel_x"][eid], 2),
#             "vz": round(registry["vel_z"][eid], 2),
#             "yaw": round(registry["yaw"][eid], 3),
#             "l": registry["layer"][eid],
#             "on": registry["connected"][eid],
#         }
#         if kind == "character":
#             ent["race"] = registry["race"][eid]
#             ent["body"] = registry["body_type"][eid]
#             ent["skin"] = registry["skin_tone"][eid]
#             ent["held"] = registry["held_item"][eid]
#             ent["left"] = left_store.get(eid)
#             ent["inv"] = registry["inventory"][eid]
#         elif kind == "item":
#             ent["itype"] = registry["item_type"][eid]
#             ent["istate"] = registry["item_state"][eid]
#             ent["owner"] = registry["owner_id"][eid]
#         entities[str(eid)] = ent

#     total_edits = sum(len(v) for v in terrain_edits.values())
#     payload = json.dumps({
#         "type": "STATE",
#         "time": round(registry.get("world_time", 0.28), 5),
#         "editCount": total_edits,
#         "entities": entities
#     })
#     for ws in list(registry["ws_to_id"].keys()):
#         try:
#             await ws.send_text(payload)
#         except Exception:
#             pass


async def broadcast_state(registry: dict):
    if not registry["id_to_ws"]:
        return

    left_store = registry.get("left_hand", {})
    inputs_store = registry.get("inputs", {})
    entities = {}
    for eid, kind in registry["kind"].items():
        ent = {
            "k": kind,
            "x": round(registry["pos_x"][eid], 2),
            "y": round(registry["pos_y"][eid], 2),
            "z": round(registry["pos_z"][eid], 2),
            "vx": round(registry["vel_x"][eid], 2),
            "vz": round(registry["vel_z"][eid], 2),
            "yaw": round(registry["yaw"][eid], 3),
            "l": registry["layer"][eid],
            "on": registry["connected"][eid],
        }
        if kind == "character":
            inp = inputs_store.get(eid, {})
            ent["race"] = registry["race"][eid]
            ent["body"] = registry["body_type"][eid]
            ent["skin"] = registry["skin_tone"][eid]
            ent["held"] = registry["held_item"][eid]
            ent["left"] = left_store.get(eid)
            ent["inv"] = registry["inventory"][eid]
            ent["ny"] = round(inp.get("neck_yaw", 0.0), 3)
            ent["np"] = round(inp.get("neck_pitch", 0.0), 3)
        elif kind == "item":
            ent["itype"] = registry["item_type"][eid]
            ent["istate"] = registry["item_state"][eid]
            ent["owner"] = registry["owner_id"][eid]
        entities[str(eid)] = ent

    total_edits = sum(len(v) for v in terrain_edits.values())
    payload = json.dumps({
        "type": "STATE",
        "time": round(registry.get("world_time", 0.28), 5),
        "editCount": total_edits,
        "entities": entities
    })
    for ws in list(registry["ws_to_id"].keys()):
        try:
            await ws.send_text(payload)
        except Exception:
            pass


























# import json
# import math
# from fastapi import WebSocket
# from services.app.ecs_registry_server import spawn_or_link_player, disconnect_player
# # from services.app.world_server import find_spawn_y
# from services.app.world_server import find_spawn_y, terrain_edits, raycast_terrain_hit, add_terrain_edit

# async def on_connect(registry: dict, websocket: WebSocket):
#     await websocket.accept()
#     eid = spawn_or_link_player(registry, websocket)
#     print(f"📡 Entity #{eid} connected")
#     await websocket.send_json({"type": "WELCOME", "id": eid, "seed": registry["seed"]})

# def on_disconnect(registry: dict, websocket: WebSocket):
#     eid = disconnect_player(registry, websocket)
#     if eid is not None:
#         print(f"💤 Entity #{eid} disconnected (persisting in world)")

# # async def on_message(registry: dict, websocket: WebSocket, raw_text: str):
# #     eid = registry["ws_to_id"].get(websocket)
# #     if eid is None:
# #         return
# #     try:
# #         packet = json.loads(raw_text)
# #     except json.JSONDecodeError:
# #         return

# #     msg_type = packet.get("type")
# #     if msg_type == "AUTH":
# #         account_id = packet.get("userId")
# #         if account_id:
# #             disconnect_player(registry, websocket)
# #             eid = spawn_or_link_player(registry, websocket, account_id)
# #             await websocket.send_json({"type": "WELCOME", "id": eid, "seed": registry["seed"]})

# #     elif msg_type == "INPUT" and eid in registry["inputs"]:
# #         inp = registry["inputs"][eid]
# #         inp["move_x"] = max(-1.0, min(1.0, float(packet.get("mx", 0.0))))
# #         inp["move_z"] = max(-1.0, min(1.0, float(packet.get("mz", 0.0))))
# #         inp["yaw"] = float(packet.get("yaw", inp["yaw"]))
# #         inp["pitch"] = float(packet.get("pitch", 0.0))
# #         inp["sprint"] = bool(packet.get("sprint", False))

# #     elif msg_type == "INTERACT":
# #         handle_interact(registry, eid, packet.get("mode", "tap"), packet.get("targetId"))

# #     elif msg_type == "DROP":
# #         handle_drop(registry, eid)

# #     elif msg_type == "FIRE":
# #         await handle_fire(registry, eid, packet.get("origin"), packet.get("dir"))

# #     elif msg_type == "REQUEST_EDITS":
# #         all_edits = [ed for ed_list in terrain_edits.values() for ed in ed_list]
# #         await websocket.send_json({"type": "SYNC_EDITS", "edits": all_edits})

# #     elif msg_type == "PING":
# #         await websocket.send_json({"type": "PONG", "t": packet.get("t", 0)})

# async def on_message(registry: dict, websocket: WebSocket, raw_text: str):
#     eid = registry["ws_to_id"].get(websocket)
#     if eid is None:
#         return
#     try:
#         packet = json.loads(raw_text)
#     except json.JSONDecodeError:
#         return

#     msg_type = packet.get("type")
#     if msg_type == "AUTH":
#         account_id = packet.get("userId")
#         if account_id:
#             disconnect_player(registry, websocket)
#             eid = spawn_or_link_player(registry, websocket, account_id)
#             all_edits = [ed for ed_list in terrain_edits.values() for ed in ed_list]
#             await websocket.send_json({"type": "WELCOME", "id": eid, "seed": registry["seed"], "edits": all_edits})

#     elif msg_type == "INPUT" and eid in registry["inputs"]:
#         inp = registry["inputs"][eid]
#         inp["move_x"] = max(-1.0, min(1.0, float(packet.get("mx", 0.0))))
#         inp["move_z"] = max(-1.0, min(1.0, float(packet.get("mz", 0.0))))
#         inp["yaw"] = float(packet.get("yaw", inp["yaw"]))
#         inp["pitch"] = float(packet.get("pitch", 0.0))
#         inp["sprint"] = bool(packet.get("sprint", False))
#         if packet.get("x") is not None and packet.get("y") is not None and packet.get("z") is not None:
#             inp["bvh_pos"] = (float(packet["x"]), float(packet["y"]), float(packet["z"]))
#             inp["bvh_vel"] = (float(packet.get("vx", 0.0)), float(packet.get("vz", 0.0)))

#     elif msg_type == "INTERACT":
#         handle_interact(registry, eid, packet.get("mode", "tap"), packet.get("targetId"))

#     elif msg_type == "DROP":
#         handle_drop(registry, eid)

#     elif msg_type == "FIRE":
#         await handle_fire(registry, eid, packet.get("origin"), packet.get("dir"))

#     elif msg_type == "REQUEST_EDITS":
#         all_edits = [ed for ed_list in terrain_edits.values() for ed in ed_list]
#         await websocket.send_json({"type": "SYNC_EDITS", "edits": all_edits})

#     elif msg_type == "PING":
#         await websocket.send_json({"type": "PONG", "t": packet.get("t", 0)})



# def handle_interact(registry: dict, eid: int, mode: str, target_id):
#     tid = int(target_id) if target_id is not None else None

#     # 1. Interacting with a world item within 3.5m reach
#     if tid in registry["kind"] and registry["kind"][tid] == "item" and registry["item_state"][tid] == "world":
#         dist = math.hypot(registry["pos_x"][tid] - registry["pos_x"][eid], registry["pos_z"][tid] - registry["pos_z"][eid])
#         if dist <= 3.5 and registry["layer"][tid] == registry["layer"][eid]:
#             registry["owner_id"][tid] = eid
#             if mode == "hold":
#                 # Stow currently held item if any, then equip new item directly into hands
#                 prev = registry["held_item"][eid]
#                 if prev is not None:
#                     registry["item_state"][prev] = "inventory"
#                     registry["inventory"][eid].append(prev)
#                 registry["held_item"][eid] = tid
#                 registry["item_state"][tid] = "equipped"
#             else:
#                 # Tap: put straight into inventory
#                 registry["item_state"][tid] = "inventory"
#                 registry["inventory"][eid].append(tid)
#             return

#     # 2. Hold with no world target: toggle equip/holster first inventory item
#     if mode == "hold":
#         held = registry["held_item"][eid]
#         if held is not None:
#             registry["item_state"][held] = "inventory"
#             registry["inventory"][eid].append(held)
#             registry["held_item"][eid] = None
#         elif registry["inventory"][eid]:
#             nxt = registry["inventory"][eid].pop(0)
#             registry["held_item"][eid] = nxt
#             registry["item_state"][nxt] = "equipped"

# def handle_drop(registry: dict, eid: int):
#     held = registry["held_item"][eid]
#     if held is None:
#         return
#     yaw = registry["yaw"][eid]
#     dx = registry["pos_x"][eid] - math.sin(yaw) * 1.1
#     dz = registry["pos_z"][eid] - math.cos(yaw) * 1.1
#     layer = registry["layer"][eid]

#     registry["held_item"][eid] = None
#     registry["owner_id"][held] = None
#     registry["item_state"][held] = "world"
#     registry["pos_x"][held] = round(dx, 2)
#     registry["pos_z"][held] = round(dz, 2)
#     registry["pos_y"][held] = find_spawn_y(registry["seed"], dx, dz)
#     registry["yaw"][held] = round(yaw, 2)
#     registry["layer"][held] = layer

# # async def handle_fire(registry: dict, eid: int, origin: list | None, direction: list | None):
# #     held = registry["held_item"][eid]
# #     if held is None:
# #         return

# #     itype = registry["item_type"].get(held)

# #     # Melee / Tool Swing (Pickaxe, future swords/axes)
# #     if itype == "pickaxe":
# #         swing_msg = json.dumps({"type": "SWING", "actorId": eid, "itemId": held})
# #         for ws in list(registry["ws_to_id"].keys()):
# #             try:
# #                 await ws.send_text(swing_msg)
# #             except Exception:
# #                 pass
# #         return

# #     if itype != "crossbow":
# #         return

# #     yaw = registry["yaw"][eid]
# #     ox, oy, oz = (origin if origin and len(origin) == 3 else [
# #         registry["pos_x"][eid], registry["pos_y"][eid] + 1.45, registry["pos_z"][eid]
# #     ])
# #     dx, dy, dz = (direction if direction and len(direction) == 3 else [-math.sin(yaw), 0.0, -math.cos(yaw)])
# #     dlen = math.hypot(dx, dy, dz) or 1.0
# #     dx, dy, dz = dx / dlen, dy / dlen, dz / dlen

# #     max_range = 60.0
# #     best_t = max_range
# #     hit_id = None

# #     # Authoritative 3D Ray-vs-Sphere/Cylinder check against all other entities
# #     for tid, kind in registry["kind"].items():
# #         if tid == eid or registry["layer"][tid] != registry["layer"][eid]:
# #             continue
# #         if kind == "item" and registry["item_state"][tid] != "world":
# #             continue

# #         cx = registry["pos_x"][tid]
# #         cy = registry["pos_y"][tid] + (0.9 if kind == "character" else 0.2)
# #         cz = registry["pos_z"][tid]
# #         radius = 0.55 if kind == "character" else 0.4

# #         vx, vy, vz = cx - ox, cy - oy, cz - oz
# #         proj = vx * dx + vy * dy + vz * dz
# #         if proj < 0 or proj > best_t:
# #             continue
# #         dist_sq = (vx * vx + vy * vy + vz * vz) - proj * proj
# #         if dist_sq <= radius * radius:
# #             best_t = proj
# #             hit_id = tid

# #     end_pt = [round(ox + dx * best_t, 2), round(oy + dy * best_t, 2), round(oz + dz * best_t, 2)]
# #     shot_msg = json.dumps({
# #         "type": "SHOT",
# #         "shooterId": eid,
# #         "hitId": hit_id,
# #         "dist": round(best_t, 1),
# #         "start": [round(ox, 2), round(oy, 2), round(oz, 2)],
# #         "end": end_pt
# #     })
# #     for ws in list(registry["ws_to_id"].keys()):
# #         try:
# #             await ws.send_text(shot_msg)
# #         except Exception:
# #             pass

# async def handle_fire(registry: dict, eid: int, origin: list | None, direction: list | None):
#     held = registry["held_item"][eid]
#     if held is None:
#         return

#     itype = registry["item_type"].get(held)
#     yaw = registry["yaw"][eid]

#     # Always originate character reach from character's chest/eyes, not the 3rd-person camera behind them
#     char_origin = [registry["pos_x"][eid], registry["pos_y"][eid] + 1.45, registry["pos_z"][eid]]
#     aim_dir = (direction if direction and len(direction) == 3 else [-math.sin(yaw), -0.35, -math.cos(yaw)])

#     if itype == "pickaxe":
#         hit = raycast_terrain_hit(registry["seed"], char_origin, aim_dir, max_reach=4.5)
#         edit = add_terrain_edit(hit[0], hit[1], hit[2], radius=2.4, strength=3.6) if hit else None

#         msg = json.dumps({"type": "SWING", "actorId": eid, "itemId": held, "edit": edit})
#         for ws in list(registry["ws_to_id"].keys()):
#             try:
#                 await ws.send_text(msg)
#             except Exception:
#                 pass
#         return

#     if itype != "crossbow":
#         return

#     ox, oy, oz = (origin if origin and len(origin) == 3 else char_origin)
#     dx, dy, dz = aim_dir
#     dlen = math.hypot(dx, dy, dz) or 1.0
#     dx, dy, dz = dx / dlen, dy / dlen, dz / dlen

#     max_range = 60.0
#     best_t = max_range
#     hit_id = None

#     for tid, kind in registry["kind"].items():
#         if tid == eid or registry["layer"][tid] != registry["layer"][eid]:
#             continue
#         if kind == "item" and registry["item_state"][tid] != "world":
#             continue

#         cx = registry["pos_x"][tid]
#         cy = registry["pos_y"][tid] + (0.9 if kind == "character" else 0.2)
#         cz = registry["pos_z"][tid]
#         radius = 0.55 if kind == "character" else 0.4

#         vx, vy, vz = cx - ox, cy - oy, cz - oz
#         proj = vx * dx + vy * dy + vz * dz
#         if proj < 0 or proj > best_t:
#             continue
#         dist_sq = (vx * vx + vy * vy + vz * vz) - proj * proj
#         if dist_sq <= radius * radius:
#             best_t = proj
#             hit_id = tid

#     end_pt = [round(ox + dx * best_t, 2), round(oy + dy * best_t, 2), round(oz + dz * best_t, 2)]
#     shot_msg = json.dumps({
#         "type": "SHOT",
#         "shooterId": eid,
#         "hitId": hit_id,
#         "dist": round(best_t, 1),
#         "start": [round(ox, 2), round(oy, 2), round(oz, 2)],
#         "end": end_pt
#     })
#     for ws in list(registry["ws_to_id"].keys()):
#         try:
#             await ws.send_text(shot_msg)
#         except Exception:
#             pass


# async def broadcast_state(registry: dict):
#     if not registry["id_to_ws"]:
#         return

#     entities = {}
#     for eid, kind in registry["kind"].items():
#         ent = {
#             "k": kind,
#             "x": round(registry["pos_x"][eid], 2),
#             "y": round(registry["pos_y"][eid], 2),
#             "z": round(registry["pos_z"][eid], 2),
#             "vx": round(registry["vel_x"][eid], 2),
#             "vz": round(registry["vel_z"][eid], 2),
#             "yaw": round(registry["yaw"][eid], 3),
#             "l": registry["layer"][eid],
#             "on": registry["connected"][eid],
#         }
#         if kind == "character":
#             ent["race"] = registry["race"][eid]
#             ent["body"] = registry["body_type"][eid]
#             ent["skin"] = registry["skin_tone"][eid]
#             ent["held"] = registry["held_item"][eid]
#             ent["inv"] = registry["inventory"][eid]
#         elif kind == "item":
#             ent["itype"] = registry["item_type"][eid]
#             ent["istate"] = registry["item_state"][eid]
#             ent["owner"] = registry["owner_id"][eid]
#         entities[str(eid)] = ent

#     # payload = json.dumps({"type": "STATE", "entities": entities})
#     total_edits = sum(len(v) for v in terrain_edits.values())
#     payload = json.dumps({"type": "STATE", "editCount": total_edits, "entities": entities})
#     for ws in list(registry["ws_to_id"].keys()):
#         try:
#             await ws.send_text(payload)
#         except Exception:
#             pass
