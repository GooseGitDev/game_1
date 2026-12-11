import math
from collections import deque

WORLD_SEED = 1337
CHUNK_SIZE = 24.0
VOXEL_SIZE = 1.5
SEA_LEVEL = -2.0

MAX_WALK_SLOPE_DEG = 35.0
SLOPE_FEATHER_START_DEG = 18.0
SLOPE_MIN_SPEED_MULT = 0.55

MAX_SLOPE_RATIO = math.tan(math.radians(MAX_WALK_SLOPE_DEG))
FEATHER_START_RATIO = math.tan(math.radians(SLOPE_FEATHER_START_DEG))

terrain_edits: dict[str, list[dict]] = {}
# Set of voxel grid keys "(gx, gy, gz)" flooded by tunnel breakthroughs below SEA_LEVEL
flooded_voxels: set[tuple[int, int, int]] = set()
_next_edit_id = 1

# def get_base_surface_y(seed: int, x: float, z: float) -> float:
#     """
#     Multi-biome continental terrain:
#       - Continental wave (~1500m scale) creates deep ocean basins (-18m) and high highlands (+32m)
#       - Ridged mountain octave adds sharp alpine peaks (+48m)
#       - Local rolling hills add natural surface variation
#     """
#     s = seed * 0.013
#     # Keep spawn near (0,0) gently above sea level (+1.5m to +6m)
#     continent = (
#         math.sin(x * 0.0045 + s) * 14.0
#         + math.cos(z * 0.0045 - s * 0.7) * 14.0
#         + math.sin((x + z) * 0.0025 + s) * 10.0
#     )
#     # Ridged mountain peaks in highland regions
#     ridge_raw = 1.0 - abs(math.sin(x * 0.018 - s) * math.cos(z * 0.018 + s))
#     mountain_mask = max(0.0, (continent - 2.0) / 18.0)
#     mountains = (ridge_raw ** 2.2) * 24.0 * mountain_mask

#     hills = math.sin(x * 0.07 - s * 2.0) * 2.0 + math.cos(z * 0.065 + s) * 2.0
#     return continent + mountains + hills

def get_density(seed: int, x: float, y: float, z: float) -> float:
    surf_y = get_base_surface_y(seed, x, z)
    d = max(-2.5, y - surf_y)

    s = seed * 0.017
    d += math.sin(x * 0.14 + y * 0.18 + s) * math.cos(z * 0.14 - s) * 1.4

    # Regional cave mask + diving tunnels
    cave_region = math.sin(x * 0.009 + s) * math.cos(z * 0.009 - s)
    if y < surf_y + 1.0 and cave_region > 0.25:
        w1 = Math_sin = math.sin(x * 0.045 + y * 0.13 + math.sin(z * 0.03 + s) * 1.6)
        w2 = math.cos(z * 0.045 - y * 0.12 + math.cos(x * 0.03 - s) * 1.6)
        tube_dist = math.hypot(w1, w2)
        tunnel_radius = 0.42 * min(1.0, (cave_region - 0.25) * 3.0)
        if tube_dist < tunnel_radius:
            d += (1.0 - (tube_dist / tunnel_radius)) * 10.0

    cx, cy, cz = get_chunk_coords_3d(x, y, z)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                edits = terrain_edits.get(f"{cx+dx}:{cy+dy}:{cz+dz}")
                if not edits:
                    continue
                for ed in edits:
                    dist = math.hypot(x - ed["x"], y - ed["y"], z - ed["z"])
                    if dist < ed["r"]:
                        falloff = 1.0 - (dist / ed["r"])
                        d += ed["strength"] * (falloff * falloff)
    return d

def get_mesh_density(seed: int, x: float, y: float, z: float) -> float:
    vs = VOXEL_SIZE
    gx = math.floor(x / vs)
    gy = math.floor(y / vs)
    gz = math.floor(z / vs)
    fx = (x - gx * vs) / vs
    fy = (y - gy * vs) / vs
    fz = (z - gz * vs) / vs

    x0, x1 = gx * vs, (gx + 1) * vs
    y0, y1 = gy * vs, (gy + 1) * vs
    z0, z1 = gz * vs, (gz + 1) * vs

    c000 = get_density(seed, x0, y0, z0)
    c100 = get_density(seed, x1, y0, z0)
    c010 = get_density(seed, x0, y1, z0)
    c110 = get_density(seed, x1, y1, z0)
    c001 = get_density(seed, x0, y0, z1)
    c101 = get_density(seed, x1, y0, z1)
    c011 = get_density(seed, x0, y1, z1)
    c111 = get_density(seed, x1, y1, z1)

    c00 = c000 * (1 - fx) + c100 * fx
    c10 = c010 * (1 - fx) + c110 * fx
    c01 = c001 * (1 - fx) + c101 * fx
    c11 = c011 * (1 - fx) + c111 * fx

    c0 = c00 * (1 - fy) + c10 * fy
    c1 = c01 * (1 - fy) + c11 * fy
    return c0 * (1 - fz) + c1 * fz

def get_chunk_coords_3d(x: float, y: float, z: float) -> tuple[int, int, int]:
    return math.floor(x / CHUNK_SIZE), math.floor(y / CHUNK_SIZE), math.floor(z / CHUNK_SIZE)

# def is_point_water(seed: int, x: float, y: float, z: float) -> bool:
#     """True if (x, y, z) is open air below SEA_LEVEL in an ocean basin or a flooded tunnel."""
#     if y > SEA_LEVEL:
#         return False
#     if get_mesh_density(seed, x, y, z) < 0.0:
#         return False
#     gx = math.floor(x / VOXEL_SIZE)
#     gy = math.floor(y / VOXEL_SIZE)
#     gz = math.floor(z / VOXEL_SIZE)
#     if (gx, gy, gz) in flooded_voxels:
#         return True
#     # Natural open ocean/lake basin where base surface is below sea level
#     return get_base_surface_y(seed, x, z) < SEA_LEVEL

# def flood_water_from_edit(seed: int, x: float, y: float, z: float, radius: float) -> list[list[int]]:
#     """
#     Checks if a pickaxe carve below SEA_LEVEL breached an ocean/lake or existing flooded tunnel.
#     If connected to water, BFS-floods all connected dry cave voxels below SEA_LEVEL (capped at 1200 voxels).
#     """
#     if y - radius > SEA_LEVEL:
#         return []

#     gx0 = math.floor(x / VOXEL_SIZE)
#     gy0 = math.floor(y / VOXEL_SIZE)
#     gz0 = math.floor(z / VOXEL_SIZE)

#     # Check 3x3x3 neighborhood around carve for existing water source
#     has_water_source = False
#     seed_cells = []
#     for dx in (-2, -1, 0, 1, 2):
#         for dy in (-2, -1, 0, 1, 2):
#             for dz in (-2, -1, 0, 1, 2):
#                 wx = (gx0 + dx + 0.5) * VOXEL_SIZE
#                 wy = (gy0 + dy + 0.5) * VOXEL_SIZE
#                 wz = (gz0 + dz + 0.5) * VOXEL_SIZE
#                 if wy <= SEA_LEVEL and get_mesh_density(seed, wx, wy, wz) >= 0.0:
#                     seed_cells.append((gx0 + dx, gy0 + dy, gz0 + dz))
#                     if is_point_water(seed, wx, wy, wz):
#                         has_water_source = True

#     if not has_water_source:
#         return []

#     newly_flooded = []
#     queue = deque(seed_cells)
#     visited = set(seed_cells)

#     while queue and len(newly_flooded) < 1200:
#         cgx, cgy, cgz = queue.popleft()
#         wx = (cgx + 0.5) * VOXEL_SIZE
#         wy = (cgy + 0.5) * VOXEL_SIZE
#         wz = (cgz + 0.5) * VOXEL_SIZE
#         if wy > SEA_LEVEL:
#             continue
#         if get_mesh_density(seed, wx, wy, wz) < 0.0:
#             continue

#         if (cgx, cgy, cgz) not in flooded_voxels:
#             flooded_voxels.add((cgx, cgy, cgz))
#             newly_flooded.append([cgx, cgy, cgz])

#         for nx, ny, nz in (
#             (cgx + 1, cgy, cgz), (cgx - 1, cgy, cgz),
#             (cgx, cgy - 1, cgz), (cgx, cgy + 1, cgz),
#             (cgx, cgy, cgz + 1), (cgx, cgy, cgz - 1),
#         ):
#             if (nx, ny, nz) not in visited:
#                 visited.add((nx, ny, nz))
#                 queue.append((nx, ny, nz))

#     return newly_flooded


LAKE_LEVEL = 7.5  # Elevated alpine lake & underground aquifer water table in highland basins

def get_local_water_level(seed: int, x: float, z: float) -> float:
    """Returns water table elevation at (x, z): elevated LAKE_LEVEL in highland lake basins, else SEA_LEVEL."""
    s = seed * 0.013
    lake_basin = math.sin(x * 0.008 - s) * math.cos(z * 0.008 + s)
    if lake_basin > 0.55 and get_base_surface_y(seed, x, z) > 2.0:
        return LAKE_LEVEL
    return SEA_LEVEL

# Maps voxel "(gx, gy, gz)" -> target water surface Y level (default SEA_LEVEL)
flooded_voxel_levels: dict[tuple[int, int, int], float] = {}
# Active rising water animations: [{"id": int, "voxels": list, "current_y": float, "target_y": float}]
active_water_rises: list[dict] = []

def is_natural_open_water(seed: int, x: float, y: float, z: float) -> bool:
    """True only inside actual open air (density > 0) below SEA_LEVEL in oceans or natural chasms."""
    if y > SEA_LEVEL:
        return False
    # Check base terrain density WITHOUT player edits so dug tunnels don't self-flood!
    surf_y = get_base_surface_y(seed, x, z)
    d = max(-2.5, y - surf_y)
    s = seed * 0.017
    d += math.sin(x * 0.14 + y * 0.18 + s) * math.cos(z * 0.14 - s) * 1.4
    cave_region = math.sin(x * 0.009 + s) * math.cos(z * 0.009 - s)
    if y < surf_y + 1.0 and cave_region > 0.25:
        w1 = math.sin(x * 0.045 + y * 0.13 + math.sin(z * 0.03 + s) * 1.6)
        w2 = math.cos(z * 0.045 - y * 0.12 + math.cos(x * 0.03 - s) * 1.6)
        tube_dist = math.hypot(w1, w2)
        tunnel_radius = 0.42 * min(1.0, (cave_region - 0.25) * 3.0)
        if tube_dist < tunnel_radius:
            d += (1.0 - (tube_dist / tunnel_radius)) * 10.0
    return d > 0.0

def is_point_water(seed: int, x: float, y: float, z: float) -> bool:
    if get_mesh_density(seed, x, y, z) < 0.0:
        return False
    gx = round(x / VOXEL_SIZE)
    gy = round(y / VOXEL_SIZE)
    gz = round(z / VOXEL_SIZE)
    if (gx, gy, gz) in flooded_voxel_levels:
        return y <= flooded_voxel_levels[(gx, gy, gz)]
    return is_natural_open_water(seed, x, y, z)

# def flood_water_from_edit(seed: int, x: float, y: float, z: float, radius: float) -> dict | None:
#     """
#     Triggers ONLY when a newly carved air pocket physically touches an existing open water body.
#     Measures that water body's surface height (SEA_LEVEL), floods the carved tunnel, and animates rising water.
#     """
#     if y - radius > SEA_LEVEL:
#         return None

#     gx0 = round(x / VOXEL_SIZE)
#     gy0 = round(y / VOXEL_SIZE)
#     gz0 = round(z / VOXEL_SIZE)
#     r_vox = int(math.ceil(radius / VOXEL_SIZE)) + 1

#     carved_air = []
#     for dx in range(-r_vox, r_vox + 1):
#         for dy in range(-r_vox, r_vox + 1):
#             for dz in range(-r_vox, r_vox + 1):
#                 cgx, cgy, cgz = gx0 + dx, gy0 + dy, gz0 + dz
#                 wx, wy, wz = cgx * VOXEL_SIZE, cgy * VOXEL_SIZE, cgz * VOXEL_SIZE
#                 if wy <= SEA_LEVEL and get_mesh_density(seed, wx, wy, wz) >= 0.0:
#                     if not is_natural_open_water(seed, wx, wy, wz):
#                         carved_air.append((cgx, cgy, cgz))

#     if not carved_air:
#         return None

#     # Require direct 6-neighbor contact with an actual open water voxel
#     breached_level = None
#     for cgx, cgy, cgz in carved_air:
#         for nx, ny, nz in (
#             (cgx + 1, cgy, cgz), (cgx - 1, cgy, cgz),
#             (cgx, cgy + 1, cgz), (cgx, cgy - 1, cgz),
#             (cgx, cgy, cgz + 1), (cgx, cgy, cgz - 1),
#         ):
#             wx, wy, wz = nx * VOXEL_SIZE, ny * VOXEL_SIZE, nz * VOXEL_SIZE
#             if (nx, ny, nz) in flooded_voxel_levels:
#                 breached_level = flooded_voxel_levels[(nx, ny, nz)]
#                 break
#             if is_natural_open_water(seed, wx, wy, wz):
#                 breached_level = SEA_LEVEL
#                 break
#         if breached_level is not None:
#             break

#     if breached_level is None:
#         return None

#     newly_flooded = []
#     min_y = breached_level
#     queue = deque(carved_air)
#     visited = set(carved_air)

#     while queue and len(newly_flooded) < 350:
#         cgx, cgy, cgz = queue.popleft()
#         wx, wy, wz = cgx * VOXEL_SIZE, cgy * VOXEL_SIZE, cgz * VOXEL_SIZE
#         if wy > breached_level or is_natural_open_water(seed, wx, wy, wz):
#             continue
#         if get_mesh_density(seed, wx, wy, wz) < 0.0:
#             continue

#         if (cgx, cgy, cgz) not in flooded_voxel_levels:
#             flooded_voxel_levels[(cgx, cgy, cgz)] = breached_level
#             newly_flooded.append([cgx, cgy, cgz])
#             if wy < min_y:
#                 min_y = wy

#         for nx, ny, nz in (
#             (cgx + 1, cgy, cgz), (cgx - 1, cgy, cgz),
#             (cgx, cgy - 1, cgz), (cgx, cgy + 1, cgz),
#             (cgx, cgy, cgz + 1), (cgx, cgy, cgz - 1),
#         ):
#             if (nx, ny, nz) not in visited:
#                 visited.add((nx, ny, nz))
#                 queue.append((nx, ny, nz))

#     if not newly_flooded:
#         return None

#     return {"start_y": round(min_y - 0.5, 2), "target_y": breached_level, "voxels": newly_flooded}

# def measure_water_blob_top(seed: int, gx: int, gy: int, gz: int) -> float:
#     """Scans upward from the breached water voxel to find the exact top surface Y of that water blob."""
#     if (gx, gy, gz) in flooded_voxel_levels:
#         return flooded_voxel_levels[(gx, gy, gz)]

#     top_y = gy * VOXEL_SIZE
#     max_steps = int((SEA_LEVEL - top_y) / VOXEL_SIZE) + 2
#     for step in range(1, max(1, max_steps) + 1):
#         ty = (gy + step) * VOXEL_SIZE
#         if ty > SEA_LEVEL:
#             return SEA_LEVEL
#         wx, wz = gx * VOXEL_SIZE, gz * VOXEL_SIZE
#         # Stop at the chasm's rock ceiling if the water pocket is trapped below SEA_LEVEL
#         if not is_natural_open_water(seed, wx, ty, wz):
#             return round(top_y + VOXEL_SIZE * 0.45, 2)
#         top_y = ty
#     return SEA_LEVEL

# def flood_water_from_edit(seed: int, x: float, y: float, z: float, radius: float) -> dict | None:
#     """
#     Triggers ONLY when newly carved air touches an existing open water body.
#     Measures that joined water blob's true highest point and fills the connected tunnel up to that level.
#     """
#     if y - radius > SEA_LEVEL:
#         return None

#     gx0 = round(x / VOXEL_SIZE)
#     gy0 = round(y / VOXEL_SIZE)
#     gz0 = round(z / VOXEL_SIZE)
#     r_vox = int(math.ceil(radius / VOXEL_SIZE)) + 1

#     carved_air = []
#     for dx in range(-r_vox, r_vox + 1):
#         for dy in range(-r_vox, r_vox + 1):
#             for dz in range(-r_vox, r_vox + 1):
#                 cgx, cgy, cgz = gx0 + dx, gy0 + dy, gz0 + dz
#                 wx, wy, wz = cgx * VOXEL_SIZE, cgy * VOXEL_SIZE, cgz * VOXEL_SIZE
#                 if wy <= SEA_LEVEL and get_mesh_density(seed, wx, wy, wz) >= 0.0:
#                     if not is_natural_open_water(seed, wx, wy, wz):
#                         carved_air.append((cgx, cgy, cgz))

#     if not carved_air:
#         return None

#     # Find highest water surface among any breached water blobs
#     breached_level = None
#     for cgx, cgy, cgz in carved_air:
#         for nx, ny, nz in (
#             (cgx + 1, cgy, cgz), (cgx - 1, cgy, cgz),
#             (cgx, cgy + 1, cgz), (cgx, cgy - 1, cgz),
#             (cgx, cgy, cgz + 1), (cgx, cgy, cgz - 1),
#         ):
#             wx, wy, wz = nx * VOXEL_SIZE, ny * VOXEL_SIZE, nz * VOXEL_SIZE
#             if (nx, ny, nz) in flooded_voxel_levels or is_natural_open_water(seed, wx, wy, wz):
#                 blob_top = measure_water_blob_top(seed, nx, ny, nz)
#                 if breached_level is None or blob_top > breached_level:
#                     breached_level = blob_top

#     if breached_level is None:
#         return None

#     newly_flooded = []
#     min_y = breached_level
#     queue = deque(carved_air)
#     visited = set(carved_air)

#     while queue and len(newly_flooded) < 350:
#         cgx, cgy, cgz = queue.popleft()
#         wx, wy, wz = cgx * VOXEL_SIZE, cgy * VOXEL_SIZE, cgz * VOXEL_SIZE
#         if wy > breached_level or is_natural_open_water(seed, wx, wy, wz):
#             continue
#         if get_mesh_density(seed, wx, wy, wz) < 0.0:
#             continue

#         if (cgx, cgy, cgz) not in flooded_voxel_levels:
#             flooded_voxel_levels[(cgx, cgy, cgz)] = breached_level
#             newly_flooded.append([cgx, cgy, cgz])
#             if wy < min_y:
#                 min_y = wy

#         for nx, ny, nz in (
#             (cgx + 1, cgy, cgz), (cgx - 1, cgy, cgz),
#             (cgx, cgy - 1, cgz), (cgx, cgy + 1, cgz),
#             (cgx, cgy, cgz + 1), (cgx, cgy, cgz - 1),
#         ):
#             if (nx, ny, nz) not in visited:
#                 visited.add((nx, ny, nz))
#                 queue.append((nx, ny, nz))

#     if not newly_flooded:
#         return None

#     return {"start_y": round(min_y - 0.5, 2), "target_y": breached_level, "voxels": newly_flooded}


def get_base_surface_y(seed: int, x: float, z: float) -> float:
    s = seed * 0.013
    continent = (
        math.sin(x * 0.0045 + s) * 14.0
        + math.cos(z * 0.0045 - s * 0.7) * 14.0
        + math.sin((x + z) * 0.0025 + s) * 10.0
    )
    # Keep spawn peninsula near (0,0) safely above SEA_LEVEL (-2.0m)
    spawn_island = 8.0 * math.exp(-(x * x + z * z) / 2200.0)
    continent += spawn_island

    ridge_raw = 1.0 - abs(math.sin(x * 0.018 - s) * math.cos(z * 0.018 + s))
    mountain_mask = max(0.0, (continent - 2.0) / 18.0)
    mountains = (ridge_raw ** 2.2) * 24.0 * mountain_mask

    hills = Math_sin = math.sin(x * 0.07 - s * 2.0) * 2.0 + math.cos(z * 0.065 + s) * 2.0
    return continent + mountains + hills

# def flood_water_from_edit(seed: int, x: float, y: float, z: float, radius: float) -> list[list[int]]:
#     """Fast, bounded BFS flood (max 180 cave voxels) that stops at open ocean boundaries."""
#     if y - radius > SEA_LEVEL:
#         return []

#     gx0 = math.floor(x / VOXEL_SIZE)
#     gy0 = math.floor(y / VOXEL_SIZE)
#     gz0 = math.floor(z / VOXEL_SIZE)

#     has_water_source = False
#     seed_cells = []
#     for dx in (-2, -1, 0, 1, 2):
#         for dy in (-2, -1, 0, 1, 2):
#             for dz in (-2, -1, 0, 1, 2):
#                 wx = (gx0 + dx + 0.5) * VOXEL_SIZE
#                 wy = (gy0 + dy + 0.5) * VOXEL_SIZE
#                 wz = (gz0 + dz + 0.5) * VOXEL_SIZE
#                 if wy <= SEA_LEVEL and get_mesh_density(seed, wx, wy, wz) >= 0.0:
#                     if is_point_water(seed, wx, wy, wz):
#                         has_water_source = True
#                     elif get_base_surface_y(seed, wx, wz) >= SEA_LEVEL:
#                         seed_cells.append((gx0 + dx, gy0 + dy, gz0 + dz))

#     if not has_water_source or not seed_cells:
#         return []

#     newly_flooded = []
#     queue = deque(seed_cells)
#     visited = set(seed_cells)

#     while queue and len(newly_flooded) < 180:
#         cgx, cgy, cgz = queue.popleft()
#         wx = (cgx + 0.5) * VOXEL_SIZE
#         wy = (cgy + 0.5) * VOXEL_SIZE
#         wz = (cgz + 0.5) * VOXEL_SIZE
#         if wy > SEA_LEVEL or get_base_surface_y(seed, wx, wz) < SEA_LEVEL:
#             continue
#         if get_mesh_density(seed, wx, wy, wz) < 0.0:
#             continue

#         if (cgx, cgy, cgz) not in flooded_voxels:
#             flooded_voxels.add((cgx, cgy, cgz))
#             newly_flooded.append([cgx, cgy, cgz])

#         for nx, ny, nz in (
#             (cgx + 1, cgy, cgz), (cgx - 1, cgy, cgz),
#             (cgx, cgy - 1, cgz), (cgx, cgy + 1, cgz),
#             (cgx, cgy, cgz + 1), (cgx, cgy, cgz - 1),
#         ):
#             if (nx, ny, nz) not in visited:
#                 visited.add((nx, ny, nz))
#                 queue.append((nx, ny, nz))

#     return newly_flooded

def find_spawn_y(seed: int, x: float, z: float) -> float:
    y = get_base_surface_y(seed, x, z) + 8.0
    for _ in range(100):
        if get_mesh_density(seed, x, y, z) < 0.0:
            return round(max(SEA_LEVEL + 0.2, y + 0.15), 2)
        y -= 0.25
    return round(max(SEA_LEVEL + 0.2, get_base_surface_y(seed, x, z)), 2)

def raycast_terrain_hit(seed: int, origin: list[float], direction: list[float], max_reach: float = 4.5) -> tuple[float, float, float] | None:
    ox, oy, oz = origin
    dx, dy, dz = direction
    dlen = math.hypot(dx, dy, dz) or 1.0
    dx, dy, dz = dx / dlen, dy / dlen, dz / dlen

    step = 0.25
    steps = int(max_reach / step) + 1
    for i in range(1, steps + 1):
        t = i * step
        px, py, pz = ox + dx * t, oy + dy * t, oz + dz * t
        if get_mesh_density(seed, px, py, pz) < 0.0:
            return (round(px, 2), round(py, 2), round(pz, 2))
    return None

# def add_terrain_edit(seed: int, x: float, y: float, z: float, radius: float = 2.4, strength: float = 3.6) -> dict:
#     global _next_edit_id
#     cx, cy, cz = get_chunk_coords_3d(x, y, z)
#     key = f"{cx}:{cy}:{cz}"
#     edit = {
#         "id": _next_edit_id,
#         "x": round(x, 2),
#         "y": round(y, 2),
#         "z": round(z, 2),
#         "r": radius,
#         "strength": strength,
#     }
#     _next_edit_id += 1
#     terrain_edits.setdefault(key, []).append(edit)
#     new_water = flood_water_from_edit(seed, x, y, z, radius)
#     if new_water:
#         edit["flooded"] = new_water
#     return edit


pending_flood_queue: deque[tuple[int, int, int, float]] = deque()
_flood_visited: set[tuple[int, int, int]] = set()

# def step_water_flood(seed: int, budget: int = 35):
#     """Advances pending tunnel flood BFS by at most `budget` voxels per server tick (< 0.5ms)."""
#     if not pending_flood_queue:
#         return

#     open_cache: dict[tuple[int, int, int], bool] = {}

#     def is_open_cached(gx: int, gy: int, gz: int) -> bool:
#         key = (gx, gy, gz)
#         if key not in open_cache:
#             open_cache[key] = get_mesh_density(seed, gx * VOXEL_SIZE, gy * VOXEL_SIZE, gz * VOXEL_SIZE) >= 0.0
#         return open_cache[key]

#     processed = 0
#     while pending_flood_queue and processed < budget:
#         cgx, cgy, cgz, target_y = pending_flood_queue.popleft()
#         processed += 1
#         wx, wy, wz = cgx * VOXEL_SIZE, cgy * VOXEL_SIZE, cgz * VOXEL_SIZE
#         if wy > target_y or is_natural_open_water(seed, wx, wy, wz):
#             continue
#         if not is_open_cached(cgx, cgy, cgz):
#             continue

#         flooded_voxel_levels[(cgx, cgy, cgz)] = target_y
#         if len(flooded_voxel_levels) > 4000:
#             break

#         for nx, ny, nz in (
#             (cgx + 1, cgy, cgz), (cgx - 1, cgy, cgz),
#             (cgx, cgy - 1, cgz), (cgx, cgy + 1, cgz),
#             (cgx, cgy, cgz + 1), (cgx, cgy, cgz - 1),
#         ):
#             if (nx, ny, nz) not in _flood_visited:
#                 _flood_visited.add((nx, ny, nz))
#                 pending_flood_queue.append((nx, ny, nz, target_y))

# def flood_water_from_edit(seed: int, x: float, y: float, z: float, radius: float) -> dict | None:
#     """Detects a water breach in < 0.2ms, queues async server flood, and returns a tiny breach descriptor."""
#     if y - radius > SEA_LEVEL:
#         return None

#     gx0 = round(x / VOXEL_SIZE)
#     gy0 = round(y / VOXEL_SIZE)
#     gz0 = round(z / VOXEL_SIZE)
#     r_vox = int(math.ceil(radius / VOXEL_SIZE)) + 1

#     carved_air = []
#     for dx in range(-r_vox, r_vox + 1):
#         for dy in range(-r_vox, r_vox + 1):
#             for dz in range(-r_vox, r_vox + 1):
#                 cgx, cgy, cgz = gx0 + dx, gy0 + dy, gz0 + dz
#                 wx, wy, wz = cgx * VOXEL_SIZE, cgy * VOXEL_SIZE, cgz * VOXEL_SIZE
#                 if wy <= SEA_LEVEL and get_mesh_density(seed, wx, wy, wz) >= 0.0:
#                     if not is_natural_open_water(seed, wx, wy, wz):
#                         carved_air.append((cgx, cgy, cgz))

#     if not carved_air:
#         return None

#     breached_level = None
#     for cgx, cgy, cgz in carved_air:
#         for nx, ny, nz in (
#             (cgx + 1, cgy, cgz), (cgx - 1, cgy, cgz),
#             (cgx, cgy + 1, cgz), (cgx, cgy - 1, cgz),
#             (cgx, cgy, cgz + 1), (cgx, cgy, cgz - 1),
#         ):
#             wx, wy, wz = nx * VOXEL_SIZE, ny * VOXEL_SIZE, nz * VOXEL_SIZE
#             if (nx, ny, nz) in flooded_voxel_levels or is_natural_open_water(seed, wx, wy, wz):
#                 blob_top = measure_water_blob_top(seed, nx, ny, nz)
#                 if breached_level is None or blob_top > breached_level:
#                     breached_level = blob_top

#     if breached_level is None:
#         return None

#     for cgx, cgy, cgz in carved_air:
#         if (cgx, cgy, cgz) not in _flood_visited:
#             _flood_visited.add((cgx, cgy, cgz))
#             pending_flood_queue.append((cgx, cgy, cgz, breached_level))

#     return {"x": round(x, 2), "y": round(y, 2), "z": round(z, 2), "r": radius, "target_y": breached_level}


def analyze_breached_water_source(seed: int, start_gx: int, start_gy: int, start_gz: int) -> tuple[float, int]:
    """
    Scans the breached water body to find:
      1. Its true top surface elevation (target_y)
      2. Its available water volume in voxels (999999 if connected to the open ocean, else finite cavern pool size)
    """
    if (start_gx, start_gy, start_gz) in flooded_voxel_levels:
        return flooded_voxel_levels[(start_gx, start_gy, start_gz)], 999999

    top_y = start_gy * VOXEL_SIZE
    max_up = int((SEA_LEVEL - top_y) / VOXEL_SIZE) + 2
    for step in range(1, max(1, max_up) + 1):
        ty = (start_gy + step) * VOXEL_SIZE
        if ty > SEA_LEVEL:
            top_y = SEA_LEVEL
            break
        if not is_natural_open_water(seed, start_gx * VOXEL_SIZE, ty, start_gz * VOXEL_SIZE):
            top_y = round(top_y + VOXEL_SIZE * 0.45, 2)
            break
        top_y = ty

    # Measure connected source pool size (stops at 600 -> treated as open ocean / massive aquifer)
    pool_q = deque([(start_gx, start_gy, start_gz)])
    pool_seen = {(start_gx, start_gy, start_gz)}
    while pool_q and len(pool_seen) < 600:
        px, py, pz = pool_q.popleft()
        if get_base_surface_y(seed, px * VOXEL_SIZE, pz * VOXEL_SIZE) < SEA_LEVEL - 1.5:
            return SEA_LEVEL, 999999  # Connected to open sea -> unlimited volume
        for nx, ny, nz in (
            (px + 1, py, pz), (px - 1, py, pz),
            (px, py - 1, pz), (px, py + 1, pz),
            (px, py, pz + 1), (px, py, pz - 1),
        ):
            if (nx, ny, nz) not in pool_seen:
                wy = ny * VOXEL_SIZE
                if wy <= top_y and is_natural_open_water(seed, nx * VOXEL_SIZE, wy, nz):
                    pool_seen.add((nx, ny, nz))
                    pool_q.append((nx, ny, nz))

    max_fill_voxels = 999999 if len(pool_seen) >= 600 else max(24, int(len(pool_seen) * 0.85))
    return top_y, max_fill_voxels

def step_water_flood(seed: int, budget: int = 80):
    """Advances pending tunnel flood BFS by up to `budget` voxels per server tick (< 0.5ms)."""
    if not pending_flood_queue:
        return

    open_cache: dict[tuple[int, int, int], bool] = {}

    def is_open_cached(gx: int, gy: int, gz: int) -> bool:
        key = (gx, gy, gz)
        if key not in open_cache:
            open_cache[key] = get_mesh_density(seed, gx * VOXEL_SIZE, gy * VOXEL_SIZE, gz * VOXEL_SIZE) >= 0.0
        return open_cache[key]

    processed = 0
    while pending_flood_queue and processed < budget:
        cgx, cgy, cgz, target_y, remaining_vol = pending_flood_queue.popleft()
        processed += 1
        if remaining_vol <= 0:
            continue
        wx, wy, wz = cgx * VOXEL_SIZE, cgy * VOXEL_SIZE, cgz * VOXEL_SIZE
        if wy > target_y or is_natural_open_water(seed, wx, wy, wz):
            continue
        if not is_open_cached(cgx, cgy, cgz):
            continue

        flooded_voxel_levels[(cgx, cgy, cgz)] = target_y
        next_vol = remaining_vol - 1
        if next_vol <= 0 or len(flooded_voxel_levels) > 5000:
            continue

        for nx, ny, nz in (
            (cgx + 1, cgy, cgz), (cgx - 1, cgy, cgz),
            (cgx, cgy - 1, cgz), (cgx, cgy + 1, cgz),
            (cgx, cgy, cgz + 1), (cgx, cgy, cgz - 1),
        ):
            if (nx, ny, nz) not in _flood_visited:
                _flood_visited.add((nx, ny, nz))
                pending_flood_queue.append((nx, ny, nz, target_y, next_vol))

def flood_water_from_edit(seed: int, x: float, y: float, z: float, radius: float) -> dict | None:
    """
    Detects breaches into natural water OR extensions of already-flooded tunnels.
    Measures breach throat size (flow speed) and source water volume (finite vs ocean).
    """
    if y - radius > SEA_LEVEL:
        return None

    gx0 = round(x / VOXEL_SIZE)
    gy0 = round(y / VOXEL_SIZE)
    gz0 = round(z / VOXEL_SIZE)
    r_vox = int(math.ceil(radius / VOXEL_SIZE)) + 1

    carved_air = []
    for dx in range(-r_vox, r_vox + 1):
        for dy in range(-r_vox, r_vox + 1):
            for dz in range(-r_vox, r_vox + 1):
                cgx, cgy, cgz = gx0 + dx, gy0 + dy, gz0 + dz
                wx, wy, wz = cgx * VOXEL_SIZE, cgy * VOXEL_SIZE, cgz * VOXEL_SIZE
                if wy <= SEA_LEVEL and get_mesh_density(seed, wx, wy, wz) >= 0.0:
                    if not is_natural_open_water(seed, wx, wy, wz):
                        carved_air.append((cgx, cgy, cgz))

    if not carved_air:
        return None

    breached_level = None
    max_volume = 0
    throat_contacts = 0
    source_coord = None

    for cgx, cgy, cgz in carved_air:
        for nx, ny, nz in (
            (cgx + 1, cgy, cgz), (cgx - 1, cgy, cgz),
            (cgx, cgy + 1, cgz), (cgx, cgy - 1, cgz),
            (cgx, cgy, cgz + 1), (cgx, cgy, cgz - 1),
        ):
            wx, wy, wz = nx * VOXEL_SIZE, ny * VOXEL_SIZE, nz * VOXEL_SIZE
            if (nx, ny, nz) in flooded_voxel_levels:
                throat_contacts += 1
                lvl = flooded_voxel_levels[(nx, ny, nz)]
                if breached_level is None or lvl > breached_level:
                    breached_level = lvl
                    max_volume = 999999
            elif is_natural_open_water(seed, wx, wy, wz):
                throat_contacts += 1
                if source_coord is None:
                    source_coord = (nx, ny, nz)

    if source_coord is not None:
        lvl, vol = analyze_breached_water_source(seed, *source_coord)
        if breached_level is None or lvl >= breached_level:
            breached_level = lvl
            max_volume = max(max_volume, vol)

    if breached_level is None:
        return None

    # Allow re-visiting newly carved boundary voxels so digging outward from a flooded cave extends smoothly
    for cgx, cgy, cgz in carved_air:
        _flood_visited.add((cgx, cgy, cgz))
        pending_flood_queue.append((cgx, cgy, cgz, breached_level, max_volume))

    # Flow rate scales with breach throat size: narrow crack (~0.5 m/s) -> wide breach (~2.6 m/s)
    rise_speed = round(min(2.8, 0.45 + throat_contacts * 0.28), 2)
    return {
        "x": round(x, 2),
        "y": round(y, 2),
        "z": round(z, 2),
        "r": radius,
        "target_y": breached_level,
        "max_voxels": max_volume,
        "rise_speed": rise_speed,
    }


def add_terrain_edit(seed: int, x: float, y: float, z: float, radius: float = 2.4, strength: float = 3.6) -> dict:
    global _next_edit_id
    cx, cy, cz = get_chunk_coords_3d(x, y, z)
    key = f"{cx}:{cy}:{cz}"
    edit = {
        "id": _next_edit_id,
        "x": round(x, 2),
        "y": round(y, 2),
        "z": round(z, 2),
        "r": radius,
        "strength": strength,
    }
    _next_edit_id += 1
    terrain_edits.setdefault(key, []).append(edit)
    breach = flood_water_from_edit(seed, x, y, z, radius)
    if breach:
        edit["breach"] = breach
    return edit

def is_capsule_clear(seed: int, x: float, foot_y: float, z: float, radius: float = 0.28) -> bool:
    offsets = ((0.0, 0.0), (radius, 0.0), (-radius, 0.0), (0.0, radius), (0.0, -radius))
    for ox, oz in offsets:
        px, pz = x + ox, z + oz
        if (
            get_mesh_density(seed, px, foot_y + 0.55, pz) < 0.0
            or get_mesh_density(seed, px, foot_y + 1.10, pz) < 0.0
            or get_mesh_density(seed, px, foot_y + 1.55, pz) < 0.0
        ):
            return False
    return True

def find_floor_below(seed: int, x: float, start_y: float, z: float, max_scan: float = 2.5) -> float | None:
    step = 0.2
    d_prev = get_mesh_density(seed, x, start_y, z)
    if d_prev < 0.0:
        return None
    steps = int(max_scan / step) + 1
    for i in range(1, steps + 1):
        ty = start_y - i * step
        d_curr = get_mesh_density(seed, x, ty, z)
        if d_curr < 0.0:
            y_air = ty + step
            t = d_prev / (d_prev - d_curr)
            return round(y_air - t * step, 4)
        d_prev = d_curr
    return None

# def try_step_horizontal(seed: int, x: float, y: float, z: float, vx: float, vz: float, dt: float) -> tuple[float, float, float, bool]:
#     nx = x + vx * dt
#     nz = z + vz * dt
#     horiz_dist = math.hypot(nx - x, nz - z)
#     if horiz_dist < 1e-5:
#         return x, y, z, True

#     max_rise = horiz_dist * MAX_SLOPE_RATIO + 0.03
#     probe_top = y + max_rise
#     if get_mesh_density(seed, nx, probe_top, nz) < 0.0:
#         return x, y, z, False

#     floor_y = find_floor_below(seed, nx, probe_top, nz, max_scan=max_rise + 0.65)
#     if floor_y is not None:
#         rise = floor_y - y
#         if rise <= max_rise and is_capsule_clear(seed, nx, floor_y, nz):
#             slope_ratio = rise / horiz_dist
#             if slope_ratio > FEATHER_START_RATIO and MAX_SLOPE_RATIO > FEATHER_START_RATIO:

def try_step_horizontal(seed: int, x: float, y: float, z: float, vx: float, vz: float, dt: float) -> tuple[float, float, float, bool]:
    nx = x + vx * dt
    nz = z + vz * dt
    horiz_dist = math.hypot(nx - x, nz - z)
    if horiz_dist < 1e-5:
        return x, y, z, True

    max_rise = horiz_dist * MAX_SLOPE_RATIO + 0.03
    probe_top = y + max_rise
    if get_mesh_density(seed, nx, probe_top, nz) < 0.0:
        return x, y, z, False

    floor_y = find_floor_below(seed, nx, probe_top, nz, max_scan=max_rise + 0.65)
    if floor_y is not None:
        rise = floor_y - y
        if rise <= max_rise and is_capsule_clear(seed, nx, floor_y, nz):
            slope_ratio = rise / horiz_dist
            if slope_ratio > FEATHER_START_RATIO and MAX_SLOPE_RATIO > FEATHER_START_RATIO:
                t = min(1.0, (slope_ratio - FEATHER_START_RATIO) / (MAX_SLOPE_RATIO - FEATHER_START_RATIO))
                speed_mult = 1.0 - (1.0 - SLOPE_MIN_SPEED_MULT) * t
                nx = x + (nx - x) * speed_mult
                nz = z + (nz - z) * speed_mult
                feathered_floor = find_floor_below(seed, nx, y + max_rise, nz, max_scan=max_rise + 0.65)
                if feathered_floor is not None:
                    floor_y = feathered_floor
            return nx, floor_y, nz, True
        return x, y, z, False

    if is_capsule_clear(seed, nx, y, nz):
        return nx, y, nz, True
    return x, y, z, False

def solve_character_move(
    seed: int, x: float, y: float, z: float,
    vx: float, vy: float, vz: float,
    wish_vx: float, wish_vz: float,
    air_control: float, dt: float
) -> tuple[float, float, float, float, float, float, bool]:
    floor_here = find_floor_below(seed, x, y + 0.35, z, max_scan=0.55)
    grounded_now = (floor_here is not None) or (get_mesh_density(seed, x, y - 0.05, z) < 0.0)

    if grounded_now:
        vx, vz = wish_vx, wish_vz
    else:
        steer = min(1.0, air_control * 8.0 * dt)
        vx += (wish_vx - vx) * steer
        vz += (wish_vz - vz) * steer

    if abs(vx) > 0.001 or abs(vz) > 0.001:
        nx, ny, nz, ok = try_step_horizontal(seed, x, y, z, vx, vz, dt)
        if not ok:
            eps = 0.35
            cy = y + 0.85
            gx = get_mesh_density(seed, x + eps, cy, z) - get_mesh_density(seed, x - eps, cy, z)
            gz = get_mesh_density(seed, x, cy, z + eps) - get_mesh_density(seed, x, cy, z - eps)
            glen = math.hypot(gx, gz)
            if glen > 1e-4:
                nx_dir, nz_dir = gx / glen, gz / glen
                dot = vx * nx_dir + vz * nz_dir
                if dot < 0.0:
                    vx -= dot * nx_dir
                    vz -= dot * nz_dir
            nx, ny, nz, ok = try_step_horizontal(seed, x, y, z, vx, vz, dt)
            if not ok:
                vx, vz = 0.0, 0.0
                nx, ny, nz = x, y, z
        x, y, z = nx, ny, nz

    floor_y = find_floor_below(seed, x, y + 0.45, z, max_scan=max(0.7, abs(vy * dt) + 0.6))
    if floor_y is not None and y + vy * dt <= floor_y + 0.05:
        y = floor_y
        vy = 0.0
        grounded = True
    elif get_mesh_density(seed, x, y - 0.05, z) < 0.0:
        for i in range(1, 7):
            test_y = y + i * 0.2
            if get_mesh_density(seed, x, test_y, z) >= 0.0:
                y = round(test_y, 4)
                break
        vy = 0.0
        grounded = True
    else:
        vy = max(-28.0, vy - 18.0 * dt)
        y = round(y + vy * dt, 4)
        grounded = False

    return round(x, 4), round(y, 4), round(z, 4), round(vx, 3), round(vy, 3), round(vz, 3), grounded

















#########################################



# import math

# WORLD_SEED = 1337
# CHUNK_SIZE = 24.0
# VOXEL_SIZE = 1.5   # Must match client VOXEL_SIZE = 1.5

# # Map of "cx:cy:cz" -> list of {"x": float, "y": float, "z": float, "r": float, "strength": float}
# terrain_edits: dict[str, list[dict]] = {}

# def get_base_surface_y(seed: int, x: float, z: float) -> float:
#     s = seed * 0.013
#     ridge = math.sin(x * 0.025 + s) * math.cos(z * 0.025 - s) * 12.0
#     hills = math.sin(x * 0.09 - s * 2.0) * 2.2 + math.cos(z * 0.08 + s) * 2.2
#     return ridge + hills


# #### version 1 of cave formation
# # def get_density(seed: int, x: float, y: float, z: float) -> float:
# #     """
# #     3D Scalar Density Field (1 unit = 1 meter):
# #       density < 0.0 -> Solid earth/rock
# #       density >= 0.0 -> Open air / cavern space
# #     """
# #     surf_y = get_base_surface_y(seed, x, z)
# #     d = y - surf_y

# #     # 3D overhang & ridge folding
# #     s = seed * 0.017
# #     d += math.sin(x * 0.14 + y * 0.18 + s) * math.cos(z * 0.14 - s) * 1.6

# #     # Cave pockets can breach up to +1.5m above base surface to carve open cave mouths
# #     if y < surf_y + 1.5:
# #         cave_wave = (
# #             math.sin(x * 0.11 + s) * math.cos(y * 0.15)
# #             + math.sin(y * 0.13 - s) * math.cos(z * 0.11 + s)
# #             + math.sin(z * 0.12 + x * 0.09)
# #         )
# #         if cave_wave > 1.35:
# #             d += (cave_wave - 1.35) * 8.0

# #     # Apply any sculpted terrain edits (digging/molding) in nearby chunks
# #     cx, cy, cz = get_chunk_coords_3d(x, y, z)
# #     for dx in (-1, 0, 1):
# #         for dy in (-1, 0, 1):
# #             for dz in (-1, 0, 1):
# #                 edits = terrain_edits.get(f"{cx+dx}:{cy+dy}:{cz+dz}")
# #                 if not edits:
# #                     continue
# #                 for ed in edits:
# #                     dist = math.hypot(x - ed["x"], y - ed["y"], z - ed["z"])
# #                     if dist < ed["r"]:
# #                         falloff = 1.0 - (dist / ed["r"])
# #                         d += ed["strength"] * (falloff * falloff)

# #     return d


# #### version 2 of cave formation
# # def get_density(seed: int, x: float, y: float, z: float) -> float:
# #     surf_y = get_base_surface_y(seed, x, z)
# #     d = y - surf_y

# #     s = seed * 0.017
# #     d += math.sin(x * 0.14 + y * 0.18 + s) * math.cos(z * 0.14 - s) * 1.6

# #     # Winding interconnected cave tunnels (breaches up to +1.5m to open hillside mouths)
# #     if y < surf_y + 1.5:
# #         cave_wave = (
# #             math.sin(x * 0.055 + s) * math.cos(y * 0.09)
# #             + math.sin(y * 0.08 - s) * math.cos(z * 0.055 + s)
# #             + math.sin(z * 0.06 + x * 0.05)
# #         )
# #         if cave_wave > 0.85:
# #             d += (cave_wave - 0.85) * 10.0

# #     cx, cy, cz = get_chunk_coords_3d(x, y, z)
# #     for dx in (-1, 0, 1):
# #         for dy in (-1, 0, 1):
# #             for dz in (-1, 0, 1):
# #                 edits = terrain_edits.get(f"{cx+dx}:{cy+dy}:{cz+dz}")
# #                 if not edits:
# #                     continue
# #                 for ed in edits:
# #                     dist = math.hypot(x - ed["x"], y - ed["y"], z - ed["z"])
# #                     if dist < ed["r"]:
# #                         falloff = 1.0 - (dist / ed["r"])
# #                         d += ed["strength"] * (falloff * falloff)
# #     return d



# # #### version 3 of cave formation
# # def get_density(seed: int, x: float, y: float, z: float) -> float:
# #     surf_y = get_base_surface_y(seed, x, z)
# #     d = y - surf_y

# #     s = seed * 0.017
# #     d += math.sin(x * 0.14 + y * 0.18 + s) * math.cos(z * 0.14 - s) * 1.4

# #     # 3D Ridged Tunnel Tubes: where two 3D waves cross 0 simultaneously, a continuous winding tube forms
# #     if y < surf_y + 1.2:
# #         w1 = math.sin(x * 0.045 + math.sin(z * 0.03 + s) * 1.8) + math.cos(y * 0.085 - z * 0.035)
# #         w2 = math.cos(z * 0.045 + math.cos(x * 0.03 - s) * 1.8) + math.sin(y * 0.075 + x * 0.035)
# #         # Tube radius metric: smaller = narrower tunnel, larger = wider cavern passage
# #         tube_dist = math.hypot(w1, w2)
# #         tunnel_radius = 0.48
# #         if tube_dist < tunnel_radius:
# #             # Smoothly carve open air (+density) inside the winding tube
# #             carve = (1.0 - (tube_dist / tunnel_radius)) * 9.0
# #             d += carve

# #     cx, cy, cz = get_chunk_coords_3d(x, y, z)
# #     for dx in (-1, 0, 1):
# #         for dy in (-1, 0, 1):
# #             for dz in (-1, 0, 1):
# #                 edits = terrain_edits.get(f"{cx+dx}:{cy+dy}:{cz+dz}")
# #                 if not edits:
# #                     continue
# #                 for ed in edits:
# #                     dist = math.hypot(x - ed["x"], y - ed["y"], z - ed["z"])
# #                     if dist < ed["r"]:
# #                         falloff = 1.0 - (dist / ed["r"])
# #                         d += ed["strength"] * (falloff * falloff)
# #     return d


# # # #### version 4 of cave formation
# # def get_density(seed: int, x: float, y: float, z: float) -> float:
# #     surf_y = get_base_surface_y(seed, x, z)
# #     # d = y - surf_y
# #     d = max(-2.5, y - surf_y)


# #     s = seed * 0.017
# #     d += math.sin(x * 0.14 + y * 0.18 + s) * math.cos(z * 0.14 - s) * 1.4

# #     # Regional cave mask: restricts caves to natural karst/mountain zones (~150m scale)
# #     cave_region = math.sin(x * 0.009 + s) * math.cos(z * 0.009 - s)
# #     if y < surf_y + 1.0 and cave_region > 0.25:
# #         # Coupled (x, y, z) waves pitch tunnels downward so they dive deep underground
# #         w1 = math.sin(x * 0.045 + y * 0.13 + math.sin(z * 0.03 + s) * 1.6)
# #         w2 = math.cos(z * 0.045 - y * 0.12 + math.cos(x * 0.03 - s) * 1.6)
# #         tube_dist = math.hypot(w1, w2)
# #         tunnel_radius = 0.42 * min(1.0, (cave_region - 0.25) * 3.0)
# #         if tube_dist < tunnel_radius:
# #             carve = (1.0 - (tube_dist / tunnel_radius)) * 10.0
# #             d += carve

# #     cx, cy, cz = get_chunk_coords_3d(x, y, z)
# #     for dx in (-1, 0, 1):
# #         for dy in (-1, 0, 1):
# #             for dz in (-1, 0, 1):
# #                 edits = terrain_edits.get(f"{cx+dx}:{cy+dy}:{cz+dz}")
# #                 if not edits:
# #                     continue
# #                 for ed in edits:
# #                     dist = math.hypot(x - ed["x"], y - ed["y"], z - ed["z"])
# #                     if dist < ed["r"]:
# #                         falloff = 1.0 - (dist / ed["r"])
# #                         d += ed["strength"] * (falloff * falloff)
# #     return d

# # # # #### version 5 of cave formation
# # def get_density(seed: int, x: float, y: float, z: float) -> float:
# #     surf_y = get_base_surface_y(seed, x, z)
# #     d = max(-2.5, y - surf_y)

# #     s = seed * 0.017
# #     d += math.sin(x * 0.14 + y * 0.18 + s) * math.cos(z * 0.14 - s) * 1.4

# #     # Warped regional cave mask so cave zones aren't a uniform grid
# #     rx = x + math.sin(z * 0.02 + s) * 28.0
# #     rz = z + math.cos(x * 0.02 - s) * 28.0
# #     cave_region = math.sin(rx * 0.009 + s) * math.cos(rz * 0.009 - s)

# #     if y < surf_y + 1.0 and cave_region > 0.22:
# #         # 1. Multi-octave 3D domain warp to bend straight tubes into organic tunnels
# #         wx = (
# #             x
# #             + math.sin(y * 0.055 + z * 0.032 + s) * 11.0
# #             + math.cos(z * 0.085 - y * 0.04 + s * 1.3) * 4.5
# #         )
# #         wy = (
# #             y
# #             + math.cos(x * 0.045 + z * 0.045 - s) * 6.5
# #             + math.sin(x * 0.09 - z * 0.07 + s * 0.7) * 2.5
# #         )
# #         wz = (
# #             z
# #             + math.cos(y * 0.055 + x * 0.032 - s) * 11.0
# #             + math.sin(x * 0.085 + y * 0.04 - s * 1.7) * 4.5
# #         )

# #         # 2. Orthogonal warped waves (Perlin worms / spaghetti caves)
# #         w1 = math.sin(wx * 0.042 + wy * 0.065 + s)
# #         w2 = math.cos(wz * 0.042 - wy * 0.058 - s * 1.1)
# #         tube_dist = math.hypot(w1, w2)

# #         # 3. Modulate radius along the path for chambers & tight bottlenecks
# #         size_mod = 0.65 + 0.55 * math.sin(wx * 0.025 - wz * 0.028 + wy * 0.03 + s)
# #         region_fade = min(1.0, (cave_region - 0.22) * 3.5)
# #         tunnel_radius = 0.44 * size_mod * region_fade

# #         if tube_dist < tunnel_radius:
# #             # 4. High-frequency roughness so walls/floors aren't smooth cylinders
# #             roughness = (
# #                 math.sin(x * 0.23 + z * 0.19 + s) * math.cos(y * 0.27 - s) * 0.28
# #             )
# #             profile = 1.0 - (tube_dist / tunnel_radius)
# #             carve = (profile * profile * 11.0) + (roughness * profile * 4.0)
# #             if carve > 0.0:
# #                 d += carve

# #     cx, cy, cz = get_chunk_coords_3d(x, y, z)
# #     for dx in (-1, 0, 1):
# #         for dy in (-1, 0, 1):
# #             for dz in (-1, 0, 1):
# #                 edits = terrain_edits.get(f"{cx+dx}:{cy+dy}:{cz+dz}")
# #                 if not edits:
# #                     continue
# #                 for ed in edits:
# #                     dist = math.hypot(x - ed["x"], y - ed["y"], z - ed["z"])
# #                     if dist < ed["r"]:
# #                         falloff = 1.0 - (dist / ed["r"])
# #                         d += ed["strength"] * (falloff * falloff)
# #     return d


# # # # # #### version 6 of cave formation
# # def get_density(seed: int, x: float, y: float, z: float) -> float:
# #     surf_y = get_base_surface_y(seed, x, z)
# #     d = max(-2.5, y - surf_y)

# #     s = seed * 0.017
# #     d += math.sin(x * 0.14 + y * 0.18 + s) * math.cos(z * 0.14 - s) * 1.4

# #     # Surface entrance mask: keeps most caves hidden underground for digging,
# #     # while opening rare natural cave mouths at specific spots
# #     entrance_mask = math.sin(x * 0.013 + s * 2.1) * math.cos(z * 0.013 - s * 1.7)
# #     max_y = surf_y + 1.5 if entrance_mask > 0.68 else surf_y - 4.5

# #     if y < max_y:
# #         # 1. Strong 3D domain warp so paths twist, turn, and change pitch unpredictably
# #         wx = (
# #             x
# #             + math.sin(y * 0.048 + z * 0.031 + s) * 15.0
# #             + math.cos(z * 0.095 - y * 0.052 + s * 1.3) * 5.5
# #         )
# #         wy = (
# #             y
# #             + math.cos(x * 0.041 + z * 0.044 - s) * 8.5
# #             + math.sin(x * 0.088 - z * 0.073 + s * 0.7) * 3.2
# #         )
# #         wz = (
# #             z
# #             + math.cos(y * 0.048 + x * 0.031 - s) * 15.0
# #             + math.sin(x * 0.095 + y * 0.052 - s * 1.7) * 5.5
# #         )

# #         # High-frequency rock roughness for jagged walls and natural floors
# #         roughness = (
# #             math.sin(x * 0.22 + z * 0.19 + s) * math.cos(y * 0.26 - s) * 0.35
# #             + math.sin(x * 0.47 - y * 0.41 + z * 0.38) * 0.15
# #         )

# #         carve = 0.0

# #         # 2. WORM A: Primary winding tunnels (changes shape/width along path)
# #         a1 = math.sin(wx * 0.038 + wy * 0.062 + s)
# #         a2 = math.cos(wz * 0.038 - wy * 0.054 - s * 1.1)
# #         dist_a = math.hypot(a1, a2)
# #         mod_a = 0.55 + 0.65 * math.sin(wx * 0.022 - wz * 0.027 + wy * 0.035 + s)
# #         rad_a = 0.36 * mod_a
# #         if dist_a < rad_a:
# #             p = 1.0 - (dist_a / rad_a)
# #             carve = max(carve, (p * p * 11.5) + (roughness * p * 4.5))

# #         # 3. WORM B: Secondary branching tunnels at an offset angle (creates junctions/forks)
# #         b1 = math.sin((wx * 0.046 - wz * 0.024) + wy * 0.045 + s * 2.3)
# #         b2 = math.cos((wz * 0.046 + wx * 0.024) - wy * 0.052 + s * 1.9)
# #         dist_b = math.hypot(b1, b2)
# #         mod_b = 0.45 + 0.65 * math.cos(wx * 0.031 + wz * 0.021 - wy * 0.028 - s)
# #         rad_b = 0.31 * mod_b
# #         if dist_b < rad_b:
# #             p = 1.0 - (dist_b / rad_b)
# #             carve = max(carve, (p * p * 10.5) + (roughness * p * 4.0))

# #         # 4. TUMBLING CAVERNS: Large hollowed-out rooms deeper underground
# #         if y < surf_y - 10.0:
# #             chamber_field = (
# #                 math.sin(wx * 0.021 + s * 0.8)
# #                 * math.cos(wy * 0.032 - s * 1.2)
# #                 * math.sin(wz * 0.021 + s * 1.5)
# #             )
# #             # Threshold controls how rare/large the giant rooms are (lower = bigger/more frequent)
# #             if chamber_field > 0.42:
# #                 p = (chamber_field - 0.42) / 0.58
# #                 carve = max(carve, (p * 16.0) + (roughness * 3.5))

# #         if carve > 0.0:
# #             d += carve

# #     cx, cy, cz = get_chunk_coords_3d(x, y, z)
# #     for dx in (-1, 0, 1):
# #         for dy in (-1, 0, 1):
# #             for dz in (-1, 0, 1):
# #                 edits = terrain_edits.get(f"{cx+dx}:{cy+dy}:{cz+dz}")
# #                 if not edits:
# #                     continue
# #                 for ed in edits:
# #                     dist = math.hypot(x - ed["x"], y - ed["y"], z - ed["z"])
# #                     if dist < ed["r"]:
# #                         falloff = 1.0 - (dist / ed["r"])
# #                         d += ed["strength"] * (falloff * falloff)
# #     return d

# # # # # # #### version 7 of cave formation
# # def _hash3(ix: int, iy: int, iz: int, seed: int) -> float:
# #     n = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
# #     n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
# #     return ((n ^ (n >> 16)) & 0xFFFF) / 32768.0 - 1.0


# # def _noise3(x: float, y: float, z: float, seed: int) -> float:
# #     ix = math.floor(x)
# #     iy = math.floor(y)
# #     iz = math.floor(z)
# #     fx = x - ix
# #     fy = y - iy
# #     fz = z - iz
# #     ux = fx * fx * (3.0 - 2.0 * fx)
# #     uy = fy * fy * (3.0 - 2.0 * fy)
# #     uz = fz * fz * (3.0 - 2.0 * fz)

# #     c000 = _hash3(ix, iy, iz, seed)
# #     c100 = _hash3(ix + 1, iy, iz, seed)
# #     c010 = _hash3(ix, iy + 1, iz, seed)
# #     c110 = _hash3(ix + 1, iy + 1, iz, seed)
# #     c001 = _hash3(ix, iy, iz + 1, seed)
# #     c101 = _hash3(ix + 1, iy, iz + 1, seed)
# #     c011 = _hash3(ix, iy + 1, iz + 1, seed)
# #     c111 = _hash3(ix + 1, iy + 1, iz + 1, seed)

# #     x00 = c000 + (c100 - c000) * ux
# #     x10 = c010 + (c110 - c010) * ux
# #     x01 = c001 + (c101 - c001) * ux
# #     x11 = c011 + (c111 - c011) * ux
# #     y0 = x00 + (x10 - x00) * uy
# #     y1 = x01 + (x11 - x01) * uy
# #     return y0 + (y1 - y0) * uz


# # def get_density(seed: int, x: float, y: float, z: float) -> float:
# #     surf_y = get_base_surface_y(seed, x, z)
# #     d = max(-2.5, y - surf_y)

# #     s = seed * 0.017
# #     d += math.sin(x * 0.14 + y * 0.18 + s) * math.cos(z * 0.14 - s) * 1.4

# #     # Non-repeating surface entrance mask (rare natural openings, mostly buried for digging)
# #     entrance_noise = _noise3(x * 0.018, 0.0, z * 0.018, seed + 11)
# #     max_y = surf_y + 1.5 if entrance_noise > 0.56 else surf_y - 3.8

# #     if y < max_y:
# #         # 1. Aperiodic 3D domain warp (breaks all grid symmetry; keeps Y warp gentler for walkable grades)
# #         warp_x = _noise3(x * 0.024, y * 0.028, z * 0.024, seed + 101) * 18.0
# #         warp_y = _noise3(x * 0.026, y * 0.032, z * 0.026, seed + 202) * 7.5
# #         warp_z = _noise3(x * 0.024, y * 0.028, z * 0.024, seed + 303) * 18.0

# #         wx = x + warp_x + math.sin(z * 0.055 + y * 0.04 + s) * 4.5
# #         wy = y + warp_y + math.cos(x * 0.045 - z * 0.045 - s) * 2.2
# #         wz = z + warp_z + math.cos(x * 0.055 - y * 0.04 - s) * 4.5

# #         # Organic rock roughness
# #         roughness = (
# #             _noise3(x * 0.14, y * 0.18, z * 0.14, seed + 404) * 0.65
# #             + math.sin(x * 0.31 + z * 0.27 + s) * math.cos(y * 0.35) * 0.2
# #         )

# #         # Stretch Y slightly so tunnels and caverns are wider than tall (more walkable floors)
# #         wy_walk = wy * 1.45

# #         carve = 0.0

# #         # 2. WORM A: Main wide arterial tunnels (generous gauge + stays open longer)
# #         a1 = math.sin(wx * 0.034 + wy_walk * 0.042 + s)
# #         a2 = math.cos(wz * 0.034 - wy_walk * 0.039 - s * 1.1)
# #         dist_a = math.hypot(a1, a2)
# #         gauge_a = _noise3(wx * 0.022, wy * 0.022, wz * 0.022, seed + 505)
# #         # Base radius stays >= 0.28 so main tunnels rarely fizzle out immediately
# #         rad_a = 0.36 + max(-0.08, gauge_a * 0.22)
# #         if dist_a < rad_a:
# #             p = 1.0 - (dist_a / rad_a)
# #             carve = max(carve, (p * p * 12.5) + (roughness * p * 3.8))

# #         # 3. WORM B: Primary branching network (crosses Worm A to create forks & loops)
# #         b1 = math.sin((wx * 0.043 - wz * 0.026) + wy_walk * 0.046 + s * 2.3)
# #         b2 = math.cos((wz * 0.043 + wx * 0.026) - wy_walk * 0.044 + s * 1.9)
# #         dist_b = math.hypot(b1, b2)
# #         gauge_b = _noise3(wx * 0.028, wy * 0.028, wz * 0.028, seed + 606)
# #         rad_b = 0.31 + gauge_b * 0.20
# #         if dist_b < rad_b:
# #             p = 1.0 - (dist_b / rad_b)
# #             carve = max(carve, (p * p * 11.0) + (roughness * p * 3.5))

# #         # 4. WORM C: Tighter side-passages & vertical connectors
# #         c1 = math.sin((wx * 0.031 + wz * 0.048) - wy * 0.068 - s * 0.7)
# #         c2 = math.cos((wz * 0.031 - wx * 0.048) + wy * 0.062 + s * 1.4)
# #         dist_c = math.hypot(c1, c2)
# #         gauge_c = _noise3(wx * 0.035, wy * 0.035, wz * 0.035, seed + 707)
# #         rad_c = 0.24 + gauge_c * 0.16
# #         if dist_c < rad_c:
# #             p = 1.0 - (dist_c / rad_c)
# #             carve = max(carve, (p * p * 10.0) + (roughness * p * 3.2))

# #         # 5. ATTACHED ROOM BULBS: Swells tunnels into irregular chambers along their path
# #         nearest_worm = min(dist_a, dist_b)
# #         if nearest_worm < 0.55:
# #             bulb_noise = _noise3(wx * 0.036, wy * 0.045, wz * 0.036, seed + 808)
# #             if bulb_noise > 0.22:
# #                 bulb_rad = 0.35 + (bulb_noise - 0.22) * 0.75
# #                 if nearest_worm < bulb_rad:
# #                     p = 1.0 - (nearest_worm / bulb_rad)
# #                     carve = max(carve, (p * 14.0) + (roughness * 3.0))

# #         # 6. APERIODIC LARGE CAVERNS: Truly irregular sizes, shapes, and walkable terraced floors
# #         if y < surf_y - 9.0:
# #             cavern_shape = (
# #                 _noise3(wx * 0.017, wy * 0.028, wz * 0.017, seed + 909) * 0.72
# #                 + _noise3(wx * 0.041, wy * 0.055, wz * 0.041, seed + 1010) * 0.28
# #             )
# #             # Threshold varies regionally so some caverns are huge halls and others are small pockets
# #             local_thresh = 0.34 + _noise3(x * 0.008, 0.0, z * 0.008, seed + 1111) * 0.14
# #             if cavern_shape > local_thresh:
# #                 p = (cavern_shape - local_thresh) / (1.0 - local_thresh)
# #                 # Flatten bottom slightly so big rooms have walkable floors instead of deep funnel pits
# #                 floor_bias = max(0.0, math.sin(wy * 0.09 + s) * 0.25)
# #                 carve = max(carve, (p * 17.5) - floor_bias + (roughness * 2.8))

# #         if carve > 0.0:
# #             d += carve

# #     cx, cy, cz = get_chunk_coords_3d(x, y, z)
# #     for dx in (-1, 0, 1):
# #         for dy in (-1, 0, 1):
# #             for dz in (-1, 0, 1):
# #                 edits = terrain_edits.get(f"{cx+dx}:{cy+dy}:{cz+dz}")
# #                 if not edits:
# #                     continue
# #                 for ed in edits:
# #                     dist = math.hypot(x - ed["x"], y - ed["y"], z - ed["z"])
# #                     if dist < ed["r"]:
# #                         falloff = 1.0 - (dist / ed["r"])
# #                         d += ed["strength"] * (falloff * falloff)
# #     return d


# # # # # # #### version 8 of cave formation
# def _hash3(ix: int, iy: int, iz: int, seed: int) -> float:
#     n = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + seed * 1274126177) & 0xFFFFFFFF
#     n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
#     return ((n ^ (n >> 16)) & 0xFFFF) / 32768.0 - 1.0


# def _noise3(x: float, y: float, z: float, seed: int) -> float:
#     ix = math.floor(x)
#     iy = math.floor(y)
#     iz = math.floor(z)
#     fx = x - ix
#     fy = y - iy
#     fz = z - iz
#     ux = fx * fx * (3.0 - 2.0 * fx)
#     uy = fy * fy * (3.0 - 2.0 * fy)
#     uz = fz * fz * (3.0 - 2.0 * fz)

#     c000 = _hash3(ix, iy, iz, seed)
#     c100 = _hash3(ix + 1, iy, iz, seed)
#     c010 = _hash3(ix, iy + 1, iz, seed)
#     c110 = _hash3(ix + 1, iy + 1, iz, seed)
#     c001 = _hash3(ix, iy, iz + 1, seed)
#     c101 = _hash3(ix + 1, iy, iz + 1, seed)
#     c011 = _hash3(ix, iy + 1, iz + 1, seed)
#     c111 = _hash3(ix + 1, iy + 1, iz + 1, seed)

#     x00 = c000 + (c100 - c000) * ux
#     x10 = c010 + (c110 - c010) * ux
#     x01 = c001 + (c101 - c001) * ux
#     x11 = c011 + (c111 - c011) * ux
#     y0 = x00 + (x10 - x00) * uy
#     y1 = x01 + (x11 - x01) * uy
#     return y0 + (y1 - y0) * uz


# def get_density(seed: int, x: float, y: float, z: float) -> float:
#     surf_y = get_base_surface_y(seed, x, z)
#     d = max(-2.5, y - surf_y)

#     s = seed * 0.017
#     d += math.sin(x * 0.14 + y * 0.18 + s) * math.cos(z * 0.14 - s) * 1.4

#     # === TUNING KNOBS (Keep mirrored in worldClient.js) ===
#     CAVE_SPREAD = 2.4       # Higher = networks spaced further apart & longer tunnels (try 1.8 - 3.5)
#     ENTRANCE_RARITY = 0.64  # Higher = rarer surface openings (-1.0 to 1.0; 0.64 is quite rare)
#     DEEP_START = 18.0       # Depth (m) where dense branching & huge caverns begin ramping up
#     DEEP_FULL = 65.0        # Depth (m) where underground networks reach max density
#     # ======================================================

#     depth = surf_y - y

#     # Rare surface entrances; otherwise keep caves buried under a solid crust for digging
#     entrance_noise = _noise3((x / CAVE_SPREAD) * 0.025, 0.0, (z / CAVE_SPREAD) * 0.025, seed + 11)
#     max_y = surf_y + 1.5 if entrance_noise > ENTRANCE_RARITY else surf_y - 5.0

#     if y < max_y:
#         # Depth factor: 0.0 near surface -> 1.0 deep underground
#         deep_t = max(0.0, min(1.0, (depth - DEEP_START) / max(1.0, DEEP_FULL - DEEP_START)))

#         # Regional cluster mask: makes shallow networks sparse & isolated, deep networks dense
#         region_noise = _noise3(
#             (x / CAVE_SPREAD) * 0.016,
#             y * 0.008,
#             (z / CAVE_SPREAD) * 0.016,
#             seed + 55,
#         )
#         # Near surface requires region_noise > 0.22; deep underground opens almost everywhere (> -0.45)
#         region_thresh = 0.22 - deep_t * 0.67

#         if region_noise > region_thresh:
#             # Stretch X/Z by CAVE_SPREAD so tunnels run much longer and wind over vast distances
#             sx = x / CAVE_SPREAD
#             sz = z / CAVE_SPREAD

#             # 1. Long-wavelength 3D domain warp for sweeping, organic paths
#             warp_x = _noise3(sx * 0.022, y * 0.022, sz * 0.022, seed + 101) * 14.0
#             warp_y = _noise3(sx * 0.024, y * 0.028, sz * 0.024, seed + 202) * 8.0
#             warp_z = _noise3(sx * 0.022, y * 0.022, sz * 0.022, seed + 303) * 14.0

#             wx = sx + warp_x + math.sin(sz * 0.05 + y * 0.035 + s) * 3.2
#             wy = y + warp_y + math.cos(sx * 0.04 - sz * 0.04 - s) * 2.2
#             wz = sz + warp_z + math.cos(sx * 0.05 - y * 0.035 - s) * 3.2

#             # High-frequency rock detail stays in world-space (x, y, z) so walls stay crisp
#             roughness = (
#                 _noise3(x * 0.14, y * 0.18, z * 0.14, seed + 404) * 0.65
#                 + math.sin(x * 0.31 + z * 0.27 + s) * math.cos(y * 0.35) * 0.2
#             )

#             # Flatten vertical profile slightly for walkable floors
#             wy_walk = wy * 1.35
#             carve = 0.0

#             # 2. WORM A: Long arterial tunnels (low-frequency gauge so they travel far before pinching)
#             a1 = math.sin(wx * 0.042 + wy_walk * 0.038 + s)
#             a2 = math.cos(wz * 0.042 - wy_walk * 0.035 - s * 1.1)
#             dist_a = math.hypot(a1, a2)
#             gauge_a = _noise3(wx * 0.012, wy * 0.015, wz * 0.012, seed + 505)
#             rad_a = 0.32 + max(-0.07, gauge_a * 0.18)
#             if dist_a < rad_a:
#                 p = 1.0 - (dist_a / rad_a)
#                 carve = max(carve, (p * p * 12.5) + (roughness * p * 3.8))

#             # 3. WORM B: Branching network (sparse near surface, heavily active as you go deeper)
#             b1 = math.sin((wx * 0.052 - wz * 0.031) + wy_walk * 0.042 + s * 2.3)
#             b2 = math.cos((wz * 0.052 + wx * 0.031) - wy_walk * 0.040 + s * 1.9)
#             dist_b = math.hypot(b1, b2)
#             gauge_b = _noise3(wx * 0.016, wy * 0.020, wz * 0.016, seed + 606)
#             rad_b = (0.20 + deep_t * 0.12) + gauge_b * 0.18
#             if dist_b < rad_b:
#                 p = 1.0 - (dist_b / rad_b)
#                 carve = max(carve, (p * p * 11.0) + (roughness * p * 3.5))

#             # 4. WORM C: Deep-layer dense cross-tunnels & vertical connectors
#             if deep_t > 0.15:
#                 c1 = math.sin((wx * 0.038 + wz * 0.058) - wy * 0.062 - s * 0.7)
#                 c2 = math.cos((wz * 0.038 - wx * 0.058) + wy * 0.058 + s * 1.4)
#                 dist_c = math.hypot(c1, c2)
#                 gauge_c = _noise3(wx * 0.022, wy * 0.025, wz * 0.022, seed + 707)
#                 rad_c = (0.14 + deep_t * 0.14) + gauge_c * 0.15
#                 if dist_c < rad_c:
#                     p = 1.0 - (dist_c / rad_c)
#                     carve = max(carve, (p * p * 10.0) + (roughness * p * 3.2))

#             # 5. ATTACHED ROOM BULBS: Periodic chambers swelling along tunnel paths
#             nearest_worm = min(dist_a, dist_b)
#             if nearest_worm < 0.52:
#                 bulb_noise = _noise3(wx * 0.032, wy * 0.042, wz * 0.032, seed + 808)
#                 if bulb_noise > 0.24:
#                     bulb_rad = 0.30 + (bulb_noise - 0.24) * 0.70
#                     if nearest_worm < bulb_rad:
#                         p = 1.0 - (nearest_worm / bulb_rad)
#                         carve = max(carve, (p * 14.0) + (roughness * 3.0))

#             # 6. MASSIVE DEEP CAVERNS: Rare mid-depth pockets, huge & frequent deep underground
#             if depth > 14.0:
#                 cavern_shape = (
#                     _noise3(wx * 0.018, wy * 0.026, wz * 0.018, seed + 909) * 0.72
#                     + _noise3(wx * 0.042, wy * 0.052, wz * 0.042, seed + 1010) * 0.28
#                 )
#                 # Threshold drops with depth: 0.48 (rare mid-depth) -> 0.26 (huge deep halls)
#                 depth_cavern_bias = deep_t * 0.22
#                 local_thresh = (
#                     (0.48 - depth_cavern_bias)
#                     + _noise3(sx * 0.012, 0.0, sz * 0.012, seed + 1111) * 0.12
#                 )
#                 if cavern_shape > local_thresh:
#                     p = (cavern_shape - local_thresh) / (1.0 - local_thresh)
#                     floor_bias = max(0.0, math.sin(wy * 0.09 + s) * 0.25)
#                     carve = max(carve, (p * 18.0) - floor_bias + (roughness * 2.8))

#             if carve > 0.0:
#                 d += carve

#     cx, cy, cz = get_chunk_coords_3d(x, y, z)
#     for dx in (-1, 0, 1):
#         for dy in (-1, 0, 1):
#             for dz in (-1, 0, 1):
#                 edits = terrain_edits.get(f"{cx+dx}:{cy+dy}:{cz+dz}")
#                 if not edits:
#                     continue
#                 for ed in edits:
#                     dist = math.hypot(x - ed["x"], y - ed["y"], z - ed["z"])
#                     if dist < ed["r"]:
#                         falloff = 1.0 - (dist / ed["r"])
#                         d += ed["strength"] * (falloff * falloff)
#     return d





# def get_mesh_density(seed: int, x: float, y: float, z: float) -> float:
#     """Trilinearly interpolates the 1.5m voxel grid corners so server feet match the visual mesh 1:1."""
#     vs = VOXEL_SIZE
#     gx = math.floor(x / vs)
#     gy = math.floor(y / vs)
#     gz = math.floor(z / vs)
#     fx = (x - gx * vs) / vs
#     fy = (y - gy * vs) / vs
#     fz = (z - gz * vs) / vs

#     x0, x1 = gx * vs, (gx + 1) * vs
#     y0, y1 = gy * vs, (gy + 1) * vs
#     z0, z1 = gz * vs, (gz + 1) * vs

#     c000 = get_density(seed, x0, y0, z0)
#     c100 = get_density(seed, x1, y0, z0)
#     c010 = get_density(seed, x0, y1, z0)
#     c110 = get_density(seed, x1, y1, z0)
#     c001 = get_density(seed, x0, y0, z1)
#     c101 = get_density(seed, x1, y0, z1)
#     c011 = get_density(seed, x0, y1, z1)
#     c111 = get_density(seed, x1, y1, z1)

#     c00 = c000 * (1 - fx) + c100 * fx
#     c10 = c010 * (1 - fx) + c110 * fx
#     c01 = c001 * (1 - fx) + c101 * fx
#     c11 = c011 * (1 - fx) + c111 * fx

#     c0 = c00 * (1 - fy) + c10 * fy
#     c1 = c01 * (1 - fy) + c11 * fy
#     return c0 * (1 - fz) + c1 * fz

# def get_chunk_coords_3d(x: float, y: float, z: float) -> tuple[int, int, int]:
#     return math.floor(x / CHUNK_SIZE), math.floor(y / CHUNK_SIZE), math.floor(z / CHUNK_SIZE)

# def find_spawn_y(seed: int, x: float, z: float) -> float:
#     """Finds top solid surface Y at (x, z) for initial spawning."""
#     y = get_base_surface_y(seed, x, z) + 6.0
#     for _ in range(80):
#         if get_mesh_density(seed, x, y, z) < 0.0:
#             return round(y + 0.15, 2)
#         y -= 0.25
#     return round(get_base_surface_y(seed, x, z), 2)

# # def resolve_ground_y(seed: int, x: float, current_y: float, z: float, dt: float) -> float:
# #     """
# #     Cave-aware 3D foot solver matching the 1.5m trilinear voxel mesh:
# #     - Probes from waist height (+0.75m) so walking under cave roofs never snaps onto the ceiling.
# #     - Checks head clearance (+1.2m) before stepping up slopes so low cave lips act as solid walls.
# #     """
# #     step = 0.25
# #     waist_y = current_y + 0.75
# #     d_prev = get_mesh_density(seed, x, waist_y, z)

# #     # 1. Waist is in open air: scan downward for floor or fall smoothly into cavern
# #     if d_prev >= 0.0:
# #         max_drop = max(2.0, 18.0 * dt)
# #         steps = int(max_drop / step) + 1
# #         for i in range(1, steps + 1):
# #             test_y = waist_y - i * step
# #             d_curr = get_mesh_density(seed, x, test_y, z)
# #             if d_curr < 0.0:
# #                 y_air = test_y + step
# #                 t = d_prev / (d_prev - d_curr)
# #                 return round(y_air - t * step, 4)
# #             d_prev = d_curr
# #         return round(current_y - max_drop, 4)

# #     # 2. Waist hit solid ground (walking uphill): step up only if head space above is clear
# #     for i in range(1, 5):  # Up to +1.0m slope step
# #         test_y = waist_y + i * step
# #         d_curr = get_mesh_density(seed, x, test_y, z)
# #         if d_curr >= 0.0:
# #             if get_mesh_density(seed, x, test_y + 1.2, z) >= 0.0:
# #                 y_solid = test_y - step
# #                 t = d_prev / (d_prev - d_curr)
# #                 return round(y_solid + t * step, 4)
# #             break
# #         d_prev = d_curr

# #     # Blocked by steep cliff or low cave ceiling: stay at current elevation
# #     return current_y





# # def is_capsule_clear(seed: int, x: float, foot_y: float, z: float) -> bool:
# #     """Checks knees (+0.55m), chest (+1.1m), and head (+1.6m) are in open air."""
# #     return (
# #         get_mesh_density(seed, x, foot_y + 0.55, z) >= 0.0
# #         and get_mesh_density(seed, x, foot_y + 1.10, z) >= 0.0
# #         and get_mesh_density(seed, x, foot_y + 1.60, z) >= 0.0
# #     )

# # def is_capsule_clear(seed: int, x: float, foot_y: float, z: float, radius: float = 0.35) -> bool:
# #     """Checks 0.35m body cylinder (center + 4 cardinal edges) at knees, chest, and head."""
# #     offsets = ((0.0, 0.0), (radius, 0.0), (-radius, 0.0), (0.0, radius), (0.0, -radius))
# #     for ox, oz in offsets:
# #         px, pz = x + ox, z + oz
# #         if (
# #             get_mesh_density(seed, px, foot_y + 0.55, pz) < 0.05
# #             or get_mesh_density(seed, px, foot_y + 1.10, pz) < 0.05
# #             or get_mesh_density(seed, px, foot_y + 1.60, pz) < 0.05
# #         ):
# #             return False
# #     return True

# def is_capsule_clear(seed: int, x: float, foot_y: float, z: float, radius: float = 0.28) -> bool:
#     """Sleek 0.28m body cylinder: glides freely through tunnels without snagging on terrain bumps."""
#     offsets = ((0.0, 0.0), (radius, 0.0), (-radius, 0.0), (0.0, radius), (0.0, -radius))
#     for ox, oz in offsets:
#         px, pz = x + ox, z + oz
#         if (
#             get_mesh_density(seed, px, foot_y + 0.55, pz) < 0.0
#             or get_mesh_density(seed, px, foot_y + 1.10, pz) < 0.0
#             or get_mesh_density(seed, px, foot_y + 1.55, pz) < 0.0
#         ):
#             return False
#     return True

# def find_floor_below(seed: int, x: float, start_y: float, z: float, max_scan: float = 2.5) -> float | None:
#     """Scans downward from start_y up to max_scan meters for exact density=0 floor."""
#     step = 0.2
#     d_prev = get_mesh_density(seed, x, start_y, z)
#     if d_prev < 0.0:
#         return None
#     steps = int(max_scan / step) + 1
#     for i in range(1, steps + 1):
#         ty = start_y - i * step
#         d_curr = get_mesh_density(seed, x, ty, z)
#         if d_curr < 0.0:
#             y_air = ty + step
#             t = d_prev / (d_prev - d_curr)
#             return round(y_air - t * step, 4)
#         d_prev = d_curr
#     return None

# # def try_step_horizontal(seed: int, x: float, y: float, z: float, vx: float, vz: float, dt: float) -> tuple[float, float, float, bool]:
# #     """Attempts to move horizontally by (vx*dt, vz*dt), stepping up walkable slopes up to 0.55m."""
# #     nx = x + vx * dt
# #     nz = z + vz * dt
# #     # Probe from max walkable step height (+0.55m) down to -0.65m drop
# #     floor_y = find_floor_below(seed, nx, y + 0.55, nz, max_scan=1.2)
# #     if floor_y is not None and is_capsule_clear(seed, nx, floor_y, nz):
# #         return nx, floor_y, nz, True
# #     # Also allow stepping off a cliff into open air if capsule at current height is clear
# #     if floor_y is None and is_capsule_clear(seed, nx, y, nz):
# #         return nx, y, nz, True
# #     return x, y, z, False

# # def solve_character_move(seed: int, x: float, y: float, z: float, vx: float, vy: float, vz: float, dt: float) -> tuple[float, float, float, float, float, float]:
# #     """
# #     Morrowind-style 3D movement:
# #     - Walkable slopes step smoothly; steep cliffs block & slide along wall normal; ledges fall under gravity.
# #     """
# #     # 1. Horizontal movement with wall sliding
# #     if abs(vx) > 0.001 or abs(vz) > 0.001:
# #         nx, ny, nz, ok = try_step_horizontal(seed, x, y, z, vx, vz, dt)
# #         if not ok:
# #             # Compute horizontal outward wall normal from density gradient at chest height
# #             eps = 0.35
# #             cy = y + 0.85
# #             gx = get_mesh_density(seed, x + eps, cy, z) - get_mesh_density(seed, x - eps, cy, z)
# #             gz = get_mesh_density(seed, x, cy, z + eps) - get_mesh_density(seed, x, cy, z - eps)
# #             glen = math.hypot(gx, gz)
# #             if glen > 1e-4:
# #                 nx_dir, nz_dir = gx / glen, gz / glen
# #                 dot = vx * nx_dir + vz * nz_dir
# #                 if dot < 0.0:
# #                     vx -= dot * nx_dir
# #                     vz -= dot * nz_dir
# #             nx, ny, nz, ok = try_step_horizontal(seed, x, y, z, vx, vz, dt)
# #             if not ok:
# #                 vx, vz = 0.0, 0.0
# #                 nx, ny, nz = x, y, z
# #         x, y, z = nx, ny, nz

# #     # 2. Vertical grounding & gravity fall
# #     floor_y = find_floor_below(seed, x, y + 0.35, z, max_scan=max(0.6, abs(vy * dt) + 0.5))
# #     if floor_y is not None and y + vy * dt <= floor_y + 0.05:
# #         y = floor_y
# #         vy = 0.0
# #     else:
# #         vy = max(-28.0, vy - 18.0 * dt)
# #         y = round(y + vy * dt, 4)

# #     return round(x, 4), round(y, 4), round(z, 4), round(vx, 3), round(vy, 3), round(vz, 3)



# MAX_WALK_SLOPE_DEG = 35.0       # Hard cliff cutoff in degrees (steeper = cliff / future Climbing)
# SLOPE_FEATHER_START_DEG = 18.0  # Uphill slowdown begins at this angle
# SLOPE_MIN_SPEED_MULT = 0.55     # Minimum speed multiplier right before cliff cutoff (0.55 = 55% speed)

# MAX_SLOPE_RATIO = math.tan(math.radians(MAX_WALK_SLOPE_DEG))
# FEATHER_START_RATIO = math.tan(math.radians(SLOPE_FEATHER_START_DEG))

# def try_step_horizontal(seed: int, x: float, y: float, z: float, vx: float, vz: float, dt: float) -> tuple[float, float, float, bool]:
#     nx = x + vx * dt
#     nz = z + vz * dt
#     horiz_dist = math.hypot(nx - x, nz - z)
#     if horiz_dist < 1e-5:
#         return x, y, z, True

#     # Small 0.03m tolerance so true slope angle controls cutoff accurately
#     max_rise = horiz_dist * MAX_SLOPE_RATIO + 0.03
#     probe_top = y + max_rise

#     if get_mesh_density(seed, nx, probe_top, nz) < 0.0:
#         return x, y, z, False

#     floor_y = find_floor_below(seed, nx, probe_top, nz, max_scan=max_rise + 0.65)
#     if floor_y is not None:
#         rise = floor_y - y
#         if rise <= max_rise and is_capsule_clear(seed, nx, floor_y, nz):
#             slope_ratio = rise / horiz_dist
#             if slope_ratio > FEATHER_START_RATIO and MAX_SLOPE_RATIO > FEATHER_START_RATIO:
#                 t = min(1.0, (slope_ratio - FEATHER_START_RATIO) / (MAX_SLOPE_RATIO - FEATHER_START_RATIO))
#                 speed_mult = 1.0 - (1.0 - SLOPE_MIN_SPEED_MULT) * t
#                 nx = x + (nx - x) * speed_mult
#                 nz = z + (nz - z) * speed_mult
#                 feathered_floor = find_floor_below(seed, nx, y + max_rise, nz, max_scan=max_rise + 0.65)
#                 if feathered_floor is not None:
#                     floor_y = feathered_floor
#             return nx, floor_y, nz, True
#         return x, y, z, False

#     if is_capsule_clear(seed, nx, y, nz):
#         return nx, y, nz, True
#     return x, y, z, False

# def solve_character_move(
#     seed: int, x: float, y: float, z: float,
#     vx: float, vy: float, vz: float,
#     wish_vx: float, wish_vz: float,
#     air_control: float, dt: float
# ) -> tuple[float, float, float, float, float, float, bool]:
#     floor_here = find_floor_below(seed, x, y + 0.35, z, max_scan=0.55)
#     grounded_now = (floor_here is not None) or (get_mesh_density(seed, x, y - 0.05, z) < 0.0)

#     if grounded_now:
#         vx, vz = wish_vx, wish_vz
#     else:
#         steer = min(1.0, air_control * 8.0 * dt)
#         vx += (wish_vx - vx) * steer
#         vz += (wish_vz - vz) * steer

#     # 1. Horizontal movement with wall sliding
#     if abs(vx) > 0.001 or abs(vz) > 0.001:
#         nx, ny, nz, ok = try_step_horizontal(seed, x, y, z, vx, vz, dt)
#         if not ok:
#             eps = 0.35
#             cy = y + 0.85
#             gx = get_mesh_density(seed, x + eps, cy, z) - get_mesh_density(seed, x - eps, cy, z)
#             gz = get_mesh_density(seed, x, cy, z + eps) - get_mesh_density(seed, x, cy, z - eps)
#             glen = math.hypot(gx, gz)
#             if glen > 1e-4:
#                 nx_dir, nz_dir = gx / glen, gz / glen
#                 dot = vx * nx_dir + vz * nz_dir
#                 if dot < 0.0:
#                     vx -= dot * nx_dir
#                     vz -= dot * nz_dir
#             nx, ny, nz, ok = try_step_horizontal(seed, x, y, z, vx, vz, dt)
#             if not ok:
#                 vx, vz = 0.0, 0.0
#                 nx, ny, nz = x, y, z
#         x, y, z = nx, ny, nz

#     # 2. Vertical grounding & gravity fall (never fall through solid rock)
#     floor_y = find_floor_below(seed, x, y + 0.45, z, max_scan=max(0.7, abs(vy * dt) + 0.6))
#     if floor_y is not None and y + vy * dt <= floor_y + 0.05:
#         y = floor_y
#         vy = 0.0
#         grounded = True
#     elif get_mesh_density(seed, x, y - 0.05, z) < 0.0:
#         # Local step-up inside current tunnel/slope (never teleport to overworld surface)
#         for i in range(1, 7):
#             test_y = y + i * 0.2
#             if get_mesh_density(seed, x, test_y, z) >= 0.0:
#                 y = round(test_y, 4)
#                 break
#         vy = 0.0
#         grounded = True
#     else:
#         vy = max(-28.0, vy - 18.0 * dt)
#         y = round(y + vy * dt, 4)
#         grounded = False

#     return round(x, 4), round(y, 4), round(z, 4), round(vx, 3), round(vy, 3), round(vz, 3), grounded




# def raycast_terrain_hit(seed: int, origin: list[float], direction: list[float], max_reach: float = 4.5) -> tuple[float, float, float] | None:
#     ox, oy, oz = origin
#     dx, dy, dz = direction
#     dlen = math.hypot(dx, dy, dz) or 1.0
#     dx, dy, dz = dx / dlen, dy / dlen, dz / dlen

#     step = 0.25
#     steps = int(max_reach / step) + 1
#     for i in range(1, steps + 1):
#         t = i * step
#         px, py, pz = ox + dx * t, oy + dy * t, oz + dz * t
#         if get_mesh_density(seed, px, py, pz) < 0.0:
#             return (round(px, 2), round(py, 2), round(pz, 2))
#     return None


# _next_edit_id = 1
# def add_terrain_edit(x: float, y: float, z: float, radius: float = 2.4, strength: float = 3.6) -> dict:
#     global _next_edit_id
#     cx, cy, cz = get_chunk_coords_3d(x, y, z)
#     key = f"{cx}:{cy}:{cz}"
#     edit = {
#         "id": _next_edit_id,
#         "x": round(x, 2),
#         "y": round(y, 2),
#         "z": round(z, 2),
#         "r": radius,
#         "strength": strength,
#     }
#     _next_edit_id += 1
#     terrain_edits.setdefault(key, []).append(edit)
#     return edit