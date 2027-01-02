/**
 * Single source of truth for FaultFit branding.
 * Change BRAND_NAME or BRAND_HOST here if you ever pick a different domain/name.
 */
export const BRAND = {
  name: "FaultFit",
  upper: "FAULTFIT",
  tagline: "1% better everyday",
  // Keep pointing to the live verified domain until a new domain is attached.
  host: "faultline.fit",
  url: "https://faultline.fit",
  description:
    "Check every HYROX station against race standards. Catch no-reps and penalty risks before race day.",
} as const;
