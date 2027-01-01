/**
 * useDeviceTier.js
 * ----------------
 * Hook for detecting device capability and selecting appropriate quality settings.
 * Per Section 7.4 of master_prompt_v1.md
 */

import { useEffect, useState } from "react";

/**
 * @typedef {'high' | 'mid' | 'low'} DeviceTier
 */

/**
 * @typedef {Object} DeviceTierInfo
 * @property {DeviceTier} tier
 * @property {number} maxTextureSize
 * @property {number} maxTextureSizeRecommended
 * @property {boolean} isIOS
 * @property {boolean} isMobile
 * @property {string} gpuName
 */

const TIER_CACHE_KEY = "orbinest_device_tier";
const TIER_CACHE_VERSION = "v1"; // Bump to invalidate cache on app updates

/**
 * Detect device tier based on WebGL capabilities
 * @returns {Promise<DeviceTierInfo>}
 */
async function detectDeviceTier() {
  if (typeof window === "undefined" || typeof WebGLRenderingContext === "undefined") {
    return createTierInfo("low", 2048, false, false, "unknown");
  }

  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");

    if (!gl) {
      return createTierInfo("low", 2048, false, false, "unknown");
    }

    // Get max texture size
    const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);

    // Get GPU info
    const debugInfo = gl.getExtension("WEBGL_debug_renderer_info");
    const gpuName = debugInfo
      ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL)
      : "unknown";

    // Detect iOS
    const userAgent = navigator.userAgent;
    const isIOS = /iPad|iPhone|iPod/.test(userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

    // Detect mobile
    const isMobile = /Android|webOS|BlackBerry|IEMobile|Opera Mini/i.test(userAgent);

    // Determine tier based on capabilities
    let tier = "mid";

    // iOS override - cap at 8K regardless of GPU tier (per Section 7.4)
    if (isIOS) {
      tier = maxTextureSize >= 8192 ? "mid" : "low";
    } else if (maxTextureSize >= 8192 && !isMobile) {
      tier = "high";
    } else if (maxTextureSize >= 4096) {
      tier = "mid";
    } else {
      tier = "low";
    }

    return createTierInfo(tier, maxTextureSize, isIOS, isMobile, gpuName);
  } catch (err) {
    console.warn("[DeviceTier] Detection failed:", err);
    return createTierInfo("low", 2048, false, false, "unknown");
  }
}

/**
 * Create tier info object
 */
function createTierInfo(tier, maxTextureSize, isIOS, isMobile, gpuName) {
  // Apply iOS override
  let recommendedTextureSize = maxTextureSize;
  if (isIOS) {
    recommendedTextureSize = Math.min(maxTextureSize, 8192);
  } else if (tier === "high") {
    recommendedTextureSize = Math.min(maxTextureSize, 16384);
  } else if (tier === "mid") {
    recommendedTextureSize = Math.min(maxTextureSize, 4096);
  } else {
    recommendedTextureSize = Math.min(maxTextureSize, 2048);
  }

  return {
    tier,
    maxTextureSize,
    maxTextureSizeRecommended: recommendedTextureSize,
    isIOS,
    isMobile,
    gpuName,
  };
}

/**
 * Get network quality tier
 * @returns {{ effectiveType: string, saveData: boolean, recommendedQuality: string }}
 */
function getNetworkQuality() {
  const connection = navigator.connection ||
    navigator.mozConnection ||
    navigator.webkitConnection;

  if (!connection) {
    return {
      effectiveType: "4g",
      saveData: false,
      recommendedQuality: "auto",
    };
  }

  const effectiveType = connection.effectiveType || "4g";
  const saveData = connection.saveData || false;

  let recommendedQuality = "auto";
  if (effectiveType === "2g" || effectiveType === "3g" || saveData) {
    recommendedQuality = "low"; // 2K max
  } else if (effectiveType === "4g") {
    recommendedQuality = "medium"; // 4K
  }

  return {
    effectiveType,
    saveData,
    recommendedQuality,
    downlink: connection.downlink,
    rtt: connection.rtt,
  };
}

/**
 * useDeviceTier
 * ------------
 * Hook to detect and cache device tier.
 *
 * @param {Object} options
 * @param {boolean} options.skipCache - Skip cached value
 * @returns {DeviceTierInfo & { networkQuality: Object, isLoading: boolean }}
 */
export function useDeviceTier({ skipCache = false } = {}) {
  const [deviceTier, setDeviceTier] = useState(null);
  const [networkQuality, setNetworkQuality] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    async function detect() {
      // Check cache first
      if (!skipCache) {
        try {
          const cached = localStorage.getItem(TIER_CACHE_KEY);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (parsed.version === TIER_CACHE_VERSION && parsed.tier) {
              if (mounted) {
                setDeviceTier(parsed);
                setNetworkQuality(getNetworkQuality());
                setIsLoading(false);
                return;
              }
            }
          }
        } catch {
          // Ignore cache errors
        }
      }

      // Detect fresh
      const tier = await detectDeviceTier();
      const network = getNetworkQuality();

      if (mounted) {
        setDeviceTier(tier);
        setNetworkQuality(network);
        setIsLoading(false);

        // Cache result
        try {
          localStorage.setItem(TIER_CACHE_KEY, JSON.stringify({
            version: TIER_CACHE_VERSION,
            ...tier,
          }));
        } catch {
          // Ignore cache write errors
        }
      }
    }

    detect();

    // Listen for network quality changes
    const connection = navigator.connection ||
      navigator.mozConnection ||
      navigator.webkitConnection;

    const handleChange = () => {
      if (mounted) {
        setNetworkQuality(getNetworkQuality());
      }
    };

    if (connection) {
      connection.addEventListener("change", handleChange);
    }

    return () => {
      mounted = false;
      if (connection) {
        connection.removeEventListener("change", handleChange);
      }
    };
  }, [skipCache]);

  return {
    ...deviceTier,
    networkQuality,
    isLoading,
    recommendedTextureSize: deviceTier?.maxTextureSizeRecommended || 4096,
    recommendedQuality: networkQuality?.recommendedQuality || "auto",
  };
}

/**
 * Get recommended texture size for a given tier and network
 * @param {DeviceTier} tier
 * @param {Object} networkQuality
 * @returns {number}
 */
export function getRecommendedTextureSize(tier, networkQuality) {
  const tierSizes = {
    high: 16384,
    mid: 4096,
    low: 2048,
  };

  const networkSizes = {
    auto: tierSizes[tier],
    medium: 4096,
    low: 2048,
  };

  const baseSize = tierSizes[tier] || 4096;
  const networkLimit = networkSizes[networkQuality?.recommendedQuality] || baseSize;

  return Math.min(baseSize, networkLimit);
}

/**
 * Hook for determining animation complexity
 * @param {DeviceTier} tier
 * @returns {Object} - { enableGlow: boolean, enableTransitions: boolean, targetDotCount: number }
 */
export function useAnimationComplexity(tier) {
  return {
    enableGlow: tier !== "low",
    enableTransitions: tier !== "low",
    enableHotspotPulse: tier !== "low",
    targetDotCount: tier === "low" ? 20 : 53,
    maxHotspotsVisible: tier === "low" ? 10 : 50,
  };
}

export default useDeviceTier;
