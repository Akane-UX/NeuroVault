use std::slice;

/// Allocate a zeroed f32 buffer in WASM linear memory for JS interop.
#[no_mangle]
pub extern "C" fn alloc_f32(len: usize) -> *mut f32 {
    let mut v = vec![0.0f32; len];
    let ptr = v.as_mut_ptr();
    std::mem::forget(v);
    ptr
}

/// Free a previously allocated f32 buffer.
#[no_mangle]
pub extern "C" fn free_f32(ptr: *mut f32, len: usize) {
    if !ptr.is_null() && len > 0 {
        unsafe {
            drop(Vec::from_raw_parts(ptr, len, len));
        }
    }
}

/// Allocate a zeroed u32 buffer in WASM linear memory for JS interop.
#[no_mangle]
pub extern "C" fn alloc_u32(len: usize) -> *mut u32 {
    let mut v = vec![0u32; len];
    let ptr = v.as_mut_ptr();
    std::mem::forget(v);
    ptr
}

/// Free a previously allocated u32 buffer.
#[no_mangle]
pub extern "C" fn free_u32(ptr: *mut u32, len: usize) {
    if !ptr.is_null() && len > 0 {
        unsafe {
            drop(Vec::from_raw_parts(ptr, len, len));
        }
    }
}

/// Clamped, NaN-proof 3D Force-Directed Physics Solver in Rust.
/// - `pos_ptr`: `[x0, y0, z0, x1, y1, z1, ...]` initial seeded positions, updated in-place.
/// - `deg_ptr`: per-node degree (`>= 1.0`) for super-hub spring normalization.
/// - `edges_ptr`: flat pairs `[src0, dst0, src1, dst1, ...]`.
#[no_mangle]
pub extern "C" fn solve_force_3d(
    pos_ptr: *mut f32,
    deg_ptr: *const f32,
    node_count: usize,
    edges_ptr: *const u32,
    edge_count: usize,
    iterations: u32,
) {
    if pos_ptr.is_null() || deg_ptr.is_null() || node_count == 0 {
        return;
    }
    let pos = unsafe { slice::from_raw_parts_mut(pos_ptr, node_count * 3) };
    let deg = unsafe { slice::from_raw_parts(deg_ptr, node_count) };
    let edges = if edges_ptr.is_null() || edge_count == 0 {
        &[]
    } else {
        unsafe { slice::from_raw_parts(edges_ptr, edge_count * 2) }
    };

    solve_force_3d_slice(pos, deg, edges, iterations);
}

pub fn solve_force_3d_slice(pos: &mut [f32], deg: &[f32], edges: &[u32], iterations: u32) {
    let n = deg.len();
    if n == 0 || pos.len() < n * 3 {
        return;
    }

    let mut inv_sqrt_deg = vec![1.0f32; n];
    for i in 0..n {
        let d = if deg[i].is_finite() && deg[i] > 1.0 { deg[i] } else { 1.0 };
        inv_sqrt_deg[i] = 1.0 / d.sqrt();
    }

    let mut fx = vec![0.0f32; n];
    let mut fy = vec![0.0f32; n];
    let mut fz = vec![0.0f32; n];

    let iters = iterations.max(1);
    let repulsion = 140.0f32;
    let spring_len = 16.0f32;
    let spring_k = 0.018f32;
    let step: usize = if n > 800 { 2 } else { 1 };
    let rep_scaled = repulsion * (step as f32);

    for iter in 0..iters {
        fx.fill(0.0);
        fy.fill(0.0);
        fz.fill(0.0);

        let temp = 4.2 * (1.0 - (iter as f32) / (iters as f32)) + 0.35;

        // Pairwise repulsion (tight f32 inner loop, auto-vectorizable)
        for i in 0..n {
            let ix = pos[i * 3];
            let iy = pos[i * 3 + 1];
            let iz = pos[i * 3 + 2];
            let mut fxi = fx[i];
            let mut fyi = fy[i];
            let mut fzi = fz[i];

            let mut j = i + 1;
            while j < n {
                let dx = ix - pos[j * 3];
                let dy = iy - pos[j * 3 + 1];
                let dz = iz - pos[j * 3 + 2];
                let dist_sq = dx * dx + dy * dy + dz * dz + 4.0;
                if dist_sq < 5500.0 {
                    let inv_d = 1.0 / dist_sq.sqrt();
                    let f = (rep_scaled / dist_sq).min(8.0) * inv_d;
                    let ux = dx * f;
                    let uy = dy * f;
                    let uz = dz * f;
                    fxi += ux;
                    fyi += uy;
                    fzi += uz;
                    fx[j] -= ux;
                    fy[j] -= uy;
                    fz[j] -= uz;
                }
                j += step;
            }
            fx[i] = fxi;
            fy[i] = fyi;
            fz[i] = fzi;
        }

        // Degree-normalized spring attraction
        for pair in edges.chunks_exact(2) {
            let a = pair[0] as usize;
            let b = pair[1] as usize;
            if a >= n || b >= n || a == b {
                continue;
            }
            let dx = pos[b * 3] - pos[a * 3];
            let dy = pos[b * 3 + 1] - pos[a * 3 + 1];
            let dz = pos[b * 3 + 2] - pos[a * 3 + 2];
            let d = (dx * dx + dy * dy + dz * dz).sqrt() + 0.01;
            let pull = ((d - spring_len) * spring_k).clamp(-4.0, 4.0) / d;
            let ux = dx * pull;
            let uy = dy * pull;
            let uz = dz * pull;
            let wa = inv_sqrt_deg[a];
            let wb = inv_sqrt_deg[b];
            fx[a] += ux * wa;
            fy[a] += uy * wa;
            fz[a] += uz * wa;
            fx[b] -= ux * wb;
            fy[b] -= uy * wb;
            fz[b] -= uz * wb;
        }

        // Center gravity + simulated annealing step clamp + hard coordinate bounds
        for i in 0..n {
            let mut gx = fx[i] - pos[i * 3] * 0.012;
            let mut gy = fy[i] - pos[i * 3 + 1] * 0.012;
            let mut gz = fz[i] - pos[i * 3 + 2] * 0.012;

            if !gx.is_finite() { gx = 0.0; }
            if !gy.is_finite() { gy = 0.0; }
            if !gz.is_finite() { gz = 0.0; }

            let mag = (gx * gx + gy * gy + gz * gz).sqrt();
            if mag > 0.0001 {
                let scale = mag.min(temp) / mag;
                pos[i * 3] = (pos[i * 3] + gx * scale).clamp(-160.0, 160.0);
                pos[i * 3 + 1] = (pos[i * 3 + 1] + gy * scale).clamp(-160.0, 160.0);
                pos[i * 3 + 2] = (pos[i * 3 + 2] + gz * scale).clamp(-160.0, 160.0);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_superhub_stays_finite_and_bounded() {
        let n = 450;
        let mut pos = vec![0.0f32; n * 3];
        let mut deg = vec![1.0f32; n];
        let mut edges = Vec::with_capacity(n * 2);

        // Node 0 is a super-hub connected to all other 449 nodes (like 00_Memory_Index)
        deg[0] = (n - 1) as f32;
        for i in 0..n {
            let a = (i as f32) * 2.39996;
            pos[i * 3] = a.cos() * 35.0;
            pos[i * 3 + 1] = ((i % 20) as f32 - 10.0) * 3.0;
            pos[i * 3 + 2] = a.sin() * 35.0;
            if i > 0 {
                edges.push(0);
                edges.push(i as u32);
            }
        }

        solve_force_3d_slice(&mut pos, &deg, &edges, 75);

        for v in &pos {
            assert!(v.is_finite(), "coordinate became non-finite: {}", v);
            assert!(v.abs() <= 160.0, "coordinate out of bounds: {}", v);
        }
    }
}
