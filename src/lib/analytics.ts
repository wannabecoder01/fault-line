"use client";

const SESSION_KEY = "faultline_session_id_v1";
const DEVICE_KEY = "faultline_device_id_v1";

export function getClientSessionId(): string {
  if (typeof window === "undefined") return "ssr";
  try {
    let existing = sessionStorage.getItem(SESSION_KEY);
    if (!existing) {
      existing = `fl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem(SESSION_KEY, existing);
    }
    return existing;
  } catch {
    return "anon";
  }
}

/**
 * Persistent device identifier stored in localStorage so logs distinguish
 * different phones/laptops even before a user signs in.
 */
export function getDeviceId(): string {
  if (typeof window === "undefined") return "ssr";
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      const rand =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID().slice(0, 12)
          : Math.random().toString(36).slice(2, 14);
      id = `dev-${rand}`;
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return "dev-anon";
  }
}

export function getDeviceType(): "iPhone" | "Android" | "Tablet" | "Desktop" {
  if (typeof navigator === "undefined") return "Desktop";
  const ua = navigator.userAgent;
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad|Tablet/i.test(ua)) return "Tablet";
  if (/Android/i.test(ua)) return "Android";
  return "Desktop";
}

export function trackEvent(
  eventName: string,
  options?: {
    stationId?: string;
    properties?: Record<string, unknown>;
  },
) {
  if (typeof window === "undefined") return;
  const payload = {
    eventName,
    sessionId: getClientSessionId(),
    deviceId: getDeviceId(),
    pagePath: window.location.pathname,
    stationId: options?.stationId ?? null,
    deviceType: getDeviceType(),
    properties: options?.properties ?? {},
  };

  const body = JSON.stringify(payload);
  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: "application/json" });
      navigator.sendBeacon("/api/events", blob);
      return;
    }
  } catch {}

  fetch("/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => {});
}

export function reportClientError(
  errorCode: string,
  message: string,
  context?: Record<string, unknown>,
) {
  if (typeof window === "undefined") return;
  fetch("/api/logs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      source: "client",
      errorCode,
      message,
      deviceId: getDeviceId(),
      context: {
        ...context,
        pagePath: window.location.pathname,
        deviceType: getDeviceType(),
      },
    }),
    keepalive: true,
  }).catch(() => {});
}

export function trackInitialVitals() {
  if (typeof window === "undefined" || !("performance" in window)) return;
  window.setTimeout(() => {
    try {
      const nav = performance.getEntriesByType(
        "navigation",
      )[0] as PerformanceNavigationTiming | undefined;
      if (!nav) return;
      trackEvent("page_vitals", {
        properties: {
          ttfbMs: Math.round(nav.responseStart - nav.requestStart),
          domReadyMs: Math.round(nav.domContentLoadedEventEnd - nav.startTime),
          loadMs: Math.round(nav.loadEventEnd - nav.startTime),
          viewport: `${window.innerWidth}x${window.innerHeight}`,
        },
      });
    } catch {}
  }, 800);
}
