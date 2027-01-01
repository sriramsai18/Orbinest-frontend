"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { applyBranding, DEFAULT_BRANDING, fetchBranding } from "@/lib/branding";

/**
 * @typedef {Object} Branding
 * @property {string|null} logo_url
 * @property {string} primary_color
 * @property {string} secondary_color
 * @property {string|null} custom_domain
 * @property {string} loading_text
 * @property {boolean} show_powered_by
 * @property {string|null} footer_text
 */

/**
 * @typedef {Object} BrandingContextValue
 * @property {Branding} branding
 * @property {boolean} isLoading
 * @property {string|null} error
 */

/** @type {import('react').Context<BrandingContextValue>} */
const BrandingContext = createContext({
  branding: DEFAULT_BRANDING,
  isLoading: true,
  error: null,
});

/**
 * BrandingProvider
 * ----------------
 * React context provider that fetches and applies custom branding
 * for white-label deployments. Per Section 5.7 of master_prompt_v1.md
 *
 * @param {Object} props
 * @param {React.ReactNode} props.children
 * @param {string} [props.organizationId] - Optional organization ID to fetch branding for
 * @param {Branding} [props.overrideBranding] - Optional branding to use instead of fetching
 */
export function BrandingProvider({ children, organizationId, overrideBranding }) {
  const [branding, setBranding] = useState(DEFAULT_BRANDING);
  const [isLoading, setIsLoading] = useState(!overrideBranding);
  const [error, setError] = useState(null);

  useEffect(() => {
    // If override is provided, use it directly
    if (overrideBranding) {
      setBranding({ ...DEFAULT_BRANDING, ...overrideBranding });
      applyBranding(overrideBranding);
      setIsLoading(false);
      return;
    }

    // Otherwise fetch from organization
    if (!organizationId) {
      setBranding(DEFAULT_BRANDING);
      applyBranding(DEFAULT_BRANDING);
      setIsLoading(false);
      return;
    }

    let mounted = true;

    async function loadBranding() {
      try {
        setIsLoading(true);
        const fetchedBranding = await fetchBranding(organizationId);

        if (mounted) {
          setBranding(fetchedBranding);
          applyBranding(fetchedBranding);
          setError(null);
        }
      } catch (err) {
        if (mounted) {
          setError(err.message);
          setBranding(DEFAULT_BRANDING);
          applyBranding(DEFAULT_BRANDING);
        }
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    }

    loadBranding();

    return () => {
      mounted = false;
    };
  }, [organizationId, overrideBranding]);

  return (
    <BrandingContext.Provider value={{ branding, isLoading, error }}>
      {children}
    </BrandingContext.Provider>
  );
}

/**
 * Hook to access branding context
 * @returns {BrandingContextValue}
 */
export function useBranding() {
  const context = useContext(BrandingContext);
  if (!context) {
    // Return defaults if used outside provider
    return {
      branding: DEFAULT_BRANDING,
      isLoading: false,
      error: null,
    };
  }
  return context;
}

/**
 * Hook to get branding colors as CSS variables
 * @returns {{ primary: string, secondary: string }}
 */
export function useBrandColors() {
  const { branding } = useBranding();
  return {
    primary: branding.primary_color,
    secondary: branding.secondary_color,
  };
}

export { DEFAULT_BRANDING };
