# services/app/network_server.py
import json
from fastapi import WebSocket
from services.app.ecs_registry_server import spawn_or_link_player, disconnect_player

async def on_connect(registry: dict, websocket: WebSocket):
    await websocket.accept()
    eid = spawn_or_link_player(registry, websocket)
    print(f"📡 Entity #{eid} connected")
    await websocket.send_json({"type": "WELCOME", "id": eid, "seed": registry["seed"]})

def on_disconnect(registry: dict, websocket: WebSocket):
    eid = disconnect_player(registry, websocket)
    if eid is not None:
        print(f"💤 Entity #{eid} disconnected (persisting in world)")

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
            await websocket.send_json({"type": "WELCOME", "id": eid, "seed": registry["seed"]})
    elif msg_type == "INPUT" and eid in registry["inputs"]:
        inp = registry["inputs"][eid]
        inp["move_x"] = max(-1.0, min(1.0, float(packet.get("mx", 0.0))))
        inp["move_z"] = max(-1.0, min(1.0, float(packet.get("mz", 0.0))))
        inp["yaw"] = float(packet.get("yaw", inp["yaw"]))
        inp["sprint"] = bool(packet.get("sprint", False))
    elif msg_type == "PING":
        await websocket.send_json({"type": "PONG", "t": packet.get("t", 0)})

async def broadcast_state(registry: dict):
    if not registry["id_to_ws"]:
        return

    entities = {
        str(eid): {
            "x": round(registry["pos_x"][eid], 2),
            "y": round(registry["pos_y"][eid], 2),
            "z": round(registry["pos_z"][eid], 2),
            "vx": round(registry["vel_x"][eid], 2),
            "vz": round(registry["vel_z"][eid], 2),
            "yaw": round(registry["yaw"][eid], 3),
            "l": registry["layer"][eid],
            "on": registry["connected"][eid],
            "race": registry["race"][eid],
            "body": registry["body_type"][eid],
            "skin": registry["skin_tone"][eid],
        }
        for eid in registry["pos_x"]
    }
    payload = json.dumps({"type": "STATE", "entities": entities})
    for ws in list(registry["ws_to_id"].keys()):
        try:
            await ws.send_text(payload)
        except Exception:
            pass
