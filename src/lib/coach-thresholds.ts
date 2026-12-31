import { z } from "zod";
import { HYROX_THRESHOLDS } from "./hyrox-rules";

/**
 * Validated, bounded schema for coach thresholds so neither admin edits
 * nor AI suggestions can ever push unsafe/nonsense numbers into production.
 */
export const CoachThresholdsSchema = z.object({
  minVisibility: z.number().min(0.15).max(0.8),
  emaAlpha: z.number().min(0.1).max(0.85),
  restSilenceSec: z.number().min(1.5).max(10),
  wallBalls: z.object({
    squatDepthMargin: z.number().min(-0.15).max(0.08),
    maxBottomKneeAngleDeg: z.number().min(75).max(135),
    minHipDropTorsoRatio: z.number().min(0.12).max(0.55),
    minStandKneeAngleDeg: z.number().min(135).max(172),
    minOverheadWristMargin: z.number().min(-0.1).max(0.35),
    maxTorsoLeanDeg: z.number().min(25).max(70),
    minRepDurationSec: z.number().min(0.3).max(1.5),
  }),
  sandbagLunges: z.object({
    maxLungeKneeAngleDeg: z.number().min(95).max(150),
    maxFloorGapRatio: z.number().min(0.2).max(0.85),
    minExtensionAngleDeg: z.number().min(135).max(175),
    maxTorsoLeanDeg: z.number().min(15).max(60),
    minRepDurationSec: z.number().min(0.3).max(1.5),
  }),
  burpeeBroadJumps: z.object({
    maxBottomHeightRatio: z.number().min(0.25).max(0.75),
    minStandingHeightRatio: z.number().min(0.55).max(0.9),
    maxStaggeredAnkleRatio: z.number().min(0.3).max(1.2),
    minRepDurationSec: z.number().min(0.4).max(2.0),
  }),
  skierg: z.object({
    minHingeDeg: z.number().min(8).max(40),
    maxOverLeanDeg: z.number().min(50).max(88),
    maxTricepKneeAngleDeg: z.number().min(130).max(175),
  }),
  sledPush: z.object({
    minLeanDeg: z.number().min(10).max(50),
    maxLeanDeg: z.number().min(50).max(89),
  }),
  sledPull: z.object({
    maxBackRoundLeanDeg: z.number().min(30).max(75),
    minHipTravelSpan: z.number().min(0.02).max(0.25),
  }),
  rowerg: z.object({
    maxLaybackDeg: z.number().min(20).max(60),
    minFinishLeanDeg: z.number().min(4).max(28),
  }),
  farmersCarry: z.object({
    maxTorsoLeanDeg: z.number().min(6).max(38),
  }),
});

export type CoachThresholds = z.infer<typeof CoachThresholdsSchema>;

export const DEFAULT_COACH_THRESHOLDS: CoachThresholds = {
  minVisibility: HYROX_THRESHOLDS.minVisibility,
  emaAlpha: HYROX_THRESHOLDS.emaAlpha,
  restSilenceSec: HYROX_THRESHOLDS.restSilenceSec,
  wallBalls: { ...HYROX_THRESHOLDS.wallBalls },
  sandbagLunges: { ...HYROX_THRESHOLDS.sandbagLunges },
  burpeeBroadJumps: { ...HYROX_THRESHOLDS.burpeeBroadJumps },
  skierg: { ...HYROX_THRESHOLDS.skierg },
  sledPush: { ...HYROX_THRESHOLDS.sledPush },
  sledPull: { ...HYROX_THRESHOLDS.sledPull },
  rowerg: { ...HYROX_THRESHOLDS.rowerg },
  farmersCarry: { ...HYROX_THRESHOLDS.farmersCarry },
};

type SectionKey =
  | "wallBalls"
  | "sandbagLunges"
  | "burpeeBroadJumps"
  | "skierg"
  | "sledPush"
  | "sledPull"
  | "rowerg"
  | "farmersCarry";

export function mergeCoachThresholds(raw: unknown): CoachThresholds {
  if (!raw || typeof raw !== "object") return DEFAULT_COACH_THRESHOLDS;
  const r = raw as Record<string, unknown>;
  const pickSection = <K extends SectionKey>(key: K): CoachThresholds[K] => {
    const base = DEFAULT_COACH_THRESHOLDS[key];
    const incoming = r[key];
    if (!incoming || typeof incoming !== "object") return { ...base };
    return { ...base, ...(incoming as Partial<CoachThresholds[K]>) };
  };
  const candidate = {
    minVisibility:
      typeof r.minVisibility === "number"
        ? r.minVisibility
        : DEFAULT_COACH_THRESHOLDS.minVisibility,
    emaAlpha:
      typeof r.emaAlpha === "number"
        ? r.emaAlpha
        : DEFAULT_COACH_THRESHOLDS.emaAlpha,
    restSilenceSec:
      typeof r.restSilenceSec === "number"
        ? r.restSilenceSec
        : DEFAULT_COACH_THRESHOLDS.restSilenceSec,
    wallBalls: pickSection("wallBalls"),
    sandbagLunges: pickSection("sandbagLunges"),
    burpeeBroadJumps: pickSection("burpeeBroadJumps"),
    skierg: pickSection("skierg"),
    sledPush: pickSection("sledPush"),
    sledPull: pickSection("sledPull"),
    rowerg: pickSection("rowerg"),
    farmersCarry: pickSection("farmersCarry"),
  };
  const parsed = CoachThresholdsSchema.safeParse(candidate);
  return parsed.success ? parsed.data : DEFAULT_COACH_THRESHOLDS;
}

export interface ThresholdDiffItem {
  path: string;
  before: number;
  after: number;
}

export function diffCoachThresholds(
  before: CoachThresholds,
  after: CoachThresholds,
): ThresholdDiffItem[] {
  const diffs: ThresholdDiffItem[] = [];
  for (const key of ["minVisibility", "emaAlpha", "restSilenceSec"] as const) {
    if (before[key] !== after[key]) {
      diffs.push({ path: key, before: before[key], after: after[key] });
    }
  }
  const sections = [
    "wallBalls",
    "sandbagLunges",
    "burpeeBroadJumps",
    "skierg",
    "sledPush",
    "sledPull",
    "rowerg",
    "farmersCarry",
  ] as const;
  for (const section of sections) {
    const bObj = before[section] as Record<string, number>;
    const aObj = after[section] as Record<string, number>;
    for (const k of Object.keys(bObj)) {
      if (bObj[k] !== aObj[k]) {
        diffs.push({ path: `${section}.${k}`, before: bObj[k], after: aObj[k] });
      }
    }
  }
  return diffs;
}
