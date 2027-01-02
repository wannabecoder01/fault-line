"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BarChart3,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  HelpCircle,
  History,
  LogOut,
  Play,
  RotateCcw,
  Square,
  ThumbsDown,
  ThumbsUp,
  Timer,
  Trash2,
  Upload,
  User,
  Zap,
} from "lucide-react";
import { BRAND } from "@/lib/brand";
import {
  DEFAULT_COACH_THRESHOLDS,
  type CoachThresholds,
} from "@/lib/coach-thresholds";
import { ActivityRing } from "./ActivityRing";
import { AuthModal, type ClientUser } from "./AuthModal";
import { FaultFitLogo } from "./FaultLineLogo";
import { FaultLineSplash } from "./FaultLineSplash";
import { HowToUseCard } from "./HowToUseCard";
import { ProgressView } from "./ProgressView";
import { ShareSetCard } from "./ShareSetCard";
import {
  HYROX_GENERAL_TRAPS,
  HYROX_STATIONS,
  HYROX_STATION_MAP,
  type HyroxStationId,
} from "@/lib/hyrox-rules";
import {
  FAULT_LABELS,
  HyroxSessionAnalyzer,
  KEY_LANDMARK_INDICES,
  SKELETON_CONNECTIONS,
  selectPrimaryPerson,
  type HyroxSessionSummary,
  type LiveFrameMetrics,
  type NormalizedLandmark,
} from "@/lib/pose-analyzers";
import {
  getDeviceId,
  getDeviceLabel,
  reportClientError,
  trackEvent,
  trackInitialVitals,
} from "@/lib/analytics";

type PoseLandmarkerType = {
  detectForVideo: (
    video: HTMLVideoElement,
    timestampMs: number,
  ) => { landmarks?: NormalizedLandmark[][] };
  close: () => void;
};

type InputMode = "idle" | "camera" | "video";
type FlowStep = "check" | "review" | "progress";

const STORAGE_SESSIONS_KEY = "faultline_sessions_v1";
const STORAGE_CHECKLIST_KEY = "faultline_checklist_v1";
const POSE_MODEL_URL = "/mediapipe/models/pose_landmarker_lite.task";

function formatSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function FaultLineApp() {
  const [stationId, setStationId] = useState<HyroxStationId>("wall-balls");
  const [step, setStep] = useState<FlowStep>("check");
  const [mode, setMode] = useState<InputMode>("idle");
  const [modelStatus, setModelStatus] = useState<
    "unloaded" | "loading" | "ready" | "error"
  >("unloaded");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isTracking, setIsTracking] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoFileName, setVideoFileName] = useState<string | null>(null);
  const [liveMetrics, setLiveMetrics] = useState<LiveFrameMetrics>({
    intervalState: "IDLE",
    phaseLabel: "Ready",
    totalReps: 0,
    cleanReps: 0,
    riskReps: 0,
    estimatedPenaltySec: 0,
    primaryMetricLabel: "Knee angle",
    primaryMetricValue: "—",
    secondaryMetricLabel: "Penalty",
    secondaryMetricValue: "0 no-rep",
    isCurrentFault: false,
    liveCue: HYROX_STATION_MAP["wall-balls"].cameraAngleTip,
  });
  const [summary, setSummary] = useState<HyroxSessionSummary | null>(null);
  const [sessions, setSessions] = useState<HyroxSessionSummary[]>([]);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [wakeLockActive, setWakeLockActive] = useState(false);

  // Consumer feedback state
  const [fbRating, setFbRating] = useState<"good" | "bad" | null>(null);
  const [fbTags, setFbTags] = useState<string[]>([]);
  const [fbNote, setFbNote] = useState("");
  const [fbSaved, setFbSaved] = useState(false);
  const [fbBusy, setFbBusy] = useState(false);

  // Account & live config state
  const [user, setUser] = useState<ClientUser | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authTab, setAuthTab] = useState<"login" | "signup">("login");
  const [showGuide, setShowGuide] = useState(false);
  const [guideMode, setGuideMode] = useState<"onboarding" | "guide">("onboarding");
  const [configVersion, setConfigVersion] = useState<number>(0);
  const thresholdsRef = useRef<CoachThresholds>(DEFAULT_COACH_THRESHOLDS);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<PoseLandmarkerType | null>(null);
  const landmarkerLoadingRef = useRef<Promise<PoseLandmarkerType> | null>(null);
  const startingRef = useRef<boolean>(false);
  const savedForRunRef = useRef<boolean>(false);
  const rafRef = useRef<number | null>(null);
  const lastVideoTimeRef = useRef<number>(-1);
  const lastDetectTsRef = useRef<number>(0);
  const lastMetricsKeyRef = useRef<string>("");
  const sessionStartMsRef = useRef<number>(0);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const analyzerRef = useRef<HyroxSessionAnalyzer>(
    new HyroxSessionAnalyzer("wall-balls"),
  );

  const activeStation = HYROX_STATION_MAP[stationId];
  const isPenaltyMode = activeStation.analysisMode === "penalty_check";

  useEffect(() => {
    try {
      const s = localStorage.getItem(STORAGE_SESSIONS_KEY);
      if (s) setSessions(JSON.parse(s));
      const c = localStorage.getItem(STORAGE_CHECKLIST_KEY);
      if (c) setCheckedItems(JSON.parse(c));
    } catch {}

    trackEvent("page_view", { stationId: "wall-balls" });
    trackInitialVitals();

    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { user?: ClientUser | null } | null) => {
        if (d?.user) setUser(d.user);
      })
      .catch(() => {});

    fetch("/api/config/thresholds", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg: { thresholds?: CoachThresholds; version?: number } | null) => {
        if (cfg?.thresholds) {
          thresholdsRef.current = cfg.thresholds;
          analyzerRef.current.setThresholds(cfg.thresholds);
          setConfigVersion(cfg.version ?? 0);
        }
      })
      .catch(() => {});

    const onError = (e: ErrorEvent) => {
      reportClientError("WINDOW_ERROR", e.message || "Unhandled browser error", {
        filename: e.filename,
        lineno: e.lineno,
      });
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      const msg = e.reason instanceof Error ? e.reason.message : String(e.reason);
      // Ignore benign Safari cancellations when switching videos / backgrounding fetches
      if (/^load failed$/i.test(msg.trim())) return;
      reportClientError("UNHANDLED_REJECTION", msg);
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  const releaseWakeLock = useCallback(async () => {
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
      } catch {}
      wakeLockRef.current = null;
      setWakeLockActive(false);
    }
  }, []);

  const requestWakeLock = useCallback(async () => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: {
          request: (type: "screen") => Promise<{ release: () => Promise<void> }>;
        };
      };
      if (nav.wakeLock) {
        wakeLockRef.current = await nav.wakeLock.request("screen");
        setWakeLockActive(true);
      }
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  const stopStreamAndLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    startingRef.current = false;
    setIsTracking(false);
    setIsAnalyzing(false);
    releaseWakeLock();
  }, [releaseWakeLock]);

  useEffect(() => {
    return () => {
      stopStreamAndLoop();
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      if (landmarkerRef.current) {
        try {
          landmarkerRef.current.close();
        } catch {}
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ensureLandmarker = useCallback(async (): Promise<PoseLandmarkerType> => {
    if (landmarkerRef.current) return landmarkerRef.current;
    if (landmarkerLoadingRef.current) return landmarkerLoadingRef.current;

    const loader = (async () => {
      setModelStatus("loading");
      setErrorMsg(null);
      try {
        const vision = await import("@mediapipe/tasks-vision");
        const fileset = await vision.FilesetResolver.forVisionTasks("/mediapipe/wasm");

        let lm: PoseLandmarkerType;
        try {
          // Exact single-delegate startup from b703a9a (no competing timeout spawning zombie CPU load).
          lm = (await vision.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate: "GPU" },
            runningMode: "VIDEO",
            numPoses: 2,
            minPoseDetectionConfidence: 0.4,
            minPosePresenceConfidence: 0.4,
            minTrackingConfidence: 0.4,
          })) as unknown as PoseLandmarkerType;
        } catch {
          lm = (await vision.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate: "CPU" },
            runningMode: "VIDEO",
            numPoses: 2,
            minPoseDetectionConfidence: 0.4,
            minPosePresenceConfidence: 0.4,
            minTrackingConfidence: 0.4,
          })) as unknown as PoseLandmarkerType;
        }

        landmarkerRef.current = lm;
        setModelStatus("ready");
        return lm;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Could not initialize movement tracker on this device.";
        setModelStatus("error");
        setErrorMsg(`${msg} Try refreshing the app.`);
        reportClientError("POSE_MODEL_LOAD_ERROR", msg, { stationId });
        throw err;
      } finally {
        landmarkerLoadingRef.current = null;
      }
    })();

    landmarkerLoadingRef.current = loader;
    return loader;
  }, [stationId]);

  // Preload the self-hosted pose model + WASM in the background immediately after mount
  // so Start Camera and Analyze Clip feel instant (cached permanently via immutable headers).
  useEffect(() => {
    const timer = window.setTimeout(() => {
      ensureLandmarker().catch(() => {});
    }, 150);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const drawSkeleton = useCallback(
    (landmarks: NormalizedLandmark[] | null, isFault: boolean) => {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      if (!canvas || !video) return;

      const rawW = video.videoWidth || 640;
      const rawH = video.videoHeight || 360;
      // Cap overlay backing canvas to 640px wide so 1080p/4K iPhone clips stay buttery smooth.
      const scale = rawW > 640 ? 640 / rawW : 1;
      const width = Math.round(rawW * scale);
      const height = Math.round(rawH * scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);
      if (!landmarks) return;

      const stroke = isFault ? "#ff0033" : "#ffffff";
      ctx.lineWidth = Math.max(2, width / 220);
      ctx.lineCap = "round";
      ctx.strokeStyle = stroke;

      for (const [aIdx, bIdx] of SKELETON_CONNECTIONS) {
        const a = landmarks[aIdx];
        const b = landmarks[bIdx];
        if (!a || !b || (a.visibility ?? 1) < 0.3 || (b.visibility ?? 1) < 0.3) continue;
        ctx.beginPath();
        ctx.moveTo(a.x * width, a.y * height);
        ctx.lineTo(b.x * width, b.y * height);
        ctx.stroke();
      }

      const r = Math.max(3, width / 160);
      for (const idx of KEY_LANDMARK_INDICES) {
        const p = landmarks[idx];
        if (!p || (p.visibility ?? 1) < 0.3) continue;
        ctx.beginPath();
        ctx.arc(p.x * width, p.y * height, r, 0, Math.PI * 2);
        ctx.fillStyle = isFault ? "#ff0033" : "#34c759";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#ffffff";
        ctx.stroke();
      }
    },
    [],
  );

  const persistSession = useCallback((built: HyroxSessionSummary) => {
    if (savedForRunRef.current) return;
    savedForRunRef.current = true;
    startingRef.current = false;
    setIsAnalyzing(false);
    setSummary(built);
    setStep("review");
    setFbRating(null);
    setFbTags([]);
    setFbNote("");
    setFbSaved(false);
    setSessions((prev) => {
      const next = [built, ...prev].slice(0, 12);
      try {
        localStorage.setItem(STORAGE_SESSIONS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });

    const station = HYROX_STATION_MAP[built.station];
    const noRepsFound = station.analysisMode === "penalty_check" && built.totalReps === 0;
    const noBodyTracked =
      station.analysisMode === "efficiency_coach" && (built.trackedFrames ?? 0) < 5;

    if (noRepsFound || noBodyTracked) {
      reportClientError(
        noRepsFound ? "NO_REPS_DETECTED" : "NO_BODY_DETECTED",
        noRepsFound
          ? `0 reps detected on ${station.name} (${built.durationSec}s ${built.source})`
          : `Could not clearly track body on ${station.name} (${built.durationSec}s ${built.source})`,
        {
          stationId: built.station,
          source: built.source,
          durationSec: built.durationSec,
          trackedFrames: built.trackedFrames ?? 0,
        },
      );
    }

    const repPaceRpm =
      built.totalReps >= 2 && built.durationSec >= 3
        ? Number(((built.totalReps / built.durationSec) * 60).toFixed(1))
        : null;

    fetch("/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        stationId: built.station,
        stationName: station.name,
        source: built.source,
        durationSec: built.durationSec,
        totalReps: built.totalReps,
        cleanReps: built.cleanReps,
        riskReps: built.riskReps,
        estimatedPenaltySec: built.estimatedPenaltySec,
        efficiencyTips: built.efficiencyTips,
        topIssues: built.topIssues,
        deviceType: getDeviceLabel(),
        deviceId: getDeviceId(),
        repPaceRpm,
        trackedFrames: built.trackedFrames ?? null,
      }),
    }).catch(() => {});

    trackEvent("session_completed", {
      stationId: built.station,
      properties: {
        source: built.source,
        durationSec: built.durationSec,
        totalReps: built.totalReps,
        riskReps: built.riskReps,
      },
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const runDetectionLoop = useCallback(
    (inputMode: "camera" | "video") => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      let lastRunMs = 0;
      let lastAdvanceMs = performance.now();
      let retriedPlay = false;
      let reportedStall = false;
      const tick = () => {
        const video = videoRef.current;
        const lm = landmarkerRef.current;
        if (!video || !lm) return;

        const nowMs = performance.now();
        // Pace video inference at ~15 FPS (66ms) on clips (~20 FPS live) so iPhone video playback
        // stays silky-smooth with zero compositor jitter while preserving full rep accuracy.
        const minIntervalMs = inputMode === "video" ? 66 : 50;
        if (
          video.readyState >= 2 &&
          video.currentTime !== lastVideoTimeRef.current &&
          nowMs - lastRunMs >= minIntervalMs
        ) {
          lastRunMs = nowMs;
          lastVideoTimeRef.current = video.currentTime;
          try {
            const nextTs = Math.max(lastDetectTsRef.current + 1, Math.floor(performance.now()));
            lastDetectTsRef.current = nextTs;
            const res = lm.detectForVideo(video, nextTs);
            const primary = selectPrimaryPerson(res.landmarks ?? []);
            if (primary) {
              const sec =
                inputMode === "video"
                  ? video.currentTime
                  : (Date.now() - sessionStartMsRef.current) / 1000;
              const metrics = analyzerRef.current.processFrame(primary, sec);
              drawSkeleton(primary, metrics.isCurrentFault);
              const metricsKey = `${metrics.intervalState}|${metrics.phaseLabel}|${metrics.cleanReps}|${metrics.riskReps}|${metrics.primaryMetricValue}|${metrics.secondaryMetricValue}|${metrics.isCurrentFault ? 1 : 0}|${metrics.liveCue}`;
              if (metricsKey !== lastMetricsKeyRef.current) {
                lastMetricsKeyRef.current = metricsKey;
                setLiveMetrics(metrics);
              }
            } else {
              drawSkeleton(null, false);
            }
          } catch (err) {
            reportClientError(
              "POSE_FRAME_ERROR",
              err instanceof Error ? err.message : "Frame detection failed",
              { stationId },
            );
          } finally {
            // Reset stall timer after inference (including any cold first-frame WebGL shader compile).
            lastAdvanceMs = performance.now();
          }
        }

        if (inputMode === "video" && !video.ended) {
          const stalledFor = performance.now() - lastAdvanceMs;
          if (!retriedPlay && stalledFor > 4000) {
            retriedPlay = true;
            video.muted = true;
            video.play().catch(() => {});
            reportClientError(
              "VIDEO_STALL_RETRY",
              "Video paused or stalled on first run; retried playback automatically.",
              {
                stationId,
                readyState: video.readyState,
                paused: video.paused,
                currentTime: Number(video.currentTime.toFixed(2)),
              },
            );
          } else if (!reportedStall && stalledFor > 9000) {
            reportedStall = true;
            setErrorMsg(
              "Video stalled on first load. Tap Reset and analyze once more.",
            );
            reportClientError(
              "VIDEO_STALL_TIMEOUT",
              "Video stayed stalled for over 9s during analysis.",
              {
                stationId,
                readyState: video.readyState,
                paused: video.paused,
                currentTime: Number(video.currentTime.toFixed(2)),
              },
            );
          }
        }

        if (inputMode === "video" && video.ended) {
          setIsTracking(false);
          persistSession(analyzerRef.current.buildSummary("video", video.duration || 0));
          return;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      lastVideoTimeRef.current = -1;
      rafRef.current = requestAnimationFrame(tick);
    },
    [drawSkeleton, persistSession, stationId],
  );

  const handleSelectStation = (id: HyroxStationId) => {
    stopStreamAndLoop();
    setStationId(id);
    setSummary(null);
    setErrorMsg(null);
    setMode("idle");
    setStep("check");
    const target = HYROX_STATION_MAP[id];
    analyzerRef.current.setThresholds(thresholdsRef.current);
    analyzerRef.current.reset(id);
    setLiveMetrics({
      intervalState: "IDLE",
      phaseLabel: "Ready",
      totalReps: 0,
      cleanReps: 0,
      riskReps: 0,
      estimatedPenaltySec: 0,
      primaryMetricLabel:
        id === "wall-balls"
          ? "Knee angle"
          : id === "burpee-broad-jumps"
            ? "Height ratio"
            : "Torso angle",
      primaryMetricValue: "—",
      secondaryMetricLabel:
        target.analysisMode === "penalty_check" ? "Risk" : "Cadence",
      secondaryMetricValue: "—",
      isCurrentFault: false,
      liveCue: target.cameraAngleTip,
    });
    trackEvent("station_selected", {
      stationId: id,
      properties: { mode: target.analysisMode },
    });
  };

  const handleStartCamera = async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    stopStreamAndLoop();
    setSummary(null);
    setErrorMsg(null);
    setStep("check");
    trackEvent("camera_start_click", { stationId });

    try {
      await ensureLandmarker();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "environment",
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      analyzerRef.current.setThresholds(thresholdsRef.current);
      analyzerRef.current.reset(stationId);
      setMode("camera");
      setIsTracking(true);
      savedForRunRef.current = false;
      sessionStartMsRef.current = Date.now();
      await requestWakeLock();

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
          runDetectionLoop("camera");
        }
      }, 60);
    } catch (err) {
      const raw = err instanceof Error ? err.message : "";
      const isStandalone =
        typeof window !== "undefined" &&
        window.matchMedia?.("(display-mode: standalone)").matches;
      const msg = /not allowed|denied/i.test(raw)
        ? isStandalone
          ? "Camera is blocked in the Home Screen app. Allow Camera in iPhone Settings → Apps → Safari (or use Upload Video)."
          : "Camera access is blocked. Allow Camera in Safari/Browser Settings, or tap Upload Video."
        : raw || "Camera permission was denied. Allow camera access and try again.";
      setErrorMsg(msg);
      setMode("idle");
      setIsTracking(false);
      reportClientError("CAMERA_START_ERROR", raw || msg, { stationId });
    } finally {
      startingRef.current = false;
    }
  };

  const handleUploadVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopStreamAndLoop();
    setSummary(null);
    setErrorMsg(null);
    setStep("check");
    trackEvent("video_upload_click", {
      stationId,
      properties: {
        fileSizeMb: Number((file.size / (1024 * 1024)).toFixed(1)),
        mimeType: file.type,
      },
    });

    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoUrl(URL.createObjectURL(file));
    setVideoFileName(file.name);
    setMode("video");

    try {
      await ensureLandmarker();
      analyzerRef.current.setThresholds(thresholdsRef.current);
      analyzerRef.current.reset(stationId);
      savedForRunRef.current = false;
      sessionStartMsRef.current = Date.now();
    } catch {}
  };

  const handleRunVideoCheck = async () => {
    if (
      startingRef.current ||
      !videoRef.current ||
      mode !== "video" ||
      isTracking ||
      modelStatus === "loading"
    ) {
      return;
    }
    startingRef.current = true;
    setIsAnalyzing(true);
    trackEvent("run_analysis_click", { stationId });
    try {
      const video = videoRef.current;
      // Mute before awaiting so iOS Safari/PWA always permits programmatic video.play().
      video.muted = true;
      await ensureLandmarker();
      if (video.ended || savedForRunRef.current) {
        video.currentTime = 0;
        // Wait briefly for Safari/iOS async seek so frame 1 isn't the stale clip end.
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, 400);
          video.addEventListener(
            "seeked",
            () => {
              window.clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
        });
        analyzerRef.current.reset(stationId);
        savedForRunRef.current = false;
        lastMetricsKeyRef.current = "";
        setSummary(null);
      }
      // Wait briefly for cold iOS PWA QuickTime decoder to buffer frame 1 before playing.
      if (video.readyState < 2) {
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, 2000);
          video.addEventListener(
            "loadeddata",
            () => {
              window.clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
        });
      }
      setIsTracking(true);
      await video.play();
      runDetectionLoop("video");
    } catch (err) {
      setIsTracking(false);
      setIsAnalyzing(false);
      startingRef.current = false;
      // Ignore benign AbortError when user stops/replaces a clip mid-play().
      if (
        (err instanceof DOMException && err.name === "AbortError") ||
        (err instanceof Error && /operation was aborted/i.test(err.message))
      ) {
        return;
      }
      const msg = err instanceof Error ? err.message : "Could not analyze video.";
      setErrorMsg(msg);
      reportClientError("VIDEO_ANALYSIS_ERROR", msg, { stationId });
    }
  };

  const handleStop = () => {
    const currentMode = mode;
    stopStreamAndLoop();
    if (videoRef.current && currentMode === "video") videoRef.current.pause();
    if (currentMode === "camera" || currentMode === "video") {
      const durationSec =
        currentMode === "video" && videoRef.current?.duration
          ? videoRef.current.duration
          : (Date.now() - sessionStartMsRef.current) / 1000;
      persistSession(analyzerRef.current.buildSummary(currentMode, durationSec));
    }
  };

  const toggleChecklist = (itemId: string) => {
    setCheckedItems((prev) => {
      const checked = !prev[itemId];
      const next = { ...prev, [itemId]: checked };
      try {
        localStorage.setItem(STORAGE_CHECKLIST_KEY, JSON.stringify(next));
      } catch {}
      trackEvent("checklist_toggle", {
        stationId,
        properties: { itemId, checked },
      });
      return next;
    });
  };

  const submitFeedback = async () => {
    if (!fbRating || !summary) return;
    setFbBusy(true);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionRef: summary.id,
          stationId: activeStation.id,
          stationName: activeStation.name,
          rating: fbRating,
          reasonTags: fbRating === "bad" ? fbTags : [],
          note: fbNote.trim() || null,
          deviceId: getDeviceId(),
        }),
      });
      if (res.ok) {
        setFbSaved(true);
        trackEvent("feedback_submitted", {
          stationId: activeStation.id,
          properties: { rating: fbRating },
        });
      }
    } finally {
      setFbBusy(false);
    }
  };

  const jumpVideoTo = (sec: number) => {
    setStep("check");
    setTimeout(() => {
      if (!videoRef.current || mode !== "video") return;
      videoRef.current.currentTime = Math.max(0, sec - 1);
      videoRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
      videoRef.current.play().catch(() => {});
    }, 60);
  };

  const cleanPctSummary =
    summary && isPenaltyMode && summary.totalReps > 0
      ? Math.round((summary.cleanReps / summary.totalReps) * 100)
      : summary && !isPenaltyMode && (summary.trackedFrames ?? 0) >= 5
        ? summary.topIssues.length === 0
          ? 100
          : Math.max(35, 100 - summary.topIssues.length * 20)
        : 0;

  const navItems = [
    { id: "check" as const, label: "Check", icon: Camera },
    { id: "review" as const, label: "Review", icon: ClipboardCheck },
    { id: "progress" as const, label: "Progress", icon: BarChart3 },
  ];
  const activeNavIdx = navItems.findIndex((item) => item.id === step);

  return (
    <div className="min-h-screen bg-[#f2f2f7] text-black">
      <FaultLineSplash />
      <HowToUseCard
        modelStatus={modelStatus}
        user={user}
        open={showGuide}
        mode={guideMode}
        onClose={() => setShowGuide(false)}
        onAutoOpen={() => {
          setGuideMode("onboarding");
          setShowGuide(true);
        }}
        onAuthSuccess={(u) => setUser(u)}
      />

      {/* Native iOS-style translucent top bar */}
      <header className="sticky top-0 z-30 border-b border-black/[0.06] bg-[#f2f2f7]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex shrink-0 items-center gap-2.5">
            <FaultFitLogo size={30} variant="dark" />
            <span className="font-rounded whitespace-nowrap text-[17px] font-bold tracking-[-0.02em] text-black">
              {BRAND.name}
            </span>
          </div>

          {/* Desktop sliding segmented navigation */}
          <nav
            aria-label="Primary navigation"
            className="relative hidden w-[290px] grid-cols-3 rounded-full bg-black/[0.06] p-1 md:grid"
          >
            <div
              aria-hidden="true"
              className="absolute bottom-1 top-1 w-[calc(33.333%-3px)] rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,0.08)] transition-transform duration-250 ease-[cubic-bezier(0.32,0.72,0,1)]"
              style={{
                transform: `translateX(calc(${Math.max(0, activeNavIdx) * 100}% + ${
                  4 + activeNavIdx * 1
                }px))`,
              }}
            />
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setStep(item.id)}
                className={`relative z-10 rounded-full py-1.5 text-[13px] font-semibold transition-colors ${
                  step === item.id ? "text-black" : "text-[#6e6e73] hover:text-black"
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setGuideMode("guide");
                setShowGuide(true);
              }}
              aria-label="How to use"
              title="How to use"
              className="ios-press flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#6e6e73] shadow-[0_1px_3px_rgba(0,0,0,0.06)] hover:text-black"
            >
              <HelpCircle className="h-4 w-4" />
            </button>

            {user ? (
              <button
                type="button"
                onClick={async () => {
                  await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
                  setUser(null);
                }}
                title={`Signed in as @${user.displayName}`}
                className="ios-press inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[13px] font-semibold text-black shadow-[0_1px_3px_rgba(0,0,0,0.06)]"
              >
                <User className="h-3.5 w-3.5 text-[#ff0033]" />
                <span className="max-w-[84px] truncate sm:max-w-[120px]">
                  {user.displayName}
                </span>
                <LogOut className="hidden h-3 w-3 text-[#8e8e93] sm:inline" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthTab("login");
                  setShowAuthModal(true);
                }}
                className="ios-press inline-flex h-8 items-center rounded-full bg-black px-3.5 text-[13px] font-semibold text-white"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-28 pt-5 sm:px-6 md:pb-16 md:pt-7">
        {/* Large iOS Title */}
        <div className="mb-4 flex items-baseline justify-between gap-3 px-0.5">
          <h1 className="text-[34px] font-bold leading-none tracking-[-0.03em] text-black">
            {step === "check"
              ? "Check"
              : step === "review"
                ? "Review"
                : "Progress"}
          </h1>
          {configVersion > 0 && step === "check" && (
            <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#6e6e73] shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              Rules v{configVersion}
            </span>
          )}
        </div>

        {/* Station Selector (only on Check) */}
        {step === "check" && (
          <div className="no-scrollbar -mx-4 mb-5 flex snap-x gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0 lg:grid-cols-8">
            {HYROX_STATIONS.map((station) => {
              const active = station.id === stationId;
              return (
                <button
                  key={station.id}
                  type="button"
                  onClick={() => handleSelectStation(station.id)}
                  className={`ios-press flex shrink-0 snap-start items-center gap-2 rounded-full px-4 py-2.5 text-left transition md:flex-col md:items-start md:gap-0.5 md:rounded-[16px] md:px-3.5 md:py-2.5 ${
                    active
                      ? "bg-black text-white shadow-[0_4px_14px_rgba(0,0,0,0.16)]"
                      : "bg-white text-black shadow-[0_1px_3px_rgba(0,0,0,0.04)] hover:bg-[#fafafc]"
                  }`}
                >
                  <span
                    className={`font-rounded text-[11px] font-bold tabular-nums ${
                      active ? "text-[#ff3b5c]" : "text-[#8e8e93]"
                    }`}
                  >
                    0{station.order}
                  </span>
                  <span className="whitespace-nowrap text-[14px] font-semibold leading-tight md:whitespace-normal md:text-[13px]">
                    {station.shortName}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {step === "progress" && (
          <ProgressView
            user={user}
            onOpenAuth={() => {
              setAuthTab("signup");
              setShowAuthModal(true);
            }}
          />
        )}

        {/* CHECK VIEW */}
        {step === "check" && (
          <div className="animate-slide-up grid gap-5 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <section className="ios-card p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
                  <div>
                    <h2 className="text-[24px] font-bold leading-tight tracking-[-0.025em] text-black">
                      {activeStation.name}
                    </h2>
                    <p className="mt-0.5 text-[14px] text-[#6e6e73]">
                      {activeStation.penaltySummary}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-[12px] font-semibold ${
                      isPenaltyMode
                        ? "bg-[#ff0033]/10 text-[#ff0033]"
                        : "bg-[#f2f2f7] text-[#6e6e73]"
                    }`}
                  >
                    {isPenaltyMode ? "Rep check" : "Form check"}
                  </span>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*,.mp4,.mov,.webm"
                  onChange={handleUploadVideo}
                  className="hidden"
                />

                {errorMsg && (
                  <div className="mb-4 flex items-start gap-2.5 rounded-[16px] bg-[#ff0033]/10 px-4 py-3 text-[13px] font-medium text-[#d9002b]">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {mode === "idle" ? (
                  <div className="ios-dark-card flex flex-col items-center justify-center px-6 py-12 text-center text-white sm:py-14">
                    <div className="flex h-14 w-14 items-center justify-center rounded-[18px] bg-white/10 text-white">
                      {isPenaltyMode ? (
                        <Camera className="h-7 w-7" />
                      ) : (
                        <Timer className="h-7 w-7" />
                      )}
                    </div>
                    <h3 className="mt-4 text-[20px] font-bold tracking-[-0.02em] text-white">
                      Check a set
                    </h3>
                    <p className="mt-1.5 max-w-xs text-[14px] leading-snug text-white/65">
                      {activeStation.cameraAngleTip}
                    </p>

                    <div className="mt-6 flex w-full max-w-xs flex-col gap-2.5 sm:max-w-none sm:flex-row sm:justify-center">
                      <button
                        type="button"
                        onClick={handleStartCamera}
                        disabled={modelStatus === "loading" || isAnalyzing}
                        className="ios-press inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#ff0033] px-6 text-[15px] font-semibold text-white shadow-[0_6px_20px_rgba(255,0,51,0.35)] disabled:opacity-60"
                      >
                        <Camera className="h-4 w-4" />
                        {modelStatus === "loading" ? "Loading..." : "Start Camera"}
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="ios-press inline-flex h-12 items-center justify-center gap-2 rounded-full bg-white px-6 text-[15px] font-semibold text-black"
                      >
                        <Upload className="h-4 w-4" />
                        Upload Video
                      </button>
                    </div>

                    {modelStatus === "loading" && (
                      <p className="mt-4 text-[12px] font-medium text-white/50">
                        Warming up tracker in background...
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="relative overflow-hidden rounded-[20px] bg-black">
                      <video
                        ref={videoRef}
                        src={mode === "video" ? (videoUrl ?? undefined) : undefined}
                        playsInline
                        muted
                        preload="auto"
                        controls={mode === "video" && !isTracking}
                        onError={() => {
                          if (mode !== "video" || !videoUrl) return;
                          const code = videoRef.current?.error?.code ?? null;
                          setIsTracking(false);
                          setErrorMsg(
                            "Could not load this clip on the first try. Tap Reset and upload again.",
                          );
                          reportClientError(
                            "VIDEO_DECODE_ERROR",
                            `HTMLVideoElement decode error (code ${code ?? "unknown"})`,
                            { stationId, mediaErrorCode: code },
                          );
                        }}
                        className="aspect-video w-full object-contain"
                      />
                      <canvas
                        ref={canvasRef}
                        className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                      />
                      <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-black/75 px-3 py-1 text-[12px] font-semibold text-white">
                          {liveMetrics.phaseLabel}
                        </span>
                        {wakeLockActive && (
                          <span className="rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white/85">
                            Awake
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {mode === "video" && !isTracking && (
                        <button
                          type="button"
                          onClick={handleRunVideoCheck}
                          disabled={modelStatus === "loading" || isAnalyzing}
                          className="ios-press inline-flex h-11 items-center gap-2 rounded-full bg-[#ff0033] px-5 text-[15px] font-semibold text-white shadow-[0_4px_14px_rgba(255,0,51,0.3)] disabled:opacity-60"
                        >
                          <Play className="h-4 w-4 fill-current" />
                          {modelStatus === "loading"
                            ? "Loading..."
                            : isAnalyzing
                              ? "Analyzing..."
                              : "Analyze Clip"}
                        </button>
                      )}
                      {isTracking && (
                        <button
                          type="button"
                          onClick={handleStop}
                          className="ios-press inline-flex h-11 items-center gap-2 rounded-full bg-[#ff0033] px-5 text-[15px] font-semibold text-white"
                        >
                          <Square className="h-3.5 w-3.5 fill-current" />
                          Stop &amp; Review
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSelectStation(stationId)}
                        className="ios-press inline-flex h-11 items-center gap-1.5 rounded-full bg-[#f2f2f7] px-4 text-[14px] font-semibold text-black"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reset
                      </button>
                      {mode === "video" && videoFileName && (
                        <span className="max-w-[180px] truncate text-[12px] text-[#8e8e93]">
                          {videoFileName}
                        </span>
                      )}
                    </div>

                    {/* Apple Fitness rounded stat tiles */}
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {isPenaltyMode ? (
                        <>
                          <div className="rounded-[18px] bg-[#f2f2f7] p-3.5">
                            <p className="text-[12px] font-medium text-[#6e6e73]">
                              Clean
                            </p>
                            <p className="font-rounded mt-1 text-[30px] font-bold leading-none text-[#248a3d] tabular-nums">
                              {liveMetrics.cleanReps}
                            </p>
                          </div>
                          <div className="rounded-[18px] bg-[#f2f2f7] p-3.5">
                            <p className="text-[12px] font-medium text-[#6e6e73]">
                              Flagged
                            </p>
                            <p
                              className={`font-rounded mt-1 text-[30px] font-bold leading-none tabular-nums ${
                                liveMetrics.riskReps > 0
                                  ? "text-[#ff0033]"
                                  : "text-black"
                              }`}
                            >
                              {liveMetrics.riskReps}
                            </p>
                          </div>
                        </>
                      ) : (
                        <div className="col-span-2 rounded-[18px] bg-[#f2f2f7] p-3.5">
                          <p className="text-[12px] font-medium text-[#6e6e73]">
                            Status
                          </p>
                          <p className="mt-1 text-[20px] font-bold tracking-[-0.015em] text-black">
                            {liveMetrics.phaseLabel}
                          </p>
                        </div>
                      )}
                      <div className="rounded-[18px] bg-[#f2f2f7] p-3.5">
                        <p className="text-[12px] font-medium text-[#6e6e73]">
                          {liveMetrics.primaryMetricLabel}
                        </p>
                        <p className="font-rounded mt-1 text-[30px] font-bold leading-none text-black tabular-nums">
                          {liveMetrics.primaryMetricValue}
                        </p>
                      </div>
                      <div className="rounded-[18px] bg-[#f2f2f7] p-3.5">
                        <p className="text-[12px] font-medium text-[#6e6e73]">
                          {liveMetrics.secondaryMetricLabel}
                        </p>
                        <p className="font-rounded mt-1 text-[30px] font-bold leading-none text-black tabular-nums">
                          {liveMetrics.secondaryMetricValue}
                        </p>
                      </div>
                    </div>

                    <div
                      className={`rounded-[16px] px-4 py-3 text-[14px] leading-snug transition-colors ${
                        liveMetrics.isCurrentFault
                          ? "bg-[#ff0033] font-medium text-white"
                          : "bg-[#f2f2f7] text-[#3a3a3c]"
                      }`}
                    >
                      {liveMetrics.liveCue}
                    </div>
                  </div>
                )}

                <div className="mt-5 flex items-center justify-between border-t border-[#e5e5ea] pt-3.5">
                  <button
                    type="button"
                    onClick={() => setShowGuide(true)}
                    className="ios-press text-[14px] font-medium text-[#6e6e73] hover:text-black"
                  >
                    Camera guide
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep("review")}
                    className="ios-press inline-flex items-center gap-0.5 text-[14px] font-semibold text-[#ff0033]"
                  >
                    Tips &amp; rules
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </section>
            </div>

            {/* Right Rail: iOS Grouped Checklist */}
            <aside className="lg:col-span-4">
              <section className="ios-card overflow-hidden">
                <div className="flex items-center justify-between px-5 pb-3 pt-5">
                  <h2 className="text-[17px] font-bold tracking-[-0.015em] text-black">
                    Standards
                  </h2>
                  <span className="text-[12px] font-medium text-[#8e8e93]">
                    {activeStation.distanceOrReps}
                  </span>
                </div>
                <ul className="divide-y divide-[#e5e5ea] px-5 pb-3">
                  {activeStation.checklist.map((item) => {
                    const checked = Boolean(checkedItems[item.id]);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => toggleChecklist(item.id)}
                          className="ios-press flex w-full items-start gap-3 py-3 text-left"
                        >
                          <span
                            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition ${
                              checked
                                ? "border-[#34c759] bg-[#34c759] text-white"
                                : "border-[#c7c7cc] bg-white"
                            }`}
                          >
                            {checked && <Check className="h-3 w-3 stroke-[3]" />}
                          </span>
                          <div className="min-w-0">
                            <p
                              className={`text-[14px] leading-snug ${
                                checked
                                  ? "text-[#8e8e93] line-through"
                                  : "font-medium text-black"
                              }`}
                            >
                              {item.label}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <span className="text-[12px] text-[#8e8e93]">
                                {item.penaltyRisk}
                              </span>
                              {item.autoChecked && (
                                <span className="rounded-full bg-[#f2f2f7] px-2 py-0.5 text-[10px] font-semibold text-[#6e6e73]">
                                  Auto
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </aside>
          </div>
        )}

        {/* REVIEW VIEW (no station grid — pure results focus) */}
        {step === "review" && (
          <div className="animate-slide-up space-y-5">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setStep("check")}
                className="ios-press inline-flex items-center gap-0.5 text-[15px] font-medium text-[#ff0033]"
              >
                <ChevronLeft className="h-5 w-5" />
                {activeStation.shortName}
              </button>
            </div>

            {summary ? (
              <>
                {/* Apple Fitness Dark Hero Result Card */}
                <section className="ios-dark-card p-5 text-white sm:p-6">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-medium text-white/60">
                        {activeStation.name} · {summary.durationSec}s
                      </p>
                      <h2 className="font-rounded mt-1 text-[30px] font-bold leading-tight tracking-[-0.025em] text-white sm:text-[34px]">
                        {isPenaltyMode
                          ? summary.totalReps === 0
                            ? "No reps found"
                            : `${summary.cleanReps} of ${summary.totalReps} clean`
                          : (summary.trackedFrames ?? 0) < 5
                            ? "Low tracking"
                            : `${summary.durationSec}s checked`}
                      </h2>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        {isPenaltyMode && summary.totalReps > 0 && (
                          <span
                            className={`rounded-full px-3 py-1 text-[12px] font-semibold ${
                              summary.riskReps > 0
                                ? "bg-[#ff0033] text-white"
                                : "bg-[#30d158]/20 text-[#30d158]"
                            }`}
                          >
                            {summary.riskReps > 0
                              ? summary.station === "wall-balls"
                                ? `${summary.riskReps} flagged`
                                : `+${summary.estimatedPenaltySec}s risk`
                              : "Clean set"}
                          </span>
                        )}
                        {summary.avgTempoSec && (
                          <span className="rounded-full bg-white/10 px-3 py-1 text-[12px] font-medium text-white/85 tabular-nums">
                            {summary.avgTempoSec.toFixed(1)}s/rep
                          </span>
                        )}
                      </div>
                    </div>

                    <ActivityRing
                      percent={cleanPctSummary}
                      size={104}
                      strokeWidth={11}
                      color={
                        (isPenaltyMode && summary.riskReps > 0) ||
                        (!isPenaltyMode && summary.topIssues.length > 0)
                          ? "#ff0033"
                          : "#30d158"
                      }
                      dark
                      label={
                        isPenaltyMode && summary.totalReps === 0
                          ? "0"
                          : `${cleanPctSummary}%`
                      }
                      sublabel="clean"
                    />
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
                    <p className="text-[13px] text-white/65">
                      {summary.fatigueDriftNote ??
                        summary.tempoNote ??
                        "Check your breakdown below."}
                    </p>
                    {((isPenaltyMode && summary.totalReps > 0) ||
                      (!isPenaltyMode && (summary.trackedFrames ?? 0) >= 5)) && (
                      <ShareSetCard
                        summary={summary}
                        username={user?.displayName ?? null}
                      />
                    )}
                  </div>
                </section>

                {/* Issues / Clean Card */}
                {isPenaltyMode && summary.totalReps === 0 ? (
                  <section className="ios-card p-5">
                    <div className="flex items-start gap-3">
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#ff0033]" />
                      <div>
                        <p className="text-[16px] font-semibold text-black">
                          Could not count full {activeStation.shortName} reps
                        </p>
                        <ul className="mt-2 space-y-1 text-[14px] text-[#6e6e73]">
                          <li>Step back so head to feet stay in frame.</li>
                          <li>Film from the side or 45° angle in bright light.</li>
                          <li>Record at least 1 or 2 full reps (5 to 15 seconds).</li>
                        </ul>
                        <button
                          type="button"
                          onClick={() => setStep("check")}
                          className="ios-press mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-black px-5 text-[14px] font-semibold text-white"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Try again
                        </button>
                      </div>
                    </div>
                  </section>
                ) : !isPenaltyMode && (summary.trackedFrames ?? 0) < 5 ? (
                  <section className="ios-card p-5">
                    <div className="flex items-start gap-3">
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#ff0033]" />
                      <div>
                        <p className="text-[16px] font-semibold text-black">
                          Not enough clear body tracking
                        </p>
                        <ul className="mt-2 space-y-1 text-[14px] text-[#6e6e73]">
                          <li>Keep shoulders, hips, and legs visible.</li>
                          <li>Avoid strong backlighting or people blocking you.</li>
                          <li>Record 4 to 6 seconds of movement.</li>
                        </ul>
                        <button
                          type="button"
                          onClick={() => setStep("check")}
                          className="ios-press mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-black px-5 text-[14px] font-semibold text-white"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Try again
                        </button>
                      </div>
                    </div>
                  </section>
                ) : summary.topIssues.length > 0 ? (
                  <section className="ios-card divide-y divide-[#e5e5ea] overflow-hidden">
                    {summary.topIssues.map((issue) => {
                      const tag = isPenaltyMode
                        ? `${issue.count}x`
                        : issue.count >= 40
                          ? "Most of set"
                          : issue.count >= 12
                            ? "Repeated"
                            : "Brief";
                      return (
                        <div
                          key={issue.faultCode}
                          className="flex items-start gap-3 p-4 sm:p-5"
                        >
                          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#ff0033]/10 text-[#ff0033]">
                            <AlertTriangle className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-[15px] font-semibold text-black">
                                {FAULT_LABELS[issue.faultCode] ??
                                  issue.faultCode.replace(/_/g, " ")}
                              </p>
                              <span className="shrink-0 rounded-full bg-[#ff0033]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#ff0033]">
                                {tag}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[14px] text-[#6e6e73]">
                              {issue.fix}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </section>
                ) : (
                  <section className="ios-card flex items-center gap-3 p-5">
                    <CheckCircle2 className="h-6 w-6 shrink-0 text-[#34c759]" />
                    <p className="text-[15px] font-medium text-black">
                      No major issues caught in this set.
                    </p>
                  </section>
                )}

                {/* Rep Breakdown */}
                {summary.reps.length > 0 && (
                  <section className="space-y-2">
                    <h3 className="px-1 text-[20px] font-bold tracking-[-0.02em] text-black">
                      Reps
                    </h3>
                    <div className="ios-card max-h-64 divide-y divide-[#e5e5ea] overflow-y-auto">
                      {summary.reps.map((rep) => (
                        <div
                          key={rep.repNumber}
                          className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5"
                        >
                          <div className="flex items-center gap-3">
                            <span
                              className={`font-rounded flex h-7 w-7 items-center justify-center rounded-full text-[12px] font-bold tabular-nums ${
                                rep.outcome === "clean"
                                  ? "bg-[#34c759]/12 text-[#1e8e3e]"
                                  : "bg-[#ff0033] text-white"
                              }`}
                            >
                              {rep.repNumber}
                            </span>
                            <div>
                              <p className="text-[14px] font-semibold text-black">
                                {rep.penaltyLabel}
                              </p>
                              <p className="text-[12px] text-[#8e8e93]">
                                {rep.keyMetricLabel}
                              </p>
                            </div>
                          </div>
                          {mode === "video" && (
                            <button
                              type="button"
                              onClick={() => jumpVideoTo(rep.timestampSec)}
                              className="ios-press inline-flex items-center gap-1 rounded-full bg-[#f2f2f7] px-3 py-1 text-[12px] font-semibold text-black tabular-nums"
                            >
                              <Play className="h-3 w-3 fill-current" />
                              {formatSeconds(rep.timestampSec)}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Feedback Card */}
                <section className="ios-card p-5">
                  {fbSaved ? (
                    <p className="flex items-center gap-2 text-[15px] font-medium text-[#1e8e3e]">
                      <CheckCircle2 className="h-5 w-5 text-[#34c759]" />
                      Thanks, feedback saved.
                    </p>
                  ) : (
                    <div className="space-y-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-[15px] font-semibold text-black">
                          Was this accurate?
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setFbRating("good");
                              setFbTags([]);
                            }}
                            className={`ios-press inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition ${
                              fbRating === "good"
                                ? "bg-[#34c759] text-white"
                                : "bg-[#f2f2f7] text-black"
                            }`}
                          >
                            <ThumbsUp className="h-3.5 w-3.5" />
                            Accurate
                          </button>
                          <button
                            type="button"
                            onClick={() => setFbRating("bad")}
                            className={`ios-press inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition ${
                              fbRating === "bad"
                                ? "bg-[#ff0033] text-white"
                                : "bg-[#f2f2f7] text-black"
                            }`}
                          >
                            <ThumbsDown className="h-3.5 w-3.5" />
                            Needs work
                          </button>
                        </div>
                      </div>

                      {fbRating && (
                        <div className="space-y-2.5">
                          {fbRating === "bad" && (
                            <div className="flex flex-wrap gap-1.5">
                              {[
                                "Missed fault",
                                "False alarm",
                                "Wrong cue",
                                "Hard angle",
                              ].map((tag) => {
                                const on = fbTags.includes(tag);
                                return (
                                  <button
                                    key={tag}
                                    type="button"
                                    onClick={() =>
                                      setFbTags((p) =>
                                        p.includes(tag)
                                          ? p.filter((x) => x !== tag)
                                          : [...p, tag],
                                      )
                                    }
                                    className={`ios-press rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition ${
                                      on
                                        ? "bg-black text-white"
                                        : "bg-[#f2f2f7] text-[#6e6e73]"
                                    }`}
                                  >
                                    {tag}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                          <div className="flex flex-col gap-2 sm:flex-row">
                            <input
                              type="text"
                              value={fbNote}
                              onChange={(e) => setFbNote(e.target.value)}
                              placeholder="Optional note..."
                              className="flex-1 rounded-[14px] bg-[#f2f2f7] px-4 py-2.5 text-[14px] text-black outline-none placeholder:text-[#8e8e93]"
                            />
                            <button
                              type="button"
                              disabled={fbBusy}
                              onClick={submitFeedback}
                              className="ios-press h-10 rounded-full bg-black px-5 text-[14px] font-semibold text-white disabled:opacity-50"
                            >
                              {fbBusy ? "Saving..." : "Send"}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              </>
            ) : (
              <section className="ios-card px-6 py-10 text-center">
                <p className="text-[17px] font-semibold text-black">
                  No set checked yet
                </p>
                <p className="mt-1 text-[14px] text-[#6e6e73]">
                  Record or upload a clip on Check to see your breakdown here.
                </p>
                <button
                  type="button"
                  onClick={() => setStep("check")}
                  className="ios-press mt-4 inline-flex h-10 items-center rounded-full bg-[#ff0033] px-5 text-[14px] font-semibold text-white"
                >
                  Go to Check
                </button>
              </section>
            )}

            {/* Common Mistakes & Faster Reps */}
            <div className="grid gap-5 lg:grid-cols-12">
              <section className="ios-card p-5 sm:p-6 lg:col-span-7">
                <div className="flex items-center gap-2 pb-3">
                  <Zap className="h-4 w-4 text-[#ff0033]" />
                  <h3 className="text-[18px] font-bold tracking-[-0.015em] text-black">
                    Faster {activeStation.shortName}
                  </h3>
                </div>
                <ul className="divide-y divide-[#e5e5ea] text-[14px] leading-snug text-[#3a3a3c]">
                  {activeStation.timeSavingTips.map((tip, idx) => (
                    <li key={idx} className="flex items-start gap-3 py-3">
                      <span className="font-rounded mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#f2f2f7] text-[12px] font-bold text-black">
                        {idx + 1}
                      </span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="ios-card p-5 sm:p-6 lg:col-span-5">
                <h3 className="pb-3 text-[18px] font-bold tracking-[-0.015em] text-black">
                  Common mistakes
                </h3>
                <ul className="divide-y divide-[#e5e5ea] text-[14px] leading-snug text-[#3a3a3c]">
                  {activeStation.commonMistakes.map((mistake, i) => (
                    <li key={i} className="py-3">
                      {mistake}
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            {/* Race Rules */}
            <section className="space-y-2.5">
              <h3 className="px-1 text-[20px] font-bold tracking-[-0.02em] text-black">
                Race rules
              </h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {HYROX_GENERAL_TRAPS.map((trap) => (
                  <div key={trap.id} className="ios-card p-4">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[14px] font-semibold text-black">
                        {trap.title}
                      </span>
                      <span className="shrink-0 rounded-full bg-[#ff0033]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#ff0033]">
                        {trap.penalty}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[13px] leading-snug text-[#6e6e73]">
                      {trap.detail}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* Recent Local Practice */}
            {sessions.length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <h3 className="flex items-center gap-1.5 text-[20px] font-bold tracking-[-0.02em] text-black">
                    <History className="h-4 w-4 text-[#6e6e73]" />
                    Recent sets
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setSessions([]);
                      try {
                        localStorage.removeItem(STORAGE_SESSIONS_KEY);
                      } catch {}
                    }}
                    className="ios-press inline-flex items-center gap-1 text-[13px] font-medium text-[#ff0033]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear
                  </button>
                </div>
                <div className="ios-card overflow-hidden">
                  <ul className="divide-y divide-[#e5e5ea]">
                    {sessions.map((s) => {
                      const st = HYROX_STATION_MAP[s.station];
                      const isBad =
                        (st?.analysisMode === "penalty_check" && s.totalReps === 0) ||
                        s.riskReps > 0;
                      return (
                        <li
                          key={s.id}
                          className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-[15px] font-semibold text-black">
                              {st?.shortName ?? s.station}
                            </p>
                            <p className="text-[12px] text-[#8e8e93]">
                              {s.totalReps > 0
                                ? `${s.cleanReps} clean, ${s.riskReps} flagged`
                                : `${s.durationSec}s`}
                            </p>
                          </div>
                          <span
                            className={`rounded-full px-3 py-1 text-[12px] font-semibold ${
                              isBad
                                ? "bg-[#ff0033]/12 text-[#ff0033]"
                                : "bg-[#34c759]/12 text-[#1e8e3e]"
                            }`}
                          >
                            {st?.analysisMode === "penalty_check" && s.totalReps === 0
                              ? "0 reps"
                              : s.riskReps === 0
                                ? "Clean"
                                : s.station === "wall-balls"
                                  ? `${s.riskReps} flagged`
                                  : `+${s.estimatedPenaltySec}s`}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </section>
            )}
          </div>
        )}

        <footer className="mt-12 text-center text-[12px] text-[#8e8e93]">
          <p>
            {BRAND.name} is an independent training app, not affiliated with HYROX.
          </p>
          <p className="mt-1.5">
            <Link href="/privacy" className="font-medium text-[#6e6e73] hover:text-black">
              Privacy &amp; Delete Account
            </Link>
          </p>
        </footer>
      </main>

      {/* Native iOS frosted Bottom Tab Bar (mobile only) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-black/[0.08] bg-white/82 backdrop-blur-2xl md:hidden"
        style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}
      >
        <div className="mx-auto grid max-w-md grid-cols-3 pt-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = step === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setStep(item.id)}
                className={`ios-press flex flex-col items-center gap-0.5 py-1 transition-colors ${
                  active ? "text-[#ff0033]" : "text-[#8e8e93]"
                }`}
              >
                <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.4 : 1.9} />
                <span className="text-[10px] font-semibold">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {showAuthModal && (
        <AuthModal
          initialTab={authTab}
          onClose={() => setShowAuthModal(false)}
          onSuccess={(u) => setUser(u)}
        />
      )}
    </div>
  );
}
