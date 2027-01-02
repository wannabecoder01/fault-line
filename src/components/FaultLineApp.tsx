"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  Clock,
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
  Video,
  Zap,
} from "lucide-react";
import {
  DEFAULT_COACH_THRESHOLDS,
  type CoachThresholds,
} from "@/lib/coach-thresholds";
import { AuthModal, type ClientUser } from "./AuthModal";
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
  const [showGuide, setShowGuide] = useState(false);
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
    setIsTracking(false);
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

      const stroke = isFault ? "#141413" : "#ffffff";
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
        ctx.fillStyle = isFault ? "#141413" : "#ffffff";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = isFault ? "#ffffff" : "#141413";
        ctx.stroke();
      }
    },
    [],
  );

  const persistSession = useCallback((built: HyroxSessionSummary) => {
    if (savedForRunRef.current) return;
    savedForRunRef.current = true;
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
    } finally {
      startingRef.current = false;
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

  return (
    <div className="min-h-screen bg-[#f7f7f4] text-[#141413]">
      <FaultLineSplash />
      <HowToUseCard
        modelStatus={modelStatus}
        open={showGuide}
        onClose={() => setShowGuide(false)}
        onAutoOpen={() => setShowGuide(true)}
      />
      {/* Minimal Header */}
      <header className="sticky top-0 z-30 border-b border-[#e6e4de] bg-[#f7f7f4]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-3 sm:h-15 sm:px-6">
          <div className="flex shrink-0 items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#141413] text-white sm:h-8 sm:w-8">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 13h6l2.5-5 2.5 8 2-3H21" />
              </svg>
            </div>
            <div className="flex items-center gap-2">
              <span className="whitespace-nowrap text-[14px] font-semibold tracking-tight text-[#141413] sm:text-[15px]">
                Fault Line
              </span>
              <span className="hidden rounded-sm bg-[#eceae3] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#52514c] sm:inline">
                HYROX
              </span>
            </div>
          </div>

          <div className="flex min-w-0 items-center gap-2">
            <nav
              aria-label="Navigation"
              className="flex items-center gap-0.5 rounded-lg border border-[#e6e4de] bg-white p-0.5 sm:p-1"
            >
              {(
                [
                  { id: "check", label: "Check" },
                  { id: "review", label: "Review" },
                  { id: "progress", label: "Progress" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStep(item.id)}
                  className={`whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition sm:px-2.5 sm:text-xs ${
                    step === item.id
                      ? "bg-[#141413] text-white"
                      : "text-[#686762] hover:text-[#141413]"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            {user ? (
              <button
                type="button"
                onClick={async () => {
                  await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
                  setUser(null);
                }}
                title={`Signed in as @${user.displayName} — click to sign out`}
                className="hidden h-8 items-center gap-1.5 rounded-md border border-[#d6d3cb] bg-white px-2.5 text-xs font-medium text-[#141413] hover:border-[#141413] sm:inline-flex"
              >
                <User className="h-3.5 w-3.5" />
                <span className="max-w-[90px] truncate">@{user.displayName}</span>
                <LogOut className="h-3 w-3 text-[#8d8c86]" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="hidden h-8 items-center gap-1.5 rounded-md border border-[#d6d3cb] bg-white px-3 text-xs font-medium text-[#141413] hover:border-[#141413] sm:inline-flex"
              >
                <User className="h-3.5 w-3.5" />
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-16 pt-6 sm:px-6 sm:pt-8">
        {/* Mobile Account Bar */}
        <div className="mb-3 flex items-center justify-between sm:hidden">
          {user ? (
            <button
              type="button"
              onClick={async () => {
                await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
                setUser(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#141413]"
            >
              <User className="h-3.5 w-3.5" />@{user.displayName}
              <span className="text-[#8d8c86]">· Sign out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52514c] hover:text-[#141413]"
            >
              <User className="h-3.5 w-3.5" /> Sign in to sync &amp; compete
            </button>
          )}
          {configVersion > 0 && (
            <span className="font-mono text-[10px] text-[#8d8c86]">
              Rules v{configVersion}
            </span>
          )}
        </div>

        {step === "check" && (
          <>
            {/* Compact Tagline */}
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h1 className="text-lg font-semibold tracking-tight text-[#141413] sm:text-xl">
                Train clean. Shave time. Avoid penalties.
              </h1>
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#8d8c86]">
                Step 1 of 2 · Station &amp; Check
                {configVersion > 0 ? ` · Rules v${configVersion}` : ""}
              </span>
            </div>

            {/* Clean 8-Station Selector (shown only on Check, zero dots) */}
            <div className="mt-4 grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-8">
              {HYROX_STATIONS.map((station) => {
                const active = station.id === stationId;
                return (
                  <button
                    key={station.id}
                    type="button"
                    onClick={() => handleSelectStation(station.id)}
                    className={`flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition ${
                      active
                        ? "border-[#141413] bg-[#141413] text-white"
                        : "border-[#e6e4de] bg-white text-[#2c2c29] hover:border-[#b9b7ae]"
                    }`}
                  >
                    <span
                      className={`font-mono text-[9px] font-medium tracking-[0.1em] ${
                        active ? "text-white/65" : "text-[#8d8c86]"
                      }`}
                    >
                      0{station.order}
                    </span>
                    <span className="mt-0.5 text-xs font-medium leading-tight">
                      {station.shortName}
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {step === "progress" && (
          <ProgressView user={user} onOpenAuth={() => setShowAuthModal(true)} />
        )}

        {/* STEP 1: Check (Upload / Camera + Standards checklist only) */}
        {step === "check" && (
          <div className="animate-slide-up mt-5 grid gap-5 lg:grid-cols-12">
            <div className="lg:col-span-8">
              <section className="rounded-xl border border-[#e6e4de] bg-white p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#f0efe9] pb-3.5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-[#686762]">
                        0{activeStation.order} · {activeStation.distanceOrReps}
                      </span>
                      <span className="rounded-sm border border-[#D20A2E]/20 bg-[#D20A2E]/[0.06] px-2 py-0.5 font-mono text-[10px] font-medium text-[#a80824]">
                        {activeStation.penaltySummary}
                      </span>
                    </div>
                    <h2 className="mt-1 text-2xl font-semibold tracking-tight text-[#141413]">
                      {activeStation.name}
                    </h2>
                  </div>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*,.mp4,.mov,.webm"
                  onChange={handleUploadVideo}
                  className="hidden"
                />

                {errorMsg && (
                  <div className="mt-4 rounded-lg border border-[#d6d3cb] bg-[#f7f7f4] px-4 py-3 text-xs text-[#141413]">
                    {errorMsg}
                  </div>
                )}

                {mode === "idle" ? (
                  <div className="mt-5 flex flex-col items-center justify-center rounded-lg border border-dashed border-[#d6d3cb] bg-[#fafaf8] px-6 py-12 text-center">
                    <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#e6e4de] bg-white text-[#141413]">
                      {isPenaltyMode ? (
                        <Camera className="h-5 w-5" />
                      ) : (
                        <Timer className="h-5 w-5" />
                      )}
                    </div>
                    <p className="mt-3.5 text-sm font-semibold text-[#141413]">
                      Record or upload your set
                    </p>
                    <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#686762]">
                      {activeStation.cameraAngleTip}
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleStartCamera}
                        disabled={modelStatus === "loading"}
                        className="inline-flex items-center gap-2 rounded-md bg-[#141413] px-5 py-2.5 text-xs font-medium text-white transition hover:bg-[#2a2a28] disabled:opacity-60"
                      >
                        <Camera className="h-4 w-4" />
                        {modelStatus === "loading" ? "Loading tracker..." : "Start Camera"}
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-2 rounded-md border border-[#d6d3cb] bg-white px-5 py-2.5 text-xs font-medium text-[#141413] transition hover:border-[#141413]"
                      >
                        <Upload className="h-4 w-4" />
                        Upload Video
                      </button>
                    </div>
                    {modelStatus === "loading" && (
                      <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.08em] text-[#8d8c86]">
                        Preparing movement tracker (first load only)...
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="mt-5 space-y-4">
                    <div className="relative overflow-hidden rounded-lg border border-[#e6e4de] bg-[#141413]">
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
                        <span className="rounded-sm bg-black/75 px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-white">
                          {liveMetrics.intervalState} · {liveMetrics.phaseLabel}
                        </span>
                        {wakeLockActive && (
                          <span className="rounded-sm bg-black/65 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.06em] text-white/90">
                            Screen awake
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {mode === "video" && !isTracking && (
                        <button
                          type="button"
                          onClick={handleRunVideoCheck}
                          disabled={modelStatus === "loading"}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#141413] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#2a2a28] disabled:opacity-60"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" />
                          {modelStatus === "loading" ? "Loading tracker..." : "Analyze Clip"}
                        </button>
                      )}
                      {isTracking && (
                        <button
                          type="button"
                          onClick={handleStop}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#D20A2E] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#a80824]"
                        >
                          <Square className="h-3 w-3 fill-current" />
                          Stop & Review
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleSelectStation(stationId)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#d6d3cb] bg-white px-3.5 py-2 text-xs font-medium text-[#52514c] transition hover:border-[#141413] hover:text-[#141413]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reset
                      </button>
                      {mode === "video" && videoFileName && (
                        <span className="truncate font-mono text-[11px] text-[#8d8c86]">
                          {videoFileName}
                        </span>
                      )}
                    </div>

                    {/* Clean Minimal Counters — zero dots, monochrome */}
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {isPenaltyMode ? (
                        <>
                          <div className="rounded-lg border border-[#e6e4de] bg-[#fafaf8] p-3.5">
                            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#686762]">
                              Clean Reps
                            </p>
                            <p className="mt-1 font-mono text-2xl font-semibold text-[#141413] tabular-nums">
                              {liveMetrics.cleanReps}
                            </p>
                          </div>
                          <div className="rounded-lg border border-[#e6e4de] bg-[#fafaf8] p-3.5">
                            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#686762]">
                              Penalty Risk
                            </p>
                            <p
                              className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                                liveMetrics.riskReps > 0 ? "text-[#D20A2E]" : "text-[#141413]"
                              }`}
                            >
                              {liveMetrics.riskReps}
                            </p>
                          </div>
                        </>
                      ) : (
                        <div className="col-span-2 rounded-lg border border-[#e6e4de] bg-[#fafaf8] p-3.5">
                          <p className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#686762]">
                            Focus State
                          </p>
                          <p className="mt-1 text-lg font-semibold text-[#141413]">
                            {liveMetrics.phaseLabel}
                          </p>
                        </div>
                      )}
                      <div className="rounded-lg border border-[#e6e4de] bg-[#fafaf8] p-3.5">
                        <p className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#686762]">
                          {liveMetrics.primaryMetricLabel}
                        </p>
                        <p className="mt-1 font-mono text-2xl font-semibold text-[#141413] tabular-nums">
                          {liveMetrics.primaryMetricValue}
                        </p>
                      </div>
                      <div className="rounded-lg border border-[#e6e4de] bg-[#fafaf8] p-3.5">
                        <p className="font-mono text-[10px] font-medium uppercase tracking-[0.08em] text-[#686762]">
                          {liveMetrics.secondaryMetricLabel}
                        </p>
                        <p className="mt-1 font-mono text-2xl font-semibold text-[#141413] tabular-nums">
                          {liveMetrics.secondaryMetricValue}
                        </p>
                      </div>
                    </div>

                    <div
                      className={`rounded-lg border px-4 py-2.5 text-xs leading-relaxed ${
                        liveMetrics.isCurrentFault
                          ? "border-[#D20A2E] bg-[#D20A2E] text-white"
                          : "border-[#e6e4de] bg-[#fafaf8] text-[#454440]"
                      }`}
                    >
                      <strong className="font-semibold">Cue: </strong>
                      {liveMetrics.liveCue}
                    </div>
                  </div>
                )}

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#f0efe9] pt-3.5">
                  <button
                    type="button"
                    onClick={() => setShowGuide(true)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8d8c86] transition hover:text-[#141413]"
                  >
                    How to use
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep("review")}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52514c] transition hover:text-[#141413]"
                  >
                    Tips & penalty traps
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </section>
            </div>

            {/* Right Rail: Standards checklist ONLY */}
            <aside className="lg:col-span-4">
              <section className="rounded-xl border border-[#e6e4de] bg-white p-5">
                <div className="flex items-center justify-between border-b border-[#f0efe9] pb-3">
                  <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#141413]">
                    {activeStation.shortName} Standards
                  </h2>
                  <span className="font-mono text-[10px] text-[#8d8c86]">
                    {activeStation.distanceOrReps}
                  </span>
                </div>
                <ul className="mt-3.5 space-y-3">
                  {activeStation.checklist.map((item) => {
                    const checked = Boolean(checkedItems[item.id]);
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => toggleChecklist(item.id)}
                          className="flex w-full items-start gap-2.5 text-left"
                        >
                          <span
                            className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border transition ${
                              checked
                                ? "border-[#141413] bg-[#141413] text-white"
                                : "border-[#cfccc4] bg-white"
                            }`}
                          >
                            {checked && <Check className="h-3 w-3" />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-xs leading-relaxed ${
                                checked
                                  ? "text-[#8d8c86] line-through"
                                  : "text-[#262624]"
                              }`}
                            >
                              {item.label}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <span className="rounded-sm bg-[#D20A2E]/[0.07] px-2 py-0.5 font-mono text-[10px] font-medium text-[#a80824]">
                                {item.penaltyRisk}
                              </span>
                              {item.autoChecked && (
                                <span className="rounded-sm border border-[#e6e4de] bg-white px-2 py-0.5 font-mono text-[10px] font-medium text-[#52514c]">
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

        {/* STEP 2: Review (Session Summary + How to go faster + Penalty Traps + Recent History) */}
        {step === "review" && (
          <div className="animate-slide-up mt-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep("check")}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#d6d3cb] bg-white px-3.5 py-1.5 text-xs font-medium text-[#141413] transition hover:border-[#141413]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to {activeStation.shortName} Check
              </button>
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#8d8c86]">
                {activeStation.name}
              </span>
            </div>

            {summary ? (
              <section className="space-y-5 rounded-xl border border-[#e6e4de] bg-white p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-[#686762]">
                      Session Analysis
                    </p>
                    <h2 className="mt-1 text-2xl font-semibold tracking-tight text-[#141413]">
                      {isPenaltyMode
                        ? summary.totalReps === 0
                          ? "No reps detected"
                          : `${summary.totalReps} reps · ${summary.cleanReps} clean · ${summary.riskReps} flagged`
                        : (summary.trackedFrames ?? 0) < 5
                          ? "Could not track movement clearly"
                          : `${activeStation.name} · ${summary.durationSec}s`}
                    </h2>
                  </div>
                  {((isPenaltyMode && summary.totalReps > 0) ||
                    (!isPenaltyMode && (summary.trackedFrames ?? 0) >= 5)) && (
                    <ShareSetCard
                      summary={summary}
                      username={user?.displayName ?? null}
                    />
                  )}
                </div>

                {(summary.avgTempoSec || summary.fatigueDriftNote) && (
                  <div className="flex flex-wrap gap-2 text-xs">
                    {summary.avgTempoSec && (
                      <span className="rounded-md border border-[#e6e4de] bg-[#fafaf8] px-3 py-1.5 font-mono text-[11px] text-[#141413]">
                        Tempo: {summary.avgTempoSec.toFixed(1)}s/rep
                        {summary.tempoNote ? ` · ${summary.tempoNote}` : ""}
                      </span>
                    )}
                    {summary.fatigueDriftNote && (
                      <span
                        className={`rounded-md border px-3 py-1.5 font-mono text-[11px] ${
                          summary.fatigueDriftNote.startsWith("Fatigue drift")
                            ? "border-[#D20A2E]/25 bg-[#D20A2E]/[0.05] text-[#a80824]"
                            : "border-[#e6e4de] bg-[#fafaf8] text-[#52514c]"
                        }`}
                      >
                        {summary.fatigueDriftNote}
                      </span>
                    )}
                  </div>
                )}

                {isPenaltyMode && summary.totalReps === 0 ? (
                  <div className="space-y-3 rounded-lg border border-[#D20A2E]/35 bg-[#D20A2E]/[0.05] p-4 text-xs text-[#141413]">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D20A2E]" />
                      <div>
                        <p className="font-semibold">
                          Could not count any full {activeStation.shortName} reps in this clip.
                        </p>
                        <p className="mt-1 text-[#454440]">
                          Don&apos;t treat this as a clean set. Quick fixes before you re-try:
                        </p>
                        <ul className="mt-2 list-disc space-y-1 pl-4 text-[#3d3c38]">
                          <li>Step back so your full body (head to feet) stays inside the frame.</li>
                          <li>Film from the side or 45° angle in bright lighting.</li>
                          <li>Record at least 1–2 full reps from start to stand-up (5–15 seconds).</li>
                        </ul>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStep("check")}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#141413] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#2a2a28]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Try another clip
                    </button>
                  </div>
                ) : !isPenaltyMode && (summary.trackedFrames ?? 0) < 5 ? (
                  <div className="space-y-3 rounded-lg border border-[#D20A2E]/35 bg-[#D20A2E]/[0.05] p-4 text-xs text-[#141413]">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D20A2E]" />
                      <div>
                        <p className="font-semibold">
                          Not enough clear body tracking to judge this {activeStation.shortName} set.
                        </p>
                        <ul className="mt-2 list-disc space-y-1 pl-4 text-[#3d3c38]">
                          <li>Keep your shoulders, hips, and legs clearly visible on screen.</li>
                          <li>Avoid dark backlighting or people walking directly in front of the camera.</li>
                          <li>Record at least 4–6 seconds of continuous movement.</li>
                        </ul>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setStep("check")}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#141413] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#2a2a28]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Try another clip
                    </button>
                  </div>
                ) : summary.topIssues.length > 0 ? (
                  <div className="space-y-2">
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
                          className="flex items-start gap-2.5 rounded-lg border border-[#D20A2E]/25 bg-[#D20A2E]/[0.04] px-4 py-3 text-xs text-[#141413]"
                        >
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D20A2E]" />
                          <div>
                            <span className="font-semibold">
                              {FAULT_LABELS[issue.faultCode] ??
                                issue.faultCode.replace(/_/g, " ")}{" "}
                              ({tag}):
                            </span>{" "}
                            {issue.fix}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 rounded-lg border border-[#e6e4de] bg-[#fafaf8] px-4 py-3 text-xs font-medium text-[#141413]">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#141413]" />
                    Good set — no major issues caught. Check the common mistakes below to stay sharp.
                  </div>
                )}

                {/* Always show common mistakes to stay critical & helpful */}
                <div className="rounded-lg border border-[#f0efe9] bg-[#fafaf8] p-4">
                  <p className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-[#686762]">
                    Also watch out for on {activeStation.shortName}
                  </p>
                  <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-[#3d3c38]">
                    {activeStation.commonMistakes.map((mistake, i) => (
                      <li key={i} className="flex items-start gap-2">
                        <span className="mt-0.5 font-mono text-[10px] text-[#686762]">
                          {i + 1}.
                        </span>
                        <span>{mistake}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {summary.reps.length > 0 && (
                  <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                    {summary.reps.map((rep) => (
                      <div
                        key={rep.repNumber}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#f0efe9] bg-[#fafaf8] px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono font-medium text-[#141413]">
                            #{rep.repNumber}
                          </span>
                          <span
                            className={`rounded-sm px-2 py-0.5 font-mono text-[10px] font-medium ${
                              rep.outcome === "clean"
                                ? "bg-[#f1f0ec] text-[#454440]"
                                : "bg-[#D20A2E] text-white"
                            }`}
                          >
                            {rep.penaltyLabel}
                          </span>
                          <span className="text-[#52514c]">{rep.keyMetricLabel}</span>
                        </div>
                        {mode === "video" && (
                          <button
                            type="button"
                            onClick={() => jumpVideoTo(rep.timestampSec)}
                            className="inline-flex items-center gap-1 font-mono text-[11px] text-[#141413] hover:underline"
                          >
                            <Clock className="h-3 w-3" />
                            {formatSeconds(rep.timestampSec)}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Minimal Feedback */}
                <div className="border-t border-[#f0efe9] pt-4">
                  {fbSaved ? (
                    <p className="flex items-center gap-2 text-xs font-medium text-[#141413]">
                      <Check className="h-4 w-4" />
                      Feedback saved.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs font-medium text-[#141413]">
                          Helpful analysis?
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setFbRating("good");
                              setFbTags([]);
                            }}
                            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3.5 text-xs font-medium transition ${
                              fbRating === "good"
                                ? "border-[#141413] bg-[#141413] text-white"
                                : "border-[#d6d3cb] bg-white hover:border-[#141413]"
                            }`}
                          >
                            <ThumbsUp className="h-3.5 w-3.5" />
                            Good
                          </button>
                          <button
                            type="button"
                            onClick={() => setFbRating("bad")}
                            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3.5 text-xs font-medium transition ${
                              fbRating === "bad"
                                ? "border-[#D20A2E] bg-[#D20A2E] text-white"
                                : "border-[#d6d3cb] bg-white hover:border-[#D20A2E] hover:text-[#D20A2E]"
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
                              {["Missed fault", "False alarm", "Wrong cue", "Hard angle"].map((tag) => {
                                const on = fbTags.includes(tag);
                                return (
                                  <button
                                    key={tag}
                                    type="button"
                                    onClick={() =>
                                      setFbTags((p) =>
                                        p.includes(tag) ? p.filter((x) => x !== tag) : [...p, tag],
                                      )
                                    }
                                    className={`rounded-sm border px-3 py-1 text-[11px] font-medium transition ${
                                      on
                                        ? "border-[#141413] bg-[#141413] text-white"
                                        : "border-[#d6d3cb] bg-[#fafaf8] text-[#52514c]"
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
                              className="flex-1 rounded-md border border-[#d6d3cb] bg-[#fafaf8] px-3.5 py-2 text-xs outline-none focus:border-[#141413]"
                            />
                            <button
                              type="button"
                              disabled={fbBusy}
                              onClick={submitFeedback}
                              className="rounded-md bg-[#141413] px-5 py-2 text-xs font-medium text-white transition hover:bg-[#2a2a28] disabled:opacity-60"
                            >
                              {fbBusy ? "Saving..." : "Submit"}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </section>
            ) : (
              <section className="rounded-xl border border-dashed border-[#d6d3cb] bg-white px-6 py-8 text-center">
                <p className="text-sm font-semibold text-[#141413]">
                  No session recorded yet
                </p>
                <p className="mt-1 text-xs text-[#686762]">
                  Run a camera or video check first to see your rep breakdown here, or review the race tips below.
                </p>
              </section>
            )}

            <div className="grid gap-5 lg:grid-cols-12">
              {/* How to go faster */}
              <section className="rounded-xl border border-[#e6e4de] bg-white p-5 sm:p-6 lg:col-span-7">
                <div className="flex items-center gap-2 border-b border-[#f0efe9] pb-3">
                  <Zap className="h-4 w-4 text-[#141413]" />
                  <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#141413]">
                    How to go faster · {activeStation.shortName}
                  </h2>
                </div>
                <ul className="mt-4 space-y-3 text-sm leading-relaxed text-[#3d3c38]">
                  {activeStation.timeSavingTips.map((tip, idx) => (
                    <li key={idx} className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-sm bg-[#141413] font-mono text-[10px] font-medium text-white">
                        {idx + 1}
                      </span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </section>

              {/* Recent Practice */}
              <section className="rounded-xl border border-[#e6e4de] bg-white p-5 sm:p-6 lg:col-span-5">
                <div className="flex items-center justify-between border-b border-[#f0efe9] pb-3">
                  <div className="flex items-center gap-2">
                    <History className="h-4 w-4 text-[#141413]" />
                    <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#141413]">
                      Recent Practice
                    </h2>
                  </div>
                  {sessions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSessions([]);
                        try {
                          localStorage.removeItem(STORAGE_SESSIONS_KEY);
                        } catch {}
                      }}
                      className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-[#686762] hover:text-[#141413]"
                    >
                      <Trash2 className="h-3 w-3" />
                      Clear
                    </button>
                  )}
                </div>
                {sessions.length === 0 ? (
                  <p className="mt-4 text-xs leading-relaxed text-[#8d8c86]">
                    Your completed practice sets appear here.
                  </p>
                ) : (
                  <ul className="mt-2 divide-y divide-[#f0efe9]">
                    {sessions.map((s) => (
                      <li
                        key={s.id}
                        className="flex items-center justify-between py-2.5 text-xs"
                      >
                        <div className="min-w-0 pr-3">
                          <p className="truncate font-medium text-[#141413]">
                            {HYROX_STATION_MAP[s.station]?.shortName ?? s.station}
                          </p>
                          <p className="font-mono text-[10px] text-[#8d8c86]">
                            <Video className="mr-1 inline h-2.5 w-2.5" />
                            {s.totalReps > 0
                              ? `${s.cleanReps} clean · ${s.riskReps} flagged`
                              : `${s.durationSec}s`}
                          </p>
                        </div>
                        <span
                          className={`rounded-sm px-2 py-0.5 font-mono text-[10px] font-medium ${
                            HYROX_STATION_MAP[s.station]?.analysisMode === "penalty_check" &&
                            s.totalReps === 0
                              ? "bg-[#D20A2E]/10 text-[#a80824]"
                              : s.riskReps === 0
                                ? "bg-[#f1f0ec] text-[#454440]"
                                : "bg-[#D20A2E] text-white"
                          }`}
                        >
                          {HYROX_STATION_MAP[s.station]?.analysisMode === "penalty_check" &&
                          s.totalReps === 0
                            ? "0 reps"
                            : s.riskReps === 0
                              ? HYROX_STATION_MAP[s.station]?.analysisMode === "penalty_check"
                                ? "Clean"
                                : "Checked"
                              : s.station === "wall-balls"
                                ? `${s.riskReps} check`
                                : `+${s.estimatedPenaltySec}s`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {/* Race-Day Penalty Traps — shown AFTER analysis */}
            <section className="rounded-xl border border-[#e6e4de] bg-white p-5 sm:p-6">
              <h2 className="border-b border-[#f0efe9] pb-3 text-xs font-semibold uppercase tracking-[0.08em] text-[#141413]">
                Race-Day Penalty Traps to Avoid
              </h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {HYROX_GENERAL_TRAPS.map((trap) => (
                  <div
                    key={trap.id}
                    className="rounded-lg border border-[#f0efe9] bg-[#fafaf8] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-[#141413]">
                        {trap.title}
                      </span>
                      <span className="shrink-0 rounded-sm border border-[#D20A2E]/25 bg-[#D20A2E]/[0.06] px-2 py-0.5 font-mono text-[10px] font-medium text-[#a80824]">
                        {trap.penalty}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-[#686762]">
                      {trap.detail}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        <footer className="mt-12 border-t border-[#e6e4de] pt-5 text-center text-[11px] text-[#8d8c86]">
          <span>
            Fault Line is an independent HYROX training companion, not affiliated with or an official judge for HYROX.
          </span>
          <span className="mx-2">·</span>
          <Link href="/privacy" className="underline underline-offset-2 hover:text-[#141413]">
            Privacy &amp; Delete Account
          </Link>
        </footer>
      </main>

      {showAuthModal && (
        <AuthModal
          onClose={() => setShowAuthModal(false)}
          onSuccess={(u) => setUser(u)}
        />
      )}
    </div>
  );
}
