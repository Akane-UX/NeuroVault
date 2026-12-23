interface LayoutWasmExports {
  memory: WebAssembly.Memory;
  alloc_f32: (len: number) => number;
  free_f32: (ptr: number, len: number) => void;
  alloc_u32: (len: number) => number;
  free_u32: (ptr: number, len: number) => void;
  solve_force_3d: (
    posPtr: number,
    degPtr: number,
    nodeCount: number,
    edgesPtr: number,
    edgeCount: number,
    iterations: number
  ) => void;
}

let wasmExports: LayoutWasmExports | null = null;
let wasmInitStarted = false;

export function initLayoutWasm(): void {
  if (wasmInitStarted) return;
  wasmInitStarted = true;

  fetch('/layout_engine.wasm')
    .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error('WASM fetch failed'))))
    .then((bytes) => WebAssembly.instantiate(bytes, {}))
    .then((result) => {
      wasmExports = result.instance.exports as unknown as LayoutWasmExports;
    })
    .catch(() => {
      // Automatic fallback to TypeScript solver if WASM is unavailable
      wasmExports = null;
    });
}

export function isLayoutWasmReady(): boolean {
  return wasmExports !== null;
}

/**
 * Runs the Rust WASM 3D Force-Directed solver in-place on `positions` ([x0,y0,z0,...]).
 * Returns true if executed by Rust WASM, false if caller should fall back to TS.
 */
export function solveForce3DWasm(
  positions: Float32Array,
  degrees: Float32Array,
  edges: Uint32Array,
  iterations: number
): boolean {
  if (!wasmExports) return false;
  const n = degrees.length;
  const edgeCount = Math.floor(edges.length / 2);
  if (n === 0) return true;

  const { memory, alloc_f32, free_f32, alloc_u32, free_u32, solve_force_3d } = wasmExports;

  const posPtr = alloc_f32(n * 3);
  const degPtr = alloc_f32(n);
  const edgesPtr = edgeCount > 0 ? alloc_u32(edgeCount * 2) : 0;

  try {
    // Re-read memory.buffer after allocations in case WASM memory grew
    new Float32Array(memory.buffer, posPtr, n * 3).set(positions);
    new Float32Array(memory.buffer, degPtr, n).set(degrees);
    if (edgeCount > 0 && edgesPtr !== 0) {
      new Uint32Array(memory.buffer, edgesPtr, edgeCount * 2).set(edges);
    }

    solve_force_3d(posPtr, degPtr, n, edgesPtr, edgeCount, iterations);

    const out = new Float32Array(memory.buffer, posPtr, n * 3);
    positions.set(out);
    return true;
  } finally {
    free_f32(posPtr, n * 3);
    free_f32(degPtr, n);
    if (edgeCount > 0 && edgesPtr !== 0) {
      free_u32(edgesPtr, edgeCount * 2);
    }
  }
}
