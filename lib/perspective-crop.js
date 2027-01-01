/**
 * perspective-crop.js
 * -------------------
 * Gnomonic projection utilities for extracting perspective-corrected
 * 2D crops from equirectangular panoramas. Per Section 5.8 of master_prompt_v1.md
 */

import sharp from "sharp";

/**
 * Convert degrees to radians
 */
function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

/**
 * Convert radians to degrees
 */
function radToDeg(rad) {
  return (rad * 180) / Math.PI;
}

/**
 * Convert spherical coordinates (yaw, pitch) to Cartesian unit vector
 */
function sphericalToCartesian(yaw, pitch) {
  const theta = degToRad(yaw); // Azimuth angle
  const phi = degToRad(90 - pitch); // Polar angle from zenith

  return {
    x: Math.sin(phi) * Math.cos(theta),
    y: Math.cos(phi),
    z: Math.sin(phi) * Math.sin(theta),
  };
}

/**
 * Project a 3D point onto a 2D plane using gnomonic projection
 * @param {Object} point - 3D point {x, y, z}
 * @param {Object} center - Center direction {x, y, z}
 * @returns {Object|null} - 2D point {u, v} or null if behind the plane
 */
function gnomonicProject(point, center) {
  // Dot product determines if point is in front of the tangent plane
  const dot = point.x * center.x + point.y * center.y + point.z * center.z;

  if (dot <= 0) {
    return null; // Point is behind the projection plane
  }

  // Gnomonic projection formula
  const scale = 1 / dot;
  return {
    u: (point.x - center.x * dot) * scale,
    v: (point.y - center.y * dot) * scale,
  };
}

/**
 * Generate a meshgrid of pixel coordinates for the output image
 * @param {number} width - Output width
 * @param {number} height - Output height
 * @param {number} fov - Field of view in degrees
 * @returns {Array<Array<{u: number, v: number}>>} - 2D array of UV coordinates
 */
function generateUVMap(width, height, fov) {
  const uvMap = [];
  const fovRad = degToRad(fov);
  const halfWidth = width / 2;
  const halfHeight = height / 2;

  // Calculate the focal length from FOV
  // f = (width / 2) / tan(fov / 2)
  const focalLength = (width / 2) / Math.tan(fovRad / 2);

  for (let j = 0; j < height; j++) {
    const row = [];
    for (let i = 0; i < width; i++) {
      // Convert pixel coordinates to normalized device coordinates
      const u = (i - halfWidth) / focalLength;
      const v = (halfHeight - j) / focalLength; // Flip Y for image coordinate system
      row.push({ u, v });
    }
    uvMap.push(row);
  }

  return uvMap;
}

/**
 * Convert UV coordinates on the tangent plane back to spherical coordinates
 * @param {Object} uv - UV coordinates on tangent plane
 * @param {number} centerYaw - Center yaw in degrees
 * @param {number} centerPitch - Center pitch in degrees
 * @returns {Object|null} - Spherical coords {yaw, pitch} or null if invalid
 */
function uvToSpherical(uv, centerYaw, centerPitch) {
  const theta0 = degToRad(centerYaw);
  const phi0 = degToRad(90 - centerPitch);

  // Convert to 3D on tangent plane
  const x = uv.u;
  const y = uv.v;
  const z = 1;

  // Rotate back to world coordinates
  // This is the inverse of the gnomonic projection
  const cosTheta0 = Math.cos(theta0);
  const sinTheta0 = Math.sin(theta0);
  const cosPhi0 = Math.cos(phi0);
  const sinPhi0 = Math.sin(phi0);

  // Apply rotation matrices
  const rx = x * cosTheta0 + z * sinTheta0;
  const ry = y;
  const rz = -x * sinTheta0 * sinPhi0 + y * cosPhi0 + z * cosTheta0 * sinPhi0;

  const r = Math.sqrt(rx * rx + ry * ry + rz * rz);
  if (r === 0) return null;

  // Convert to spherical coordinates
  const phi = Math.acos(Math.max(-1, Math.min(1, rz / r)));
  const theta = Math.atan2(rx, rz);

  const pitch = 90 - radToDeg(phi);
  let yaw = radToDeg(theta);

  // Normalize yaw to -180 to 180
  while (yaw > 180) yaw -= 360;
  while (yaw < -180) yaw += 360;

  return { yaw, pitch };
}

/**
 * Map spherical coordinates to equirectangular pixel coordinates
 * @param {number} yaw - Yaw in degrees
 * @param {number} pitch - Pitch in degrees
 * @param {number} panoramaWidth - Source panorama width
 * @param {number} panoramaHeight - Source panorama height
 * @returns {Object|null} - Pixel coordinates {x, y} or null if out of bounds
 */
function sphericalToPixel(yaw, pitch, panoramaWidth, panoramaHeight) {
  // Normalize yaw to 0-360
  let normalizedYaw = yaw;
  while (normalizedYaw < 0) normalizedYaw += 360;
  while (normalizedYaw >= 360) normalizedYaw -= 360;

  // Map to pixel coordinates
  const x = (normalizedYaw / 360) * panoramaWidth;
  const y = ((90 - pitch) / 180) * panoramaHeight;

  // Check bounds
  if (x < 0 || x >= panoramaWidth || y < 0 || y >= panoramaHeight) {
    return null;
  }

  return { x, y };
}

/**
 * Process equirectangular panorama to generate perspective crop
 * @param {Buffer} panoramaBuffer - Raw image buffer
 * @param {Object} viewParams - View parameters { pitch, yaw, fov }
 * @param {Object} outputParams - Output parameters { width, height, quality }
 * @returns {Promise<Buffer>} - Cropped image buffer
 */
export async function processGnomonicProjection(
  panoramaBuffer,
  viewParams,
  outputParams
) {
  const { pitch, yaw, fov } = viewParams;
  const { width, height, quality } = outputParams;

  // Load and get panorama metadata
  const panoramaImage = sharp(panoramaBuffer);
  const metadata = await panoramaImage.metadata();

  const panoramaWidth = metadata.width;
  const panoramaHeight = metadata.height;

  // Generate UV map for output
  const uvMap = generateUVMap(width, height, fov);

  // Convert each output pixel to source pixel
  const pixels = [];

  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const spherical = uvToSpherical(uvMap[j][i], yaw, pitch);

      if (spherical) {
        const pixel = sphericalToPixel(
          spherical.yaw,
          spherical.pitch,
          panoramaWidth,
          panoramaHeight
        );

        if (pixel) {
          pixels.push({
            dstX: i,
            dstY: j,
            srcX: Math.floor(pixel.x),
            srcY: Math.floor(pixel.y),
          });
        }
      }
    }
  }

  if (pixels.length === 0) {
    // Return empty image if no valid pixels
    return sharp({
      create: {
        width,
        height,
        channels: 3,
        background: { r: 0, g: 0, b: 0 },
      },
    })
      .jpeg({ quality })
      .toBuffer();
  }

  // Use sharp's compositing for the crop
  // Extract individual pixels and composite them
  // For efficiency, we'll extract the whole panorama and use affine transform instead

  // Actually, let's use a simpler approach with sharp's extract
  // We'll do the projection in a more efficient way using raw pixel manipulation

  // Load the full panorama as raw pixels
  const { data: panoramaData, info } = await panoramaImage
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Create output buffer
  const outputBuffer = Buffer.alloc(width * height * 3);

  // Bilinear interpolation for better quality
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const spherical = uvToSpherical(uvMap[j][i], yaw, pitch);

      const dstIdx = (j * width + i) * 3;

      if (!spherical) {
        // Black for out-of-bounds
        outputBuffer[dstIdx] = 0;
        outputBuffer[dstIdx + 1] = 0;
        outputBuffer[dstIdx + 2] = 0;
        continue;
      }

      const pixel = sphericalToPixel(
        spherical.yaw,
        spherical.pitch,
        panoramaWidth,
        panoramaHeight
      );

      if (!pixel) {
        outputBuffer[dstIdx] = 0;
        outputBuffer[dstIdx + 1] = 0;
        outputBuffer[dstIdx + 2] = 0;
        continue;
      }

      // Bilinear interpolation
      const x0 = Math.floor(pixel.x);
      const y0 = Math.floor(pixel.y);
      const x1 = Math.min(x0 + 1, panoramaWidth - 1);
      const y1 = Math.min(y0 + 1, panoramaHeight - 1);
      const dx = pixel.x - x0;
      const dy = pixel.y - y0;

      const getPixel = (x, y) => {
        const idx = (y * panoramaWidth + x) * info.channels;
        return {
          r: panoramaData[idx],
          g: panoramaData[idx + 1],
          b: panoramaData[idx + 2],
        };
      };

      const p00 = getPixel(x0, y0);
      const p10 = getPixel(x1, y0);
      const p01 = getPixel(x0, y1);
      const p11 = getPixel(x1, y1);

      // Interpolate
      outputBuffer[dstIdx] = Math.round(
        p00.r * (1 - dx) * (1 - dy) +
        p10.r * dx * (1 - dy) +
        p01.r * (1 - dx) * dy +
        p11.r * dx * dy
      );
      outputBuffer[dstIdx + 1] = Math.round(
        p00.g * (1 - dx) * (1 - dy) +
        p10.g * dx * (1 - dy) +
        p01.g * (1 - dx) * dy +
        p11.g * dx * dy
      );
      outputBuffer[dstIdx + 2] = Math.round(
        p00.b * (1 - dx) * (1 - dy) +
        p10.b * dx * (1 - dy) +
        p01.b * (1 - dx) * dy +
        p11.b * dx * dy
      );
    }
  }

  // Convert to JPEG
  return sharp(outputBuffer, {
    raw: {
      width,
      height,
      channels: 3,
    },
  })
    .jpeg({ quality })
    .toBuffer();
}

/**
 * Alternative simpler perspective crop using affine transformation
 * This is faster but less accurate at extreme angles
 */
export async function simplePerspectiveCrop(panoramaBuffer, viewParams, outputParams) {
  const { pitch, yaw, fov } = viewParams;
  const { width, height, quality } = outputParams;

  const panoramaImage = sharp(panoramaBuffer);
  const metadata = await panoramaImage.metadata();

  // Calculate rotation angles
  const yawRad = degToRad(yaw);
  const pitchRad = degToRad(pitch);

  // Use sharp's affine transformation
  // This is a simplified approach
  return panoramaImage
    .rotate(-yaw, { background: { r: 0, g: 0, b: 0 } })
    .extract({
      left: Math.floor((yaw / 360 + 0.5) * metadata.width - width / 2),
      top: Math.floor(metadata.height / 2 - height / 2 - (pitch / 180) * metadata.height),
      width: Math.min(width, metadata.width),
      height: Math.min(height, metadata.height),
    })
    .resize(width, height, { kernel: "lanczos3" })
    .jpeg({ quality })
    .toBuffer();
}

export default {
  processGnomonicProjection,
  simplePerspectiveCrop,
};
