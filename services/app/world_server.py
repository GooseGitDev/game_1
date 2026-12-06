import math

WORLD_SEED = 1337
CHUNK_SIZE = 24.0
VOXEL_SIZE = 1.5   # Must match client VOXEL_SIZE = 1.5

# Map of "cx:cy:cz" -> list of {"x": float, "y": float, "z": float, "r": float, "strength": float}
terrain_edits: dict[str, list[dict]] = {}

def get_base_surface_y(seed: int, x: float, z: float) -> float:
    s = seed * 0.013
    ridge = math.sin(x * 0.025 + s) * math.cos(z * 0.025 - s) * 12.0
    hills = math.sin(x * 0.09 - s * 2.0) * 2.2 + math.cos(z * 0.08 + s) * 2.2
    return ridge + hills

def get_density(seed: int, x: float, y: float, z: float) -> float:
    """
    3D Scalar Density Field (1 unit = 1 meter):
      density < 0.0 -> Solid earth/rock
      density >= 0.0 -> Open air / cavern space
    """
    surf_y = get_base_surface_y(seed, x, z)
    d = y - surf_y

    # 3D overhang & ridge folding
    s = seed * 0.017
    d += math.sin(x * 0.14 + y * 0.18 + s) * math.cos(z * 0.14 - s) * 1.6

    # Cave pockets can breach up to +1.5m above base surface to carve open cave mouths
    if y < surf_y + 1.5:
        cave_wave = (
            math.sin(x * 0.11 + s) * math.cos(y * 0.15)
            + math.sin(y * 0.13 - s) * math.cos(z * 0.11 + s)
            + math.sin(z * 0.12 + x * 0.09)
        )
        if cave_wave > 1.35:
            d += (cave_wave - 1.35) * 8.0

    # Apply any sculpted terrain edits (digging/molding) in nearby chunks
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
    """Trilinearly interpolates the 1.5m voxel grid corners so server feet match the visual mesh 1:1."""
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

def find_spawn_y(seed: int, x: float, z: float) -> float:
    """Finds top solid surface Y at (x, z) for initial spawning."""
    y = get_base_surface_y(seed, x, z) + 6.0
    for _ in range(80):
        if get_mesh_density(seed, x, y, z) < 0.0:
            return round(y + 0.15, 2)
        y -= 0.25
    return round(get_base_surface_y(seed, x, z), 2)

def resolve_ground_y(seed: int, x: float, current_y: float, z: float, dt: float) -> float:
    """
    Cave-aware 3D foot solver matching the 1.5m trilinear voxel mesh:
    - Probes from waist height (+0.75m) so walking under cave roofs never snaps onto the ceiling.
    - Checks head clearance (+1.2m) before stepping up slopes so low cave lips act as solid walls.
    """
    step = 0.25
    waist_y = current_y + 0.75
    d_prev = get_mesh_density(seed, x, waist_y, z)

    # 1. Waist is in open air: scan downward for floor or fall smoothly into cavern
    if d_prev >= 0.0:
        max_drop = max(2.0, 18.0 * dt)
        steps = int(max_drop / step) + 1
        for i in range(1, steps + 1):
            test_y = waist_y - i * step
            d_curr = get_mesh_density(seed, x, test_y, z)
            if d_curr < 0.0:
                y_air = test_y + step
                t = d_prev / (d_prev - d_curr)
                return round(y_air - t * step, 4)
            d_prev = d_curr
        return round(current_y - max_drop, 4)

    # 2. Waist hit solid ground (walking uphill): step up only if head space above is clear
    for i in range(1, 5):  # Up to +1.0m slope step
        test_y = waist_y + i * step
        d_curr = get_mesh_density(seed, x, test_y, z)
        if d_curr >= 0.0:
            if get_mesh_density(seed, x, test_y + 1.2, z) >= 0.0:
                y_solid = test_y - step
                t = d_prev / (d_prev - d_curr)
                return round(y_solid + t * step, 4)
            break
        d_prev = d_curr

    # Blocked by steep cliff or low cave ceiling: stay at current elevation
    return current_y
