/**
 * Pure TypeScript BlazePose analyzer covering ALL 8 HYROX stations.
 * Uses simple, everyday gym language and critical fault detection calibrated
 * from real iPhone test sessions across all 8 stations.
 */

import {
  DEFAULT_COACH_THRESHOLDS,
  type CoachThresholds,
} from "./coach-thresholds";
import {
  HYROX_STATION_MAP,
  type HyroxStationId,
} from "./hyrox-rules";

export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export type IntervalState = "IDLE" | "ACTIVE_SET" | "REST";
export type RepOutcome = "clean" | "risk";

export interface HyroxRepEvent {
  repNumber: number;
  timestampSec: number;
  outcome: RepOutcome;
  penaltyLabel: string;
  faultCode: string | null;
  message: string;
  keyMetricLabel: string;
  repDurationSec?: number;
  depthMetric?: number;
}

export interface LiveFrameMetrics {
  intervalState: IntervalState;
  phaseLabel: string;
  totalReps: number;
  cleanReps: number;
  riskReps: number;
  estimatedPenaltySec: number;
  primaryMetricLabel: string;
  primaryMetricValue: string;
  secondaryMetricLabel: string;
  secondaryMetricValue: string;
  isCurrentFault: boolean;
  liveCue: string;
}

export interface HyroxSessionSummary {
  id: string;
  station: HyroxStationId;
  createdAt: string;
  source: "camera" | "video";
  durationSec: number;
  totalReps: number;
  cleanReps: number;
  riskReps: number;
  estimatedPenaltySec: number;
  reps: HyroxRepEvent[];
  topIssues: Array<{ faultCode: string; count: number; fix: string }>;
  efficiencyTips: string[];
  trackedFrames?: number;
  avgTempoSec?: number | null;
  tempoNote?: string | null;
  fatigueDriftNote?: string | null;
}

export const FAULT_LABELS: Record<string, string> = {
  shallow_squat: "Not squatting low enough",
  low_throw: "Short throw (arms not straight up)",
  chest_drop_squat: "Chest leaning forward",
  knee_not_low: "Back knee too high",
  torso_collapse: "Chest leaning forward",
  incomplete_lockout: "Not standing tall between steps",
  incomplete_drop: "Chest not low enough on floor",
  staggered_feet: "Uneven foot landing",
  over_hinge: "Bending too far forward",
  arm_dominant_ski: "Pulling mostly with arms",
  tricep_push_ski: "Hands pushing behind legs (straight knees)",
  upright_push: "Standing too upright on sled",
  high_hip_push: "Hips too high / flat collapse",
  back_collapse_pull: "Back rounding / hunching forward",
  stationary_arm_pull: "Staying in one spot (arms only)",
  excess_layback: "Leaning too far back",
  too_upright_row: "Not leaning back slightly at finish",
  carry_sway: "Leaning or swaying while walking",
};

export const SKELETON_CONNECTIONS: Array<[number, number]> = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
];

export const KEY_LANDMARK_INDICES = [
  0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28,
];

function isVisible(
  lm: NormalizedLandmark | undefined,
  minVis: number = DEFAULT_COACH_THRESHOLDS.minVisibility,
): boolean {
  if (!lm) return false;
  return (lm.visibility ?? 1) >= minVis;
}

export function selectPrimaryPerson(
  poses: NormalizedLandmark[][],
): NormalizedLandmark[] | null {
  if (!poses || poses.length === 0) return null;
  if (poses.length === 1) return poses[0];

  let bestPose = poses[0];
  let bestArea = -1;

  for (const pose of poses) {
    let minX = 1;
    let maxX = 0;
    let minY = 1;
    let maxY = 0;
    let validCount = 0;

    for (const idx of [11, 12, 23, 24, 25, 26, 27, 28]) {
      const lm = pose[idx];
      if (!isVisible(lm, 0.25)) continue;
      minX = Math.min(minX, lm.x);
      maxX = Math.max(maxX, lm.x);
      minY = Math.min(minY, lm.y);
      maxY = Math.max(maxY, lm.y);
      validCount += 1;
    }

    if (validCount < 3) continue;
    const area = Math.max(0, maxX - minX) * Math.max(0, maxY - minY);
    if (area > bestArea) {
      bestArea = area;
      bestPose = pose;
    }
  }
  return bestPose;
}

export function smoothLandmarks(
  prev: NormalizedLandmark[] | null,
  next: NormalizedLandmark[],
  alpha: number = DEFAULT_COACH_THRESHOLDS.emaAlpha,
): NormalizedLandmark[] {
  if (!prev || prev.length !== next.length) {
    return next.map((lm) => ({ ...lm }));
  }
  return next.map((lm, i) => ({
    x: prev[i].x * (1 - alpha) + lm.x * alpha,
    y: prev[i].y * (1 - alpha) + lm.y * alpha,
    z: prev[i].z * (1 - alpha) + lm.z * alpha,
    visibility: lm.visibility ?? prev[i].visibility,
  }));
}

export function angleDeg(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  c: NormalizedLandmark,
): number {
  const abx = a.x - b.x;
  const aby = a.y - b.y;
  const cbx = c.x - b.x;
  const cby = c.y - b.y;
  const dot = abx * cbx + aby * cby;
  const mag = Math.hypot(abx, aby) * Math.hypot(cbx, cby);
  if (mag < 1e-6) return 180;
  const cos = Math.max(-1, Math.min(1, dot / mag));
  return (Math.acos(cos) * 180) / Math.PI;
}

function torsoLeanFromVertical(
  shoulder: NormalizedLandmark,
  hip: NormalizedLandmark,
): number {
  const dx = Math.abs(shoulder.x - hip.x);
  const dy = Math.abs(hip.y - shoulder.y);
  if (dy < 1e-5) return 90;
  return (Math.atan2(dx, dy) * 180) / Math.PI;
}

function midpoint(a: NormalizedLandmark, b: NormalizedLandmark): NormalizedLandmark {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    z: (a.z + b.z) / 2,
    visibility: Math.min(a.visibility ?? 1, b.visibility ?? 1),
  };
}

function pickBestSide(pose: NormalizedLandmark[]) {
  const leftScore =
    (pose[11]?.visibility ?? 0) +
    (pose[23]?.visibility ?? 0) +
    (pose[25]?.visibility ?? 0) +
    (pose[27]?.visibility ?? 0);
  const rightScore =
    (pose[12]?.visibility ?? 0) +
    (pose[24]?.visibility ?? 0) +
    (pose[26]?.visibility ?? 0) +
    (pose[28]?.visibility ?? 0);

  if (leftScore >= rightScore) {
    return {
      shoulder: pose[11],
      elbow: pose[13],
      wrist: pose[15],
      hip: pose[23],
      knee: pose[25],
      ankle: pose[27],
      otherKnee: pose[26],
      otherAnkle: pose[28],
    };
  }
  return {
    shoulder: pose[12],
    elbow: pose[14],
    wrist: pose[16],
    hip: pose[24],
    knee: pose[26],
    ankle: pose[28],
    otherKnee: pose[25],
    otherAnkle: pose[27],
  };
}

export class HyroxSessionAnalyzer {
  station: HyroxStationId;
  reps: HyroxRepEvent[] = [];
  private thresholds: CoachThresholds;

  private smoothed: NormalizedLandmark[] | null = null;
  private prevHipY: number | null = null;
  private lastFrameTimeSec: number | null = null;
  private intervalState: IntervalState = "IDLE";
  private lastMotionTime = 0;

  // Penalty-check rep trackers
  private inRepBottom = false;
  private repStartTime = 0;
  private standingHipYBaseline: number | null = null;
  private lastHipY = 0;
  private lastHipDropRatio = 0;
  private lastKneeAngle: number | null = null;
  private lastTimestampSec = 0;
  private maxHipDropRatioInRep = 0;
  private minHipKneeDeltaInRep = -1;
  private minBottomKneeAngle = 180;
  private maxKneeAngleBetweenReps = 0;
  private maxOverheadWristMargin = -1;
  private maxTorsoLeanInRep = 0;
  private maxFloorGapRatio = 999;
  private minShoulderHeightRatio = 999;
  private maxStaggerRatioInRep = 0;
  private standingTorsoBaseline: number | null = null;

  // Efficiency & pacing trackers
  private leanSamples: number[] = [];
  private hipXMin = 1;
  private hipXMax = 0;
  private firstActiveTime: number | null = null;
  private cycleTimestamps: number[] = [];
  private inStrokeDown = false;
  private totalActiveFrames = 0;
  private trackedFrames = 0;
  private efficiencyWarnings = new Map<string, { count: number; fix: string }>();

  private lastCue = "Step back so your whole body fits in the frame.";
  private lastPhase = "Waiting";

  constructor(station: HyroxStationId, thresholds?: CoachThresholds) {
    this.station = station;
    this.thresholds = thresholds ?? DEFAULT_COACH_THRESHOLDS;
  }

  setThresholds(next: CoachThresholds) {
    this.thresholds = next;
  }

  getSmoothedLandmarks(): NormalizedLandmark[] | null {
    return this.smoothed;
  }

  reset(nextStation?: HyroxStationId) {
    if (nextStation) this.station = nextStation;
    this.reps = [];
    this.smoothed = null;
    this.prevHipY = null;
    this.lastFrameTimeSec = null;
    this.intervalState = "IDLE";
    this.lastMotionTime = 0;
    this.inRepBottom = false;
    this.repStartTime = 0;
    this.standingHipYBaseline = null;
    this.lastHipY = 0;
    this.lastHipDropRatio = 0;
    this.lastKneeAngle = null;
    this.lastTimestampSec = 0;
    this.standingTorsoBaseline = null;
    this.leanSamples = [];
    this.hipXMin = 1;
    this.hipXMax = 0;
    this.firstActiveTime = null;
    this.cycleTimestamps = [];
    this.inStrokeDown = false;
    this.totalActiveFrames = 0;
    this.trackedFrames = 0;
    this.efficiencyWarnings.clear();
    this.resetRepTrackers();
    this.lastCue = HYROX_STATION_MAP[this.station].cameraAngleTip;
    this.lastPhase = "Waiting";
  }

  private resetRepTrackers() {
    this.maxHipDropRatioInRep = 0;
    this.minHipKneeDeltaInRep = -1;
    this.minBottomKneeAngle = 180;
    this.maxOverheadWristMargin = -1;
    this.maxTorsoLeanInRep = 0;
    this.maxFloorGapRatio = 999;
    this.minShoulderHeightRatio = 999;
    this.maxStaggerRatioInRep = 0;
  }

  private flagEfficiencyIssue(code: string, fix: string) {
    const existing = this.efficiencyWarnings.get(code);
    if (existing) {
      existing.count += 1;
    } else {
      this.efficiencyWarnings.set(code, { count: 1, fix });
    }
  }

  private computeCadencePerMin(nowSec: number): number {
    const recent = this.cycleTimestamps.filter((t) => nowSec - t <= 20);
    if (recent.length < 2) return 0;
    const span = recent[recent.length - 1] - recent[0];
    if (span < 1) return 0;
    return Math.round(((recent.length - 1) / span) * 60);
  }

  processFrame(rawPose: NormalizedLandmark[], timestampSec: number): LiveFrameMetrics {
    // Frame-rate-independent EMA smoothing so 15 FPS video pacing (or laggy phone dips)
    // keeps the exact same real-time responsiveness as 30 FPS instead of lagging rep peaks.
    let dt =
      this.lastFrameTimeSec !== null ? timestampSec - this.lastFrameTimeSec : 1 / 30;
    if (dt < -0.05) {
      // Video seeked backward — reset temporal motion trackers.
      this.prevHipY = null;
      dt = 1 / 30;
    } else if (dt <= 0 || dt > 0.5) {
      dt = 1 / 30;
    }
    this.lastFrameTimeSec = timestampSec;
    const baseAlpha = this.thresholds.emaAlpha;
    const effectiveAlpha =
      1 - Math.pow(1 - baseAlpha, Math.min(3.5, Math.max(0.5, dt * 30)));

    this.smoothed = smoothLandmarks(this.smoothed, rawPose, effectiveAlpha);
    const pose = this.smoothed;
    const side = pickBestSide(pose);

    if (!isVisible(side.shoulder, 0.25) || !isVisible(side.hip, 0.25)) {
      return this.buildMetrics(
        "Step back",
        "Frame",
        "Need body",
        "Pace",
        "—",
        false,
        "Step back a bit so your shoulders, hips, and legs are clearly in view.",
      );
    }

    const midShoulder =
      isVisible(pose[11], 0.25) && isVisible(pose[12], 0.25)
        ? midpoint(pose[11], pose[12])
        : side.shoulder;
    this.trackedFrames += 1;
    const midHip =
      isVisible(pose[23], 0.25) && isVisible(pose[24], 0.25)
        ? midpoint(pose[23], pose[24])
        : side.hip;

    const torsoLen = Math.max(0.08, Math.hypot(midShoulder.x - midHip.x, midShoulder.y - midHip.y));
    const currentKneeAngle =
      isVisible(side.knee, 0.25) && isVisible(side.ankle, 0.25)
        ? angleDeg(side.hip, side.knee, side.ankle)
        : null;
    const currentElbowAngle =
      isVisible(side.elbow, 0.25) && isVisible(side.wrist, 0.25)
        ? angleDeg(side.shoulder, side.elbow, side.wrist)
        : null;
    const hipKneeDelta = isVisible(side.knee, 0.25) ? midHip.y - side.knee.y : -0.2;
    const torsoLeanDeg = torsoLeanFromVertical(midShoulder, midHip);
    const wristOverheadMargin = isVisible(side.wrist, 0.25)
      ? midShoulder.y - side.wrist.y
      : null;
    const ankleStaggerRatio =
      isVisible(pose[27], 0.25) && isVisible(pose[28], 0.25)
        ? Math.abs(pose[27].x - pose[28].x) / torsoLen
        : null;

    if (this.prevHipY !== null) {
      const motion = Math.abs(midHip.y - this.prevHipY);
      if (motion > 0.0045) {
        this.intervalState = "ACTIVE_SET";
        this.lastMotionTime = timestampSec;
        if (this.firstActiveTime === null) this.firstActiveTime = timestampSec;
      } else if (
        this.intervalState === "ACTIVE_SET" &&
        timestampSec - this.lastMotionTime > this.thresholds.restSilenceSec
      ) {
        this.intervalState = "REST";
      }
    }
    this.prevHipY = midHip.y;

    if (this.intervalState === "ACTIVE_SET") {
      this.totalActiveFrames += 1;
      this.hipXMin = Math.min(this.hipXMin, midHip.x);
      this.hipXMax = Math.max(this.hipXMax, midHip.x);
    }

    let liveFault = false;
    let phaseLabel = this.lastPhase;
    let pLabel = "Metric";
    let pVal = "—";
    let sLabel = "Speed";
    let sVal = "—";

    if (this.station === "wall-balls") {
      const cfg = this.thresholds.wallBalls;
      pLabel = "Knee bend";
      pVal = currentKneeAngle ? `${Math.round(currentKneeAngle)}°` : "—";
      sLabel = "No-reps";
      sVal = `${this.reps.filter((r) => r.outcome === "risk").length}`;

      this.lastHipY = midHip.y;
      this.lastKneeAngle = currentKneeAngle;
      this.lastTimestampSec = timestampSec;

      // Track the athlete's upright standing hip height smoothly across the clip.
      // Ignore frames where wrists are overhead (mid-throw jump) so jump peaks never
      // pull the baseline up and distort squat depth or exit thresholds.
      const likelyThrowingOrJumping =
        wristOverheadMargin !== null && wristOverheadMargin > 0.05;
      if (this.standingHipYBaseline === null) {
        if (currentKneeAngle === null || currentKneeAngle >= 134) {
          this.standingHipYBaseline = midHip.y;
        }
      } else if (
        midHip.y < this.standingHipYBaseline &&
        !likelyThrowingOrJumping &&
        (currentKneeAngle === null || currentKneeAngle >= 140)
      ) {
        this.standingHipYBaseline = this.standingHipYBaseline * 0.75 + midHip.y * 0.25;
      }
      const hipDropRatio =
        this.standingHipYBaseline !== null
          ? Math.max(0, (midHip.y - this.standingHipYBaseline) / torsoLen)
          : 0;
      this.lastHipDropRatio = hipDropRatio;

      const roseFromBottom =
        this.inRepBottom &&
        ((currentKneeAngle !== null &&
          this.minBottomKneeAngle <= 122 &&
          currentKneeAngle - this.minBottomKneeAngle >= 28 &&
          hipDropRatio <= 0.22) ||
          (this.maxHipDropRatioInRep >= 0.22 &&
            hipDropRatio <= this.maxHipDropRatioInRep * 0.45));

      const isStandingClear =
        (currentKneeAngle !== null && currentKneeAngle >= cfg.minStandKneeAngleDeg - 6) ||
        (this.standingHipYBaseline !== null &&
          hipDropRatio <= 0.14 &&
          (currentKneeAngle === null || currentKneeAngle >= 136)) ||
        roseFromBottom;

      const isDescending =
        !isStandingClear &&
        ((currentKneeAngle !== null && currentKneeAngle < 138) ||
          hipDropRatio >= 0.22 ||
          (currentKneeAngle === null && hipKneeDelta > -0.08));

      if (wristOverheadMargin !== null) {
        this.maxOverheadWristMargin = Math.max(this.maxOverheadWristMargin, wristOverheadMargin);
      }

      if (isDescending) {
        if (!this.inRepBottom) {
          this.inRepBottom = true;
          this.repStartTime = timestampSec;
          this.maxHipDropRatioInRep = hipDropRatio;
          this.minHipKneeDeltaInRep = hipKneeDelta;
          this.minBottomKneeAngle = currentKneeAngle ?? 180;
          this.maxTorsoLeanInRep = torsoLeanDeg;
        } else {
          this.maxHipDropRatioInRep = Math.max(this.maxHipDropRatioInRep, hipDropRatio);
          this.minHipKneeDeltaInRep = Math.max(this.minHipKneeDeltaInRep, hipKneeDelta);
          this.maxTorsoLeanInRep = Math.max(this.maxTorsoLeanInRep, torsoLeanDeg);
          if (currentKneeAngle !== null) {
            this.minBottomKneeAngle = Math.min(this.minBottomKneeAngle, currentKneeAngle);
          }
        }
        const liveDepthOk =
          hipKneeDelta >= cfg.squatDepthMargin ||
          (currentKneeAngle !== null && currentKneeAngle <= cfg.maxBottomKneeAngleDeg) ||
          hipDropRatio >= cfg.minHipDropTorsoRatio;
        phaseLabel = liveDepthOk ? "Depth looks good" : "Squat smoothly";
        liveFault = !liveDepthOk && this.maxTorsoLeanInRep > cfg.maxTorsoLeanDeg;
      } else if (this.inRepBottom && isStandingClear) {
        if (timestampSec - this.repStartTime >= cfg.minRepDurationSec) {
          this.commitWallBallRep(timestampSec, cfg);
        }
        this.inRepBottom = false;
        this.resetRepTrackers();
      } else {
        phaseLabel = this.intervalState === "ACTIVE_SET" ? "Throw / Catch" : "Ready";
      }
    } else if (this.station === "sandbag-lunges") {
      const cfg = this.thresholds.sandbagLunges;
      pLabel = "Back lean";
      pVal = `${Math.round(torsoLeanDeg)}°`;
      sLabel = "Penalty";
      sVal = `+${this.getEstimatedPenaltySec()}s`;

      const bottomAnkleY = Math.max(pose[27]?.y ?? side.ankle.y, pose[28]?.y ?? side.ankle.y);
      const lowerKneeY = Math.max(side.knee.y, side.otherKnee.y);
      const floorGapRatio = Math.max(0, (bottomAnkleY - lowerKneeY) / torsoLen);
      const inLunge =
        (currentKneeAngle !== null && currentKneeAngle <= cfg.maxLungeKneeAngleDeg) ||
        floorGapRatio < 0.72;

      if (!inLunge && currentKneeAngle !== null) {
        this.maxKneeAngleBetweenReps = Math.max(this.maxKneeAngleBetweenReps, currentKneeAngle);
      }

      if (inLunge) {
        if (!this.inRepBottom) {
          this.inRepBottom = true;
          this.repStartTime = timestampSec;
          this.maxFloorGapRatio = floorGapRatio;
          this.maxTorsoLeanInRep = torsoLeanDeg;
          this.minBottomKneeAngle = currentKneeAngle ?? 180;
        } else {
          this.maxFloorGapRatio = Math.min(this.maxFloorGapRatio, floorGapRatio);
          this.maxTorsoLeanInRep = Math.max(this.maxTorsoLeanInRep, torsoLeanDeg);
          if (currentKneeAngle !== null) {
            this.minBottomKneeAngle = Math.min(this.minBottomKneeAngle, currentKneeAngle);
          }
        }
        phaseLabel =
          this.maxFloorGapRatio <= cfg.maxFloorGapRatio ? "Knee low OK" : "Lower back knee";
        liveFault =
          this.maxTorsoLeanInRep > cfg.maxTorsoLeanDeg ||
          floorGapRatio > cfg.maxFloorGapRatio;
      } else if (
        this.inRepBottom &&
        (currentKneeAngle === null || currentKneeAngle >= cfg.minExtensionAngleDeg - 10)
      ) {
        if (timestampSec - this.repStartTime >= cfg.minRepDurationSec) {
          let faultCode: string | null = null;
          let message = "Good step. Keep standing tall between every lunge.";
          const missedStandTall =
            this.reps.length > 0 &&
            this.maxKneeAngleBetweenReps > 0 &&
            this.maxKneeAngleBetweenReps < cfg.minExtensionAngleDeg;

          if (this.maxFloorGapRatio > cfg.maxFloorGapRatio) {
            faultCode = "knee_not_low";
            message = "Touch your back knee all the way to the floor to avoid +15s.";
          } else if (this.maxTorsoLeanInRep > cfg.maxTorsoLeanDeg) {
            faultCode = "torso_collapse";
            message = "Keep your chest up. Don't fold forward over your front leg.";
          } else if (missedStandTall) {
            faultCode = "incomplete_lockout";
            message = "Stand all the way tall before taking your next step.";
          }

          const outcome: RepOutcome = faultCode ? "risk" : "clean";
          this.reps.push({
            repNumber: this.reps.length + 1,
            timestampSec,
            outcome,
            penaltyLabel: outcome === "clean" ? "Clean" : "+15s Risk",
            faultCode,
            message,
            keyMetricLabel: `Lean ${Math.round(this.maxTorsoLeanInRep)}°`,
            repDurationSec: Number((timestampSec - this.repStartTime).toFixed(2)),
            depthMetric: Math.round(this.maxTorsoLeanInRep),
          });
          this.lastCue = message;
          liveFault = outcome === "risk";
          phaseLabel = outcome === "clean" ? "Clean step" : "Penalty risk";
          this.maxKneeAngleBetweenReps = 0;
        }
        this.inRepBottom = false;
        this.resetRepTrackers();
      } else {
        phaseLabel = this.intervalState === "ACTIVE_SET" ? "Step / Stand" : "Ready";
      }
    } else if (this.station === "burpee-broad-jumps") {
      const cfg = this.thresholds.burpeeBroadJumps;
      const bodyHeight = Math.max(0.1, Math.abs((side.ankle.y ?? 1) - midShoulder.y));
      // Only lock baseline from upright frames so clips starting on the floor don't skew it.
      if (torsoLeanDeg < 28 && bodyHeight > (this.standingTorsoBaseline ?? 0) * 0.92) {
        this.standingTorsoBaseline = Math.max(this.standingTorsoBaseline ?? 0, bodyHeight);
      }
      const baseline = this.standingTorsoBaseline || Math.max(bodyHeight, 0.35);
      const shoulderFloorRatio = Math.min(1.2, bodyHeight / baseline);

      pLabel = "Drop";
      pVal = `${Math.round(shoulderFloorRatio * 100)}%`;
      sLabel = "Penalty";
      sVal = `+${this.getEstimatedPenaltySec()}s`;

      const nearFloor = shoulderFloorRatio <= cfg.maxBottomHeightRatio || torsoLeanDeg >= 55;
      if (nearFloor) {
        if (!this.inRepBottom) {
          this.inRepBottom = true;
          this.repStartTime = timestampSec;
          this.minShoulderHeightRatio = shoulderFloorRatio;
          this.maxTorsoLeanInRep = torsoLeanDeg;
          this.maxStaggerRatioInRep = ankleStaggerRatio ?? 0;
        } else {
          this.minShoulderHeightRatio = Math.min(this.minShoulderHeightRatio, shoulderFloorRatio);
          this.maxTorsoLeanInRep = Math.max(this.maxTorsoLeanInRep, torsoLeanDeg);
          if (ankleStaggerRatio !== null) {
            this.maxStaggerRatioInRep = Math.max(this.maxStaggerRatioInRep, ankleStaggerRatio);
          }
        }
        phaseLabel = "On floor";
      } else if (
        this.inRepBottom &&
        shoulderFloorRatio >= cfg.minStandingHeightRatio
      ) {
        if (ankleStaggerRatio !== null) {
          this.maxStaggerRatioInRep = Math.max(this.maxStaggerRatioInRep, ankleStaggerRatio);
        }
        if (timestampSec - this.repStartTime >= cfg.minRepDurationSec) {
          let faultCode: string | null = null;
          let message = "Good rep. Keep your feet even when you land.";
          // Only flag incomplete_drop if BOTH screen height stayed high AND torso never got
          // horizontal (< 72°). Prevents false 3/3 alarms from camera angle or distance shifts.
          const torsoGotFlat = this.maxTorsoLeanInRep >= 72;
          if (
            this.minShoulderHeightRatio > cfg.maxBottomHeightRatio + 0.14 &&
            !torsoGotFlat
          ) {
            faultCode = "incomplete_drop";
            message = "Get lower. Touch your chest and legs flat to the floor.";
          } else if (this.maxStaggerRatioInRep > cfg.maxStaggeredAnkleRatio) {
            faultCode = "staggered_feet";
            message = "Land with both feet side by side — not one foot in front.";
          }
          const outcome: RepOutcome = faultCode ? "risk" : "clean";
          this.reps.push({
            repNumber: this.reps.length + 1,
            timestampSec,
            outcome,
            penaltyLabel: outcome === "clean" ? "Clean" : "+15s Risk",
            faultCode,
            message,
            keyMetricLabel: `Drop ${Math.round(this.minShoulderHeightRatio * 100)}%`,
            repDurationSec: Number((timestampSec - this.repStartTime).toFixed(2)),
            depthMetric: Math.round(this.minShoulderHeightRatio * 100),
          });
          this.lastCue = message;
          liveFault = outcome === "risk";
          phaseLabel = outcome === "clean" ? "Clean jump" : "Penalty risk";
        }
        this.inRepBottom = false;
        this.resetRepTrackers();
      } else {
        // Keep sampling ankle stagger while rising out of the floor/landing so a 1-frame
        // timing shift between Safari and the Home Screen app never misses a staggered landing.
        if (this.inRepBottom && ankleStaggerRatio !== null) {
          this.maxStaggerRatioInRep = Math.max(this.maxStaggerRatioInRep, ankleStaggerRatio);
        }
        phaseLabel = this.intervalState === "ACTIVE_SET" ? "Jump / Reset" : "Ready";
      }
    } else {
      this.leanSamples.push(torsoLeanDeg);
      if (this.leanSamples.length > 40) this.leanSamples.shift();
      const avgLean = Math.round(
        this.leanSamples.reduce((a, b) => a + b, 0) / this.leanSamples.length,
      );

      pLabel = "Back lean";
      pVal = `${Math.round(torsoLeanDeg)}°`;
      sLabel = "Speed";

      if (this.station === "skierg") {
        const cfg = this.thresholds.skierg;
        if (torsoLeanDeg > 34 && !this.inStrokeDown) {
          this.inStrokeDown = true;
          this.cycleTimestamps.push(timestampSec);
        } else if (torsoLeanDeg < 20 && this.inStrokeDown) {
          this.inStrokeDown = false;
        }
        const spm = this.computeCadencePerMin(timestampSec);
        sVal = spm > 0 ? `${spm} spm` : "Tracking";

        const handsBelowHips = isVisible(side.wrist, 0.25) && side.wrist.y > midHip.y + 0.03;
        const straightLegs =
          currentKneeAngle !== null && currentKneeAngle > cfg.maxTricepKneeAngleDeg;

        if (torsoLeanDeg > cfg.maxOverLeanDeg) {
          liveFault = true;
          phaseLabel = "Too low";
          this.lastCue = "Don't fold all the way down. Pull straight to your hips and stop.";
          this.flagEfficiencyIssue("over_hinge", this.lastCue);
        } else if (
          handsBelowHips &&
          straightLegs &&
          currentElbowAngle !== null &&
          currentElbowAngle > 145
        ) {
          liveFault = true;
          phaseLabel = "Too much arms";
          this.lastCue = "Bend your knees and drop your body weight — stop pushing handles far behind your legs.";
          this.flagEfficiencyIssue("tricep_push_ski", this.lastCue);
        } else if (avgLean < cfg.minHingeDeg && this.intervalState === "ACTIVE_SET") {
          liveFault = true;
          phaseLabel = "Bend hips";
          this.lastCue = "Stop pulling with just your arms. Bend your knees and hips on every pull.";
          this.flagEfficiencyIssue("arm_dominant_ski", this.lastCue);
        } else {
          phaseLabel = "Good rhythm";
          this.lastCue = "Looks solid. Remember to stop your hands beside your thighs and wait for the judge at 1,000 m.";
        }
      } else if (this.station === "sled-push") {
        const cfg = this.thresholds.sledPush;
        sLabel = "Avg lean";
        sVal = `${avgLean}°`;
        if (midHip.y < midShoulder.y - 0.01) {
          liveFault = true;
          phaseLabel = "Hips too high";
          this.lastCue = "Drop your hips down below your shoulders and keep your back flat.";
          this.flagEfficiencyIssue("high_hip_push", this.lastCue);
        } else if (torsoLeanDeg < cfg.minLeanDeg && this.intervalState === "ACTIVE_SET") {
          liveFault = true;
          phaseLabel = "Too upright";
          this.lastCue = "Get lower and lean forward into the sled so your legs do the work.";
          this.flagEfficiencyIssue("upright_push", this.lastCue);
        } else if (torsoLeanDeg > cfg.maxLeanDeg) {
          liveFault = true;
          phaseLabel = "Drop chest";
          this.lastCue = "Keep your back flat and hips down. Take short, fast steps.";
          this.flagEfficiencyIssue("high_hip_push", this.lastCue);
        } else {
          phaseLabel = "Good push";
          this.lastCue = "Strong angle. Keep steps short and push the whole sled past the line.";
        }
      } else if (this.station === "sled-pull") {
        const cfg = this.thresholds.sledPull;
        sLabel = "Avg lean";
        sVal = `${avgLean}°`;
        const hipTravel = this.hipXMax - this.hipXMin;
        const activeDuration =
          this.firstActiveTime !== null ? timestampSec - this.firstActiveTime : 0;

        if (activeDuration > 3.5 && hipTravel < cfg.minHipTravelSpan) {
          liveFault = true;
          phaseLabel = "Walk back";
          this.lastCue = "You're staying in one spot and pulling only with your arms. Walk backward using your legs.";
          this.flagEfficiencyIssue("stationary_arm_pull", this.lastCue);
        } else if (torsoLeanDeg > cfg.maxBackRoundLeanDeg) {
          liveFault = true;
          phaseLabel = "Chest up";
          this.lastCue = "Keep your back straight and chest up. Walk back with your legs.";
          this.flagEfficiencyIssue("back_collapse_pull", this.lastCue);
        } else {
          phaseLabel = "Steady pull";
          this.lastCue = "Good pull. Use the full box space and keep loose rope away from your feet.";
        }
      } else if (this.station === "rowerg") {
        const cfg = this.thresholds.rowerg;
        if (torsoLeanDeg > 18 && !this.inStrokeDown) {
          this.inStrokeDown = true;
          this.cycleTimestamps.push(timestampSec);
        } else if (torsoLeanDeg < 11 && this.inStrokeDown) {
          this.inStrokeDown = false;
        }
        const spm = this.computeCadencePerMin(timestampSec);
        sVal = spm > 0 ? `${spm} spm` : "Tracking";

        if (torsoLeanDeg > cfg.maxLaybackDeg) {
          liveFault = true;
          phaseLabel = "Too far back";
          this.lastCue = "Don't lean way back at the end. Sit up sooner so you recover faster.";
          this.flagEfficiencyIssue("excess_layback", this.lastCue);
        } else if (avgLean < cfg.minFinishLeanDeg && this.intervalState === "ACTIVE_SET") {
          liveFault = true;
          phaseLabel = "Lean back slightly";
          this.lastCue = "Push with your legs first, then lean back just a little at the end.";
          this.flagEfficiencyIssue("too_upright_row", this.lastCue);
        } else {
          phaseLabel = "Good rhythm";
          this.lastCue = "Legs first, then body, then arms. Stay seated until the judge clears you.";
        }
      } else {
        const cfg = this.thresholds.farmersCarry;
        sLabel = "Posture";
        sVal = torsoLeanDeg <= cfg.maxTorsoLeanDeg ? "Tall" : "Leaning";
        if (torsoLeanDeg > cfg.maxTorsoLeanDeg) {
          liveFault = true;
          phaseLabel = "Stand tall";
          this.lastCue = "Stop leaning while you walk. Look straight ahead and take shorter, faster steps.";
          this.flagEfficiencyIssue("carry_sway", this.lastCue);
        } else {
          phaseLabel = "Tall & steady";
          this.lastCue = "Good posture. Keep steps quick and set the weights down gently past the line.";
        }
      }
    }

    this.lastPhase = phaseLabel;
    return this.buildMetrics(
      phaseLabel,
      pLabel,
      pVal,
      sLabel,
      sVal,
      liveFault,
      this.lastCue,
    );
  }

  private commitWallBallRep(
    timestampSec: number,
    cfg: CoachThresholds["wallBalls"],
  ): RepOutcome {
    const hitDepth =
      this.minHipKneeDeltaInRep >= cfg.squatDepthMargin ||
      this.minBottomKneeAngle <= cfg.maxBottomKneeAngleDeg ||
      this.maxHipDropRatioInRep >= cfg.minHipDropTorsoRatio;
    const hitOverhead = this.maxOverheadWristMargin >= cfg.minOverheadWristMargin;
    const chestDropped = this.maxTorsoLeanInRep > cfg.maxTorsoLeanDeg;
    const isVeryShallow =
      this.minBottomKneeAngle > cfg.maxBottomKneeAngleDeg + 14 &&
      this.maxHipDropRatioInRep < cfg.minHipDropTorsoRatio * 0.72;

    let faultCode: string | null = null;
    let message = "Solid rep flow. Good squat rhythm and control.";

    if (!hitDepth && isVeryShallow) {
      faultCode = "shallow_squat";
      message = "That squat stopped well short — bend a bit lower with smooth control.";
    } else if (chestDropped) {
      faultCode = "chest_drop_squat";
      message = "Your chest dropped forward quite a bit — stay taller as you stand up.";
    } else if (
      this.reps.length > 0 &&
      !hitOverhead &&
      this.maxOverheadWristMargin > -0.5
    ) {
      // Only check throw height after rep 1 since rep 1 commits before the first throw happens.
      faultCode = "low_throw";
      message = "Finish taller and follow through higher with your arms on the throw.";
    } else if (!hitDepth) {
      message = "Good flow — try sitting just a touch deeper to stay safely clear on race day.";
    }

    const outcome: RepOutcome = faultCode ? "risk" : "clean";
    this.reps.push({
      repNumber: this.reps.length + 1,
      timestampSec,
      outcome,
      penaltyLabel: outcome === "clean" ? "Clean" : "Form Check",
      faultCode,
      message,
      keyMetricLabel: `Knee ${Math.round(this.minBottomKneeAngle)}°`,
      repDurationSec: Number((timestampSec - this.repStartTime).toFixed(2)),
      depthMetric: Math.round(this.minBottomKneeAngle),
    });
    this.lastCue = message;
    this.lastPhase = outcome === "clean" ? "Clean rep" : "Check form";
    return outcome;
  }

  private getEstimatedPenaltySec(): number {
    if (this.station === "wall-balls") return 0;
    const riskCount = this.reps.filter((r) => r.outcome === "risk").length;
    return riskCount <= 1 ? 0 : (riskCount - 1) * 15;
  }

  private buildMetrics(
    phaseLabel: string,
    primaryMetricLabel: string,
    primaryMetricValue: string,
    secondaryMetricLabel: string,
    secondaryMetricValue: string,
    isCurrentFault: boolean,
    liveCue: string,
  ): LiveFrameMetrics {
    const cleanReps = this.reps.filter((r) => r.outcome === "clean").length;
    const riskReps = this.reps.filter((r) => r.outcome === "risk").length;
    return {
      intervalState: this.intervalState,
      phaseLabel,
      totalReps: this.reps.length,
      cleanReps,
      riskReps,
      estimatedPenaltySec: this.getEstimatedPenaltySec(),
      primaryMetricLabel,
      primaryMetricValue,
      secondaryMetricLabel,
      secondaryMetricValue,
      isCurrentFault,
      liveCue,
    };
  }

  buildSummary(source: "camera" | "video", durationSec: number): HyroxSessionSummary {
    const station = HYROX_STATION_MAP[this.station];

    // If a video ends right as the athlete finishes standing up on the final rep,
    // count that completed rep instead of discarding it.
    if (this.station === "wall-balls" && this.inRepBottom) {
      const cfg = this.thresholds.wallBalls;
      const elapsed = this.lastTimestampSec - this.repStartTime;
      const clearlySquatted =
        this.maxHipDropRatioInRep >= 0.22 || this.minBottomKneeAngle <= 118;
      const startedRising =
        (this.lastKneeAngle !== null &&
          this.lastKneeAngle >= this.minBottomKneeAngle + 15) ||
        (this.maxHipDropRatioInRep >= 0.22 &&
          this.lastHipDropRatio <= this.maxHipDropRatioInRep * 0.72);
      if (elapsed >= cfg.minRepDurationSec && clearlySquatted && startedRising) {
        this.commitWallBallRep(this.lastTimestampSec, cfg);
      }
      this.inRepBottom = false;
      this.resetRepTrackers();
    }

    const faultMap = new Map<string, { count: number; fix: string }>();

    if (station.analysisMode === "penalty_check") {
      for (const rep of this.reps) {
        if (rep.faultCode) {
          const existing = faultMap.get(rep.faultCode);
          if (existing) existing.count += 1;
          else faultMap.set(rep.faultCode, { count: 1, fix: rep.message });
        }
      }
    } else {
      // Only include sustained issues (>= 10 frames) so quick angle wobbles don't spam false alarms
      for (const [code, info] of this.efficiencyWarnings.entries()) {
        if (info.count >= 10 || (this.totalActiveFrames < 18 && info.count >= 5)) {
          faultMap.set(code, info);
        }
      }
    }

    const topIssues = Array.from(faultMap.entries())
      .map(([faultCode, info]) => ({ faultCode, count: info.count, fix: info.fix }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

    // Rep tempo & fatigue drift analytics
    const durations = this.reps
      .map((r) => r.repDurationSec ?? 0)
      .filter((d) => d > 0.25 && d < 15);
    const avgTempoSec =
      durations.length >= 2
        ? Number((durations.reduce((a, b) => a + b, 0) / durations.length).toFixed(2))
        : null;

    let tempoNote: string | null = null;
    if (durations.length >= 4) {
      const mid = Math.floor(durations.length / 2);
      const earlyAvg = durations.slice(0, mid).reduce((a, b) => a + b, 0) / mid;
      const lateAvg = durations.slice(mid).reduce((a, b) => a + b, 0) / (durations.length - mid);
      const diffPct = ((lateAvg - earlyAvg) / Math.max(0.2, earlyAvg)) * 100;
      if (diffPct >= 18) tempoNote = `Pace slowed late (+${Math.round(diffPct)}% slower reps)`;
      else if (diffPct <= -18) tempoNote = `Pace sped up late (${Math.round(Math.abs(diffPct))}% faster reps)`;
      else tempoNote = "Consistent pace across the set";
    }

    let fatigueDriftNote: string | null = null;
    const depths = this.reps.map((r) => r.depthMetric).filter((v): v is number => typeof v === "number");
    if (depths.length >= 4) {
      const mid = Math.floor(depths.length / 2);
      const firstHalf = depths.slice(0, mid).reduce((a, b) => a + b, 0) / mid;
      const secondHalf = depths.slice(mid).reduce((a, b) => a + b, 0) / (depths.length - mid);
      const delta = Math.round(secondHalf - firstHalf);

      if (this.station === "wall-balls") {
        if (delta >= 8) {
          fatigueDriftNote = `Fatigue drift: late reps got shallower (+${delta}° knee angle).`;
        } else {
          fatigueDriftNote = `Solid fatigue control: squat depth held steady (${depths.length} reps).`;
        }
      } else if (this.station === "sandbag-lunges") {
        if (delta >= 7) {
          fatigueDriftNote = `Fatigue drift: torso leaned more on late steps (+${delta}°).`;
        } else {
          fatigueDriftNote = `Solid posture: upright torso held across all ${depths.length} steps.`;
        }
      } else if (this.station === "burpee-broad-jumps") {
        if (delta >= 8) {
          fatigueDriftNote = `Fatigue drift: floor drop shortened late (+${delta}% higher).`;
        } else {
          fatigueDriftNote = `Steady standard: full drop held across all ${depths.length} reps.`;
        }
      }
    }

    return {
      id: `fl-${Date.now()}`,
      station: this.station,
      createdAt: new Date().toISOString(),
      source,
      durationSec: Math.round(durationSec),
      totalReps: this.reps.length,
      cleanReps: this.reps.filter((r) => r.outcome === "clean").length,
      riskReps: this.reps.filter((r) => r.outcome === "risk").length,
      estimatedPenaltySec: this.getEstimatedPenaltySec(),
      reps: [...this.reps],
      topIssues,
      efficiencyTips: station.timeSavingTips,
      trackedFrames: this.trackedFrames,
      avgTempoSec,
      tempoNote,
      fatigueDriftNote,
    };
  }
}
