import math

WORLD_SEED = 1337
CHUNK_SIZE = 32.0  # 32m x 32m metric chunks

def get_terrain_height(seed: int, x: float, z: float, layer: int = 0) -> float:
    """Deterministic low-poly mountain & rolling hill heightfield (1 unit = 1 meter)."""
    if layer != 0:
        return 0.0  # Flat floor baseline for underground cave/interior layers

    s = seed * 0.013
    # Broad Daggerfall-style mountain ridges + local rolling hills
    ridge = math.sin(x * 0.025 + s) * math.cos(z * 0.025 - s) * 14.0
    hills = math.sin(x * 0.09 - s * 2.0) * 2.2 + math.cos(z * 0.08 + s) * 2.2
    detail = math.sin((x + z) * 0.22) * 0.45
    return round(ridge + hills + detail, 3)

def get_chunk_coords(x: float, z: float) -> tuple[int, int]:
    return math.floor(x / CHUNK_SIZE), math.floor(z / CHUNK_SIZE)
