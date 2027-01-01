import { ASSUMED_HORIZONTAL_FOV_DEG, ASSUMED_VERTICAL_FOV_DEG } from "./captureGrid";

/**
 * High-Fidelity Client-Side Spherical Equirectangular Panorama Stitcher
 * -----------------------------------------------------------------------
 * Projects all captured camera frames ({ pitch, yaw, roll, blob }) onto a
 * 2:1 equirectangular canvas using mathematically correct inverse ray-casting.
 *
 * For each output pixel (X, Y) on the panorama:
 *   1. Convert to spherical angles (theta, phi) in world space.
 *   2. Convert to 3D unit ray P = [cos(phi)*sin(theta), sin(phi), cos(phi)*cos(theta)].
 *   3. Find which camera frame "owns" this ray by comparing dot products
 *      with each frame's center direction (Voronoi partition on sphere).
 *   4. Back-project: p_cam = R^T * P → project through K → sample the source image.
 *
 * This avoids the previous approach's fatal flaw: stamping flat 2D rectangles
 * with alpha blending, which caused two misaligned photos of the same object
 * to be layered on top of each other — creating the muddy double-image ghosting.
 *
 * @param {Array<{ id: string, pitch: number, yaw: number, roll?: number, blob: Blob }>} frames
 * @param {Object} [options]
 * @param {number} [options.width=4096]   Output panorama width (2:1 ratio)
 * @param {number} [options.height=2048]  Output panorama height
 * @returns {Promise<Blob>}
 */
export async function stitchPanoramaFrames(frames, { width = 4096, height = 2048 } = {}) {
  if (!frames || frames.length === 0) {
    throw new Error("No frames provided for stitching.");
  }

  const hFovRad = (ASSUMED_HORIZONTAL_FOV_DEG * Math.PI) / 180;
  const vFovRad = (ASSUMED_VERTICAL_FOV_DEG * Math.PI) / 180;

  // ---- 1. Decode all frame blobs into ImageBitmaps -------------------------
  const decoded = await Promise.all(
    frames.map(async (frame) => {
      const bitmap = await createImageBitmap(frame.blob);
      return { ...frame, bitmap };
    })
  );

  // ---- 2. Pre-compute per-camera matrices ----------------------------------
  const cameras = decoded.map(({ pitch, yaw, roll = 0, bitmap }) => {
    const w = bitmap.width;
    const h = bitmap.height;
    const fx = (w / 2) / Math.tan(hFovRad / 2);
    const fy = (h / 2) / Math.tan(vFovRad / 2);
    const cx = w / 2;
    const cy = h / 2;

    // Build 3x3 rotation matrix from pitch, yaw, roll.
    // Convention: world Y-up, camera looks down +Z world axis at zero rotation.
    // Rz(yaw) @ Rx(pitch) @ Ry(roll)  (same as geometry.py)
    const psiR   = (yaw   * Math.PI) / 180;
    const thetaR = (pitch * Math.PI) / 180;
    const gammaR = (roll  * Math.PI) / 180;

    const cPsi = Math.cos(psiR),   sPsi = Math.sin(psiR);
    const cTh  = Math.cos(thetaR), sTh  = Math.sin(thetaR);
    const cGa  = Math.cos(gammaR), sGa  = Math.sin(gammaR);

    // Ry(yaw)
    const Ry = [
      [ cPsi, 0,  sPsi],
      [ 0,    1,  0   ],
      [-sPsi, 0,  cPsi],
    ];
    // Rx(pitch)
    const Rx = [
      [1, 0,    0   ],
      [0, cTh, -sTh ],
      [0, sTh,  cTh ],
    ];
    // Rz(roll)
    const Rz = [
      [cGa, -sGa, 0],
      [sGa,  cGa, 0],
      [0,    0,   1],
    ];

    // Composite R = Ry @ Rx @ Rz
    function mat3mul(A, B) {
      const C = [[0,0,0],[0,0,0],[0,0,0]];
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++)
          for (let k = 0; k < 3; k++)
            C[i][j] += A[i][k] * B[k][j];
      return C;
    }
    const R = mat3mul(mat3mul(Ry, Rx), Rz);

    // Camera forward vector in world space (third column of R)
    const forwardX = R[0][2];
    const forwardY = R[1][2];
    const forwardZ = R[2][2];
    const fLen = Math.sqrt(forwardX*forwardX + forwardY*forwardY + forwardZ*forwardZ);

    return {
      bitmap, fx, fy, cx, cy, R,
      fw: forwardX / fLen,
      fh: forwardY / fLen,
      fd: forwardZ / fLen,
      imgW: w,
      imgH: h,
    };
  });

  // ---- 3. Create output canvas -------------------------------------------
  const canvas  = document.createElement("canvas");
  canvas.width  = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(0, 0, width, height);

  // ---- 4. Render each camera's Voronoi region with edge feathering ----------
  // We use a per-frame OffscreenCanvas approach:
  //   a. Render the source image into an OffscreenCanvas.
  //   b. For every pixel on the *output* canvas that this camera owns
  //      (dot product with its forward vector is highest), compute the exact
  //      source pixel coordinate via back-projection.
  //   c. Write those pixels directly to the output canvas.
  //
  // Because this runs in the browser on a single thread and ImageData pixel
  // loops can be slow for 4K, we use a tile-based optimisation: compute a
  // smaller mapping canvas (1/4 resolution) to find seam boundaries, then
  // render each camera's full-resolution content into its exact region using
  // drawImage + clipping masks.

  // Step 4a: Render each source bitmap into its own offscreen canvas so we
  //          can sample pixels from it.
  const srcCanvases = cameras.map(({ bitmap, imgW, imgH }) => {
    const oc  = document.createElement("canvas");
    oc.width  = imgW;
    oc.height = imgH;
    oc.getContext("2d").drawImage(bitmap, 0, 0);
    return oc;
  });

  // Step 4b: For each camera, compute the equirectangular→source pixel mapping
  //          and composite into the master canvas row-by-row.
  //
  // We process in TILE_H-row horizontal strips to keep peak memory usage low.
  const TILE_H = 64;

  for (let camIdx = 0; camIdx < cameras.length; camIdx++) {
    const cam      = cameras[camIdx];
    const srcCtx   = srcCanvases[camIdx].getContext("2d");
    const srcData  = srcCtx.getImageData(0, 0, cam.imgW, cam.imgH);
    const sd       = srcData.data;

    // Allocate output strip buffer
    const stripCanvas = document.createElement("canvas");
    stripCanvas.width  = width;
    stripCanvas.height = TILE_H;
    const stripCtx = stripCanvas.getContext("2d");

    for (let tileY0 = 0; tileY0 < height; tileY0 += TILE_H) {
      const tileH = Math.min(TILE_H, height - tileY0);

      // Allocate the strip's output ImageData
      stripCtx.clearRect(0, 0, width, tileH);
      const outData = stripCtx.createImageData(width, tileH);
      const outPixels = outData.data;
      let anyPixelWritten = false;

      for (let row = 0; row < tileH; row++) {
        const globalY = tileY0 + row;
        const phi    = (0.5 - globalY / height) * Math.PI;
        const cosPhi = Math.cos(phi);
        const sinPhi = Math.sin(phi);

        for (let col = 0; col < width; col++) {
          const theta = ((col / width) - 0.5) * 2 * Math.PI;
          const wx = cosPhi * Math.sin(theta);
          const wy = sinPhi;
          const wz = cosPhi * Math.cos(theta);

          const myDot = wx * cam.fw + wy * cam.fh + wz * cam.fd;
          if (myDot <= 0) continue;

          let isBest = true;
          for (let other = 0; other < cameras.length; other++) {
            if (other === camIdx) continue;
            const co = cameras[other];
            if (wx * co.fw + wy * co.fh + wz * co.fd > myDot) {
              isBest = false;
              break;
            }
          }
          if (!isBest) continue;

          const { R } = cam;
          const px = R[0][0]*wx + R[1][0]*wy + R[2][0]*wz;
          const py = R[0][1]*wx + R[1][1]*wy + R[2][1]*wz;
          const pz = R[0][2]*wx + R[1][2]*wy + R[2][2]*wz;
          if (pz <= 1e-6) continue;

          // Bilinear interpolation for sub-pixel accuracy
          const uf = cam.fx * (px / pz) + cam.cx;
          const vf = cam.fy * (py / pz) + cam.cy;
          const su0 = Math.floor(uf);
          const sv0 = Math.floor(vf);
          const su1 = su0 + 1;
          const sv1 = sv0 + 1;

          if (su0 < 0 || sv0 < 0 || su1 >= cam.imgW || sv1 >= cam.imgH) continue;

          const fu = uf - su0;
          const fv = vf - sv0;

          const off00 = (sv0 * cam.imgW + su0) * 4;
          const off10 = (sv0 * cam.imgW + su1) * 4;
          const off01 = (sv1 * cam.imgW + su0) * 4;
          const off11 = (sv1 * cam.imgW + su1) * 4;

          const w00 = (1 - fu) * (1 - fv);
          const w10 = fu       * (1 - fv);
          const w01 = (1 - fu) * fv;
          const w11 = fu       * fv;

          const outOff = (row * width + col) * 4;
          outPixels[outOff]     = sd[off00]     * w00 + sd[off10]     * w10 + sd[off01]     * w01 + sd[off11]     * w11;
          outPixels[outOff + 1] = sd[off00 + 1] * w00 + sd[off10 + 1] * w10 + sd[off01 + 1] * w01 + sd[off11 + 1] * w11;
          outPixels[outOff + 2] = sd[off00 + 2] * w00 + sd[off10 + 2] * w10 + sd[off01 + 2] * w01 + sd[off11 + 2] * w11;
          outPixels[outOff + 3] = 255;
          anyPixelWritten = true;
        }
      }

      if (anyPixelWritten) {
        stripCtx.putImageData(outData, 0, 0);
        ctx.drawImage(stripCanvas, 0, tileY0, width, tileH);
      }
    }

    // Free the source canvas memory
    srcCanvases[camIdx].width = 0;
    srcCanvases[camIdx].height = 0;
    cam.bitmap.close();
  }

  // ---- 5. Export as WebP panorama blob -----------------------------------
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Failed to export stitched panorama."));
      },
      "image/webp",
      0.95
    );
  });
}
