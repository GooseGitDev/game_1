import json
from fastapi import WebSocket
from services.app.ecs_registry_server import spawn_player, destroy_player

async def on_connect(registry: dict, websocket: WebSocket):
    await websocket.accept()
    eid = spawn_player(registry, websocket)
    print(f"📡 Player #{eid} connected")
    await websocket.send_json({"type": "WELCOME", "id": eid})

def on_disconnect(registry: dict, websocket: WebSocket):
    eid = destroy_player(registry, websocket)
    if eid is not None:
        print(f"❌ Player #{eid} disconnected")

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
        # Hook Supabase JWT validation here when ready
        await websocket.send_json({"type": "AUTH_OK", "id": eid})
    elif msg_type == "INPUT" and eid in registry["inputs"]:
        keys = packet.get("keys", {})
        inp = registry["inputs"][eid]
        inp["up"] = bool(keys.get("up"))
        inp["down"] = bool(keys.get("down"))
        inp["left"] = bool(keys.get("left"))
        inp["right"] = bool(keys.get("right"))
    elif msg_type == "PING":
        await websocket.send_json({"type": "PONG", "t": packet.get("t", 0)})

async def broadcast_state(registry: dict):
    if not registry["id_to_ws"]:
        return

    entities = {
        str(eid): {
            "x": round(registry["pos_x"][eid], 1),
            "y": round(registry["pos_y"][eid], 1),
            "vx": round(registry["vel_x"][eid], 1),
            "vy": round(registry["vel_y"][eid], 1),
            "c": registry["color"][eid],
        }
        for eid in registry["pos_x"]
    }
    payload = json.dumps({"type": "STATE", "entities": entities})

    for ws in list(registry["ws_to_id"].keys()):
        try:
            await ws.send_text(payload)
        except Exception:
            pass
