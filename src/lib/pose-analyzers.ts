/**
 * Pure TypeScript BlazePose analyzer covering ALL 8 HYROX stations:
 * - Penalty-check mode: Wall Balls, Sandbag Lunges, Burpee Broad Jumps
 * - Efficiency & pacing mode: SkiErg, Sled Push, Sled Pull, RowErg, Farmer's Carry
 */

import {
  HYROX_STATION_MAP,
  HYROX_THRESHOLDS,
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
}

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
  minVis: number = HYROX_THRESHOLDS.minVisibility,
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
  alpha: number = HYROX_THRESHOLDS.emaAlpha,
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

  private smoothed: NormalizedLandmark[] | null = null;
  private prevHipY: number | null = null;
  private intervalState: IntervalState = "IDLE";
  private lastMotionTime = 0;

  // Penalty-check rep trackers
  private inRepBottom = false;
  private repStartTime = 0;
  private minHipKneeDeltaInRep = -1;
  private minBottomKneeAngle = 180;
  private maxOverheadWristMargin = -1;
  private maxTorsoLeanInRep = 0;
  private maxFloorGapRatio = 999;
  private minShoulderHeightRatio = 999;
  private maxStaggerRatioInRep = 0;
  private standingTorsoBaseline: number | null = null;

  // Efficiency & pacing trackers (for the 5 tape/monitor stations)
  private leanSamples: number[] = [];
  private cycleTimestamps: number[] = [];
  private inStrokeDown = false;
  private efficiencyWarnings = new Map<string, { count: number; fix: string }>();

  private lastCue = "Step into frame so your movement is clearly visible.";
  private lastPhase = "Waiting";

  constructor(station: HyroxStationId) {
    this.station = station;
  }

  reset(nextStation?: HyroxStationId) {
    if (nextStation) this.station = nextStation;
    this.reps = [];
    this.smoothed = null;
    this.prevHipY = null;
    this.intervalState = "IDLE";
    this.lastMotionTime = 0;
    this.inRepBottom = false;
    this.repStartTime = 0;
    this.standingTorsoBaseline = null;
    this.leanSamples = [];
    this.cycleTimestamps = [];
    this.inStrokeDown = false;
    this.efficiencyWarnings.clear();
    this.resetRepTrackers();
    this.lastCue = HYROX_STATION_MAP[this.station].cameraAngleTip;
    this.lastPhase = "Waiting";
  }

  private resetRepTrackers() {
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
    this.smoothed = smoothLandmarks(this.smoothed, rawPose);
    const pose = this.smoothed;
    const side = pickBestSide(pose);

    if (!isVisible(side.shoulder, 0.25) || !isVisible(side.hip, 0.25)) {
      return this.buildMetrics(
        "Step back",
        "Frame",
        "Need torso",
        "Pace",
        "—",
        false,
        "Step back slightly so your shoulders, hips, and legs are clearly in frame.",
      );
    }

    const midShoulder =
      isVisible(pose[11], 0.25) && isVisible(pose[12], 0.25)
        ? midpoint(pose[11], pose[12])
        : side.shoulder;
    const midHip =
      isVisible(pose[23], 0.25) && isVisible(pose[24], 0.25)
        ? midpoint(pose[23], pose[24])
        : side.hip;

    const torsoLen = Math.max(0.08, Math.hypot(midShoulder.x - midHip.x, midShoulder.y - midHip.y));
    const currentKneeAngle =
      isVisible(side.knee, 0.25) && isVisible(side.ankle, 0.25)
        ? angleDeg(side.hip, side.knee, side.ankle)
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
      if (motion > 0.006) {
        this.intervalState = "ACTIVE_SET";
        this.lastMotionTime = timestampSec;
      } else if (
        this.intervalState === "ACTIVE_SET" &&
        timestampSec - this.lastMotionTime > HYROX_THRESHOLDS.restSilenceSec
      ) {
        this.intervalState = "REST";
      }
    }
    this.prevHipY = midHip.y;

    let liveFault = false;
    let phaseLabel = this.lastPhase;
    let pLabel = "Metric";
    let pVal = "—";
    let sLabel = "Cadence";
    let sVal = "—";

    if (this.station === "wall-balls") {
      const cfg = HYROX_THRESHOLDS.wallBalls;
      pLabel = "Knee angle";
      pVal = currentKneeAngle ? `${Math.round(currentKneeAngle)}°` : "—";
      sLabel = "Penalty";
      sVal = `${this.reps.filter((r) => r.outcome === "risk").length} no-rep`;

      const isDescending =
        (currentKneeAngle !== null && currentKneeAngle < 125) || hipKneeDelta > -0.09;
      if (wristOverheadMargin !== null) {
        this.maxOverheadWristMargin = Math.max(this.maxOverheadWristMargin, wristOverheadMargin);
      }

      if (isDescending) {
        if (!this.inRepBottom) {
          this.inRepBottom = true;
          this.repStartTime = timestampSec;
          this.minHipKneeDeltaInRep = hipKneeDelta;
          this.minBottomKneeAngle = currentKneeAngle ?? 180;
        } else {
          this.minHipKneeDeltaInRep = Math.max(this.minHipKneeDeltaInRep, hipKneeDelta);
          if (currentKneeAngle !== null) {
            this.minBottomKneeAngle = Math.min(this.minBottomKneeAngle, currentKneeAngle);
          }
        }
        phaseLabel = hipKneeDelta >= cfg.squatDepthMargin ? "Depth OK" : "Drop deeper";
        liveFault = hipKneeDelta < cfg.squatDepthMargin;
      } else if (
        this.inRepBottom &&
        (currentKneeAngle === null || currentKneeAngle >= cfg.minStandKneeAngleDeg)
      ) {
        if (timestampSec - this.repStartTime >= cfg.minRepDurationSec) {
          const hitDepth =
            this.minHipKneeDeltaInRep >= cfg.squatDepthMargin ||
            this.minBottomKneeAngle <= cfg.maxBottomKneeAngleDeg;
          const hitOverhead = this.maxOverheadWristMargin >= cfg.minOverheadWristMargin;
          let faultCode: string | null = null;
          let message = "Clean squat depth and overhead extension.";
          if (!hitDepth) {
            faultCode = "shallow_squat";
            message = "Hip crease stayed above the knee — drop 2–3 inches deeper to prevent a no-rep.";
          } else if (!hitOverhead && this.maxOverheadWristMargin > -0.5) {
            faultCode = "low_throw";
            message = "Drive arms fully overhead on release so the ball hits the target zone.";
          }
          const outcome: RepOutcome = faultCode ? "risk" : "clean";
          this.reps.push({
            repNumber: this.reps.length + 1,
            timestampSec,
            outcome,
            penaltyLabel: outcome === "clean" ? "Clean" : "No-Rep Risk",
            faultCode,
            message,
            keyMetricLabel: `Min knee ${Math.round(this.minBottomKneeAngle)}°`,
          });
          this.lastCue = message;
          liveFault = outcome === "risk";
          phaseLabel = outcome === "clean" ? "Clean rep" : "No-rep risk";
        }
        this.inRepBottom = false;
        this.resetRepTrackers();
      } else {
        phaseLabel = this.intervalState === "ACTIVE_SET" ? "Catch / Drive" : "Idle";
      }
    } else if (this.station === "sandbag-lunges") {
      const cfg = HYROX_THRESHOLDS.sandbagLunges;
      pLabel = "Torso lean";
      pVal = `${Math.round(torsoLeanDeg)}°`;
      sLabel = "Est. penalty";
      sVal = `+${this.getEstimatedPenaltySec()}s`;

      const bottomAnkleY = Math.max(pose[27]?.y ?? side.ankle.y, pose[28]?.y ?? side.ankle.y);
      const lowerKneeY = Math.max(side.knee.y, side.otherKnee.y);
      const floorGapRatio = Math.max(0, (bottomAnkleY - lowerKneeY) / torsoLen);
      const inLunge =
        (currentKneeAngle !== null && currentKneeAngle <= cfg.maxLungeKneeAngleDeg) ||
        floorGapRatio < 0.72;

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
        phaseLabel = this.maxFloorGapRatio <= cfg.maxFloorGapRatio ? "Knee low OK" : "Lower back knee";
        liveFault =
          this.maxTorsoLeanInRep > cfg.maxTorsoLeanDeg ||
          floorGapRatio > cfg.maxFloorGapRatio;
      } else if (
        this.inRepBottom &&
        (currentKneeAngle === null || currentKneeAngle >= cfg.minExtensionAngleDeg)
      ) {
        if (timestampSec - this.repStartTime >= cfg.minRepDurationSec) {
          let faultCode: string | null = null;
          let message = "Clean knee depth and upright lockout.";
          if (this.maxFloorGapRatio > cfg.maxFloorGapRatio) {
            faultCode = "knee_not_low";
            message = "Trailing knee stopped short of the floor line — touch cleanly to avoid +15s.";
          } else if (this.maxTorsoLeanInRep > cfg.maxTorsoLeanDeg) {
            faultCode = "torso_collapse";
            message = "Chest pitched forward — stay tall so hips extend fully between steps.";
          }
          const outcome: RepOutcome = faultCode ? "risk" : "clean";
          this.reps.push({
            repNumber: this.reps.length + 1,
            timestampSec,
            outcome,
            penaltyLabel: outcome === "clean" ? "Clean" : "Warning / +15s Risk",
            faultCode,
            message,
            keyMetricLabel: `Lean ${Math.round(this.maxTorsoLeanInRep)}°`,
          });
          this.lastCue = message;
          liveFault = outcome === "risk";
          phaseLabel = outcome === "clean" ? "Step clean" : "Penalty risk";
        }
        this.inRepBottom = false;
        this.resetRepTrackers();
      } else {
        phaseLabel = this.intervalState === "ACTIVE_SET" ? "Lockout / Step" : "Idle";
      }
    } else if (this.station === "burpee-broad-jumps") {
      const cfg = HYROX_THRESHOLDS.burpeeBroadJumps;
      const bodyHeight = Math.max(0.1, Math.abs((side.ankle.y ?? 1) - midShoulder.y));
      if (
        this.standingTorsoBaseline === null ||
        (torsoLeanDeg < 22 && bodyHeight > this.standingTorsoBaseline * 0.92)
      ) {
        this.standingTorsoBaseline = Math.max(this.standingTorsoBaseline ?? 0, bodyHeight);
      }
      const baseline = this.standingTorsoBaseline || Math.max(bodyHeight, 0.35);
      const shoulderFloorRatio = Math.min(1.2, bodyHeight / baseline);

      pLabel = "Height ratio";
      pVal = `${Math.round(shoulderFloorRatio * 100)}%`;
      sLabel = "Est. penalty";
      sVal = `+${this.getEstimatedPenaltySec()}s`;

      const nearFloor = shoulderFloorRatio <= cfg.maxBottomHeightRatio || torsoLeanDeg >= 58;
      if (nearFloor) {
        if (!this.inRepBottom) {
          this.inRepBottom = true;
          this.repStartTime = timestampSec;
          this.minShoulderHeightRatio = shoulderFloorRatio;
          this.maxStaggerRatioInRep = ankleStaggerRatio ?? 0;
        } else {
          this.minShoulderHeightRatio = Math.min(this.minShoulderHeightRatio, shoulderFloorRatio);
          if (ankleStaggerRatio !== null) {
            this.maxStaggerRatioInRep = Math.max(this.maxStaggerRatioInRep, ankleStaggerRatio);
          }
        }
        phaseLabel = "Floor drop";
      } else if (
        this.inRepBottom &&
        shoulderFloorRatio >= cfg.minStandingHeightRatio
      ) {
        if (timestampSec - this.repStartTime >= cfg.minRepDurationSec) {
          let faultCode: string | null = null;
          let message = "Solid floor drop and two-foot jump transition.";
          if (this.minShoulderHeightRatio > cfg.maxBottomHeightRatio + 0.12) {
            faultCode = "incomplete_drop";
            message = "Chest stayed high at the bottom — get chest & thighs down cleanly.";
          } else if (this.maxStaggerRatioInRep > cfg.maxStaggeredAnkleRatio) {
            faultCode = "staggered_feet";
            message = "Uneven foot landing detected — keep both feet level/parallel to avoid +15s.";
          }
          const outcome: RepOutcome = faultCode ? "risk" : "clean";
          this.reps.push({
            repNumber: this.reps.length + 1,
            timestampSec,
            outcome,
            penaltyLabel: outcome === "clean" ? "Clean" : "Warning / +15s Risk",
            faultCode,
            message,
            keyMetricLabel: `Drop ${Math.round(this.minShoulderHeightRatio * 100)}%`,
          });
          this.lastCue = message;
          liveFault = outcome === "risk";
          phaseLabel = outcome === "clean" ? "Jump clean" : "Penalty risk";
        }
        this.inRepBottom = false;
        this.resetRepTrackers();
      } else {
        phaseLabel = this.intervalState === "ACTIVE_SET" ? "Jump / Reset" : "Idle";
      }
    } else {
      // Efficiency & pacing coach for SkiErg, Sled Push, Sled Pull, RowErg, Farmer's Carry
      this.leanSamples.push(torsoLeanDeg);
      if (this.leanSamples.length > 40) this.leanSamples.shift();
      const avgLean = Math.round(
        this.leanSamples.reduce((a, b) => a + b, 0) / this.leanSamples.length,
      );

      pLabel = "Torso angle";
      pVal = `${Math.round(torsoLeanDeg)}°`;
      sLabel = "Cadence";

      if (this.station === "skierg") {
        const cfg = HYROX_THRESHOLDS.skierg;
        if (torsoLeanDeg > 34 && !this.inStrokeDown) {
          this.inStrokeDown = true;
          this.cycleTimestamps.push(timestampSec);
        } else if (torsoLeanDeg < 20 && this.inStrokeDown) {
          this.inStrokeDown = false;
        }
        const spm = this.computeCadencePerMin(timestampSec);
        sVal = spm > 0 ? `${spm} spm` : "Tracking";
        if (torsoLeanDeg > cfg.maxOverLeanDeg) {
          liveFault = true;
          phaseLabel = "Over-hinge";
          this.lastCue = "Hinging too low wastes recovery energy — snap down cleanly, finish beside thighs.";
          this.flagEfficiencyIssue("over_hinge", this.lastCue);
        } else if (avgLean < cfg.minHingeDeg && this.intervalState === "ACTIVE_SET") {
          phaseLabel = "Use more hips";
          this.lastCue = "Stay tall then hinge your hips down to engage lats and save your arms.";
          this.flagEfficiencyIssue("arm_dominant_ski", this.lastCue);
        } else {
          phaseLabel = "Strong rhythm";
          this.lastCue = "Smooth hinge snap — remember to wait for judge release at 1,000 m.";
        }
      } else if (this.station === "sled-push") {
        const cfg = HYROX_THRESHOLDS.sledPush;
        sLabel = "Avg lean";
        sVal = `${avgLean}°`;
        if (torsoLeanDeg < cfg.minLeanDeg && this.intervalState === "ACTIVE_SET") {
          liveFault = true;
          phaseLabel = "Too upright";
          this.lastCue = "Lean lower into the sled so your legs drive forward instead of pushing upward.";
          this.flagEfficiencyIssue("upright_push", this.lastCue);
        } else if (torsoLeanDeg > cfg.maxLeanDeg) {
          liveFault = true;
          phaseLabel = "Hips too high";
          this.lastCue = "Avoid collapsing flat — keep spine rigid with short choppy midfoot steps.";
          this.flagEfficiencyIssue("high_hip_push", this.lastCue);
        } else {
          phaseLabel = "Power drive";
          this.lastCue = "Strong drive angle — push every plate cleanly past the line tape.";
        }
      } else if (this.station === "sled-pull") {
        const cfg = HYROX_THRESHOLDS.sledPull;
        sLabel = "Avg lean";
        sVal = `${avgLean}°`;
        if (torsoLeanDeg > cfg.maxBackRoundLeanDeg) {
          liveFault = true;
          phaseLabel = "Lean back too far";
          this.lastCue = "Keep your core braced and walk backward with legs rather than collapsing your back.";
          this.flagEfficiencyIssue("back_collapse_pull", this.lastCue);
        } else {
          phaseLabel = "Steady pull";
          this.lastCue = "Good posture — stay inside your box and keep spare rope tidy.";
        }
      } else if (this.station === "rowerg") {
        const cfg = HYROX_THRESHOLDS.rowerg;
        if (torsoLeanDeg > 20 && !this.inStrokeDown) {
          this.inStrokeDown = true;
          this.cycleTimestamps.push(timestampSec);
        } else if (torsoLeanDeg < 12 && this.inStrokeDown) {
          this.inStrokeDown = false;
        }
        const spm = this.computeCadencePerMin(timestampSec);
        sVal = spm > 0 ? `${spm} spm` : "Tracking";
        if (torsoLeanDeg > cfg.maxLaybackDeg) {
          liveFault = true;
          phaseLabel = "Excess layback";
          this.lastCue = "Avoid leaning too far back at the finish — stop near 11 o'clock for quicker recovery.";
          this.flagEfficiencyIssue("excess_layback", this.lastCue);
        } else {
          phaseLabel = "Clean sequence";
          this.lastCue = "Legs → Body → Arms. Stay seated until 1,000 m and judge release.";
        }
      } else {
        // Farmer's Carry
        const cfg = HYROX_THRESHOLDS.farmersCarry;
        sLabel = "Posture";
        sVal = torsoLeanDeg <= cfg.maxTorsoLeanDeg ? "Tall" : "Swaying";
        if (torsoLeanDeg > cfg.maxTorsoLeanDeg) {
          liveFault = true;
          phaseLabel = "Torso sway";
          this.lastCue = "Pack shoulders down and tighten your core — shorter brisk steps reduce grip fatigue.";
          this.flagEfficiencyIssue("carry_sway", this.lastCue);
        } else {
          phaseLabel = "Packed & steady";
          this.lastCue = "Strong upright carry — set weights down calmly past the finish line.";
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
      for (const [code, info] of this.efficiencyWarnings.entries()) {
        faultMap.set(code, info);
      }
    }

    const topIssues = Array.from(faultMap.entries())
      .map(([faultCode, info]) => ({ faultCode, count: info.count, fix: info.fix }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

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
    };
  }
}
