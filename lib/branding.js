/**
 * branding.js
 * -------------
 * Utility functions for fetching and managing white-label branding configuration.
 * Per Section 5.7 of master_prompt_v1.md
 */

import { createClient } from "@/lib/supabase/client";

/**
 * Default branding configuration (Orbinest° default)
 */
export const DEFAULT_BRANDING = {
  logo_url: null,
  primary_color: "#F5C842", // Neon Gold
  secondary_color: "#F97316", // Neon Orange
  custom_domain: null,
  loading_text: "Loading room...",
  show_powered_by: true,
  footer_text: null,
};

/**
 * Fetch branding configuration for an organization.
 * @param {string} organizationId - The organization ID
 * @returns {Promise<Object>} Branding configuration
 */
export async function fetchBranding(organizationId) {
  if (!organizationId) {
    return DEFAULT_BRANDING;
  }

  const supabase = createClient();

  try {
    const { data, error } = await supabase
      .from("organizations")
      .select("branding")
      .eq("id", organizationId)
      .single();

    if (error || !data?.branding) {
      return DEFAULT_BRANDING;
    }

    return {
      ...DEFAULT_BRANDING,
      ...data.branding,
    };
  } catch (err) {
    console.warn("[Branding] Failed to fetch branding:", err);
    return DEFAULT_BRANDING;
  }
}

/**
 * Apply branding CSS custom properties to the document root.
 * @param {Object} branding - Branding configuration
 */
export function applyBranding(branding) {
  if (typeof document === "undefined") return;

  const root = document.documentElement;

  if (branding.primary_color) {
    root.style.setProperty("--brand-primary", branding.primary_color);
  }

  if (branding.secondary_color) {
    root.style.setProperty("--brand-secondary", branding.secondary_color);
  }

  if (branding.logo_url) {
    root.style.setProperty("--brand-logo-url", `url(${branding.logo_url})`);
  }
}

/**
 * Get branding from URL domain for custom domain mapping.
 * @param {string} hostname - Current hostname
 * @returns {Promise<Object>} Branding configuration
 */
export async function getBrandingByDomain(hostname) {
  const supabase = createClient();

  try {
    const { data, error } = await supabase
      .from("organizations")
      .select("id, branding")
      .eq("custom_domain", hostname)
      .single();

    if (error || !data) {
      return DEFAULT_BRANDING;
    }

    return {
      ...DEFAULT_BRANDING,
      ...data.branding,
      organizationId: data.id,
    };
  } catch {
    return DEFAULT_BRANDING;
  }
}

/**
 * Validate branding configuration
 * @param {Object} branding - Branding to validate
 * @returns {Object} - { valid: boolean, errors: string[] }
 */
export function validateBranding(branding) {
  const errors = [];

  if (branding.primary_color && !/^#[0-9A-Fa-f]{6}$/.test(branding.primary_color)) {
    errors.push("primary_color must be a valid hex color");
  }

  if (branding.secondary_color && !/^#[0-9A-Fa-f]{6}$/.test(branding.secondary_color)) {
    errors.push("secondary_color must be a valid hex color");
  }

  if (branding.logo_url && !/^https?:\/\/.+/.test(branding.logo_url)) {
    errors.push("logo_url must be a valid URL");
  }

  if (branding.custom_domain && !/^[a-zA-Z0-9][a-zA-Z0-9-]{0,61}[a-zA-Z0-9]?(\.[a-zA-Z]{2,})+$/.test(branding.custom_domain)) {
    errors.push("custom_domain must be a valid domain");
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
