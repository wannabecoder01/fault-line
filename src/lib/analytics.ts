"use client";

const SESSION_KEY = "faultline_session_id_v1";
const DEVICE_KEY = "faultline_device_id_v1";

export interface DeviceInfo {
  deviceType: "iPhone" | "Android" | "Tablet" | "Desktop";
  os: string;
  browser: string;
  displayMode: "PWA" | "Browser";
  isStandalone: boolean;
  screen: string;
  viewport: string;
  dpr: number;
  touch: boolean;
  timezone: string;
  summary: string;
}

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

function detectOs(ua: string): string {
  const ios = ua.match(/OS (\d+)[._](\d+)/i);
  if (/iPhone|iPad|iPod/i.test(ua)) return ios ? `iOS ${ios[1]}.${ios[2]}` : "iOS";
  const and = ua.match(/Android (\d+(?:\.\d+)?)/i);
  if (and) return `Android ${and[1]}`;
  if (/Windows NT 10/i.test(ua)) return "Windows";
  if (/Mac OS X/i.test(ua)) return "macOS";
  if (/CrOS/i.test(ua)) return "ChromeOS";
  if (/Linux/i.test(ua)) return "Linux";
  return "Unknown OS";
}

function detectBrowser(ua: string): string {
  if (/Edg\//i.test(ua)) return "Edge";
  if (/CriOS|Chrome\//i.test(ua) && !/Edg\//i.test(ua)) return "Chrome";
  if (/FxiOS|Firefox\//i.test(ua)) return "Firefox";
  if (/Safari\//i.test(ua) && !/Chrome|CriOS/i.test(ua)) return "Safari";
  return "Browser";
}

export function getDeviceType(): "iPhone" | "Android" | "Tablet" | "Desktop" {
  if (typeof navigator === "undefined") return "Desktop";
  const ua = navigator.userAgent;
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad|Tablet/i.test(ua)) return "Tablet";
  if (/Android/i.test(ua)) return "Android";
  return "Desktop";
}

export function getDeviceInfo(): DeviceInfo {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      deviceType: "Desktop",
      os: "Unknown OS",
      browser: "Browser",
      displayMode: "Browser",
      isStandalone: false,
      screen: "0x0",
      viewport: "0x0",
      dpr: 1,
      touch: false,
      timezone: "UTC",
      summary: "Desktop",
    };
  }
  const ua = navigator.userAgent;
  const deviceType = getDeviceType();
  const os = detectOs(ua);
  const browser = detectBrowser(ua);
  const isStandalone = Boolean(
    window.matchMedia?.("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
  );
  const displayMode: "PWA" | "Browser" = isStandalone ? "PWA" : "Browser";
  const screen = `${window.screen?.width ?? 0}x${window.screen?.height ?? 0}`;
  const viewport = `${window.innerWidth}x${window.innerHeight}`;
  const dpr = Number((window.devicePixelRatio || 1).toFixed(1));
  const touch = (navigator.maxTouchPoints ?? 0) > 0;
  let timezone = "UTC";
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {}
  return {
    deviceType,
    os,
    browser,
    displayMode,
    isStandalone,
    screen,
    viewport,
    dpr,
    touch,
    timezone,
    summary: `${deviceType} · ${os} · ${browser} · ${displayMode} · ${screen}`,
  };
}

export function getDeviceLabel(): string {
  const info = getDeviceInfo();
  return `${info.deviceType} · ${info.browser} · ${info.displayMode}`.slice(0, 40);
}

export function trackEvent(
  eventName: string,
  options?: {
    stationId?: string;
    properties?: Record<string, unknown>;
  },
) {
  if (typeof window === "undefined") return;
  const deviceInfo = getDeviceInfo();
  const payload = {
    eventName,
    sessionId: getClientSessionId(),
    deviceId: getDeviceId(),
    pagePath: window.location.pathname,
    stationId: options?.stationId ?? null,
    deviceType: `${deviceInfo.deviceType} · ${deviceInfo.browser} · ${deviceInfo.displayMode}`.slice(
      0,
      40,
    ),
    properties: {
      ...(options?.properties ?? {}),
      deviceInfo,
    },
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
  const deviceInfo = getDeviceInfo();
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
        deviceType: deviceInfo.deviceType,
        deviceInfo,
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
