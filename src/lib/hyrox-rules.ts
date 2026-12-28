/**
 * Official HYROX 8-station standards, penalty rules, time-saving coaching
 * guidelines, and deterministic pose thresholds for Fault Line.
 *
 * Stations 4, 7, 8 use strict penalty-risk rep checks.
 * Stations 1, 2, 3, 5, 6 use movement-efficiency & pacing analysis to help
 * athletes save race time while highlighting floor-tape / monitor / judge rules.
 */

export type HyroxStationId =
  | "skierg"
  | "sled-push"
  | "sled-pull"
  | "burpee-broad-jumps"
  | "rowerg"
  | "farmers-carry"
  | "sandbag-lunges"
  | "wall-balls";

export type AnalysisMode = "penalty_check" | "efficiency_coach";

export type HyroxPenaltyType = "no_rep" | "warning_15s" | "time_or_dq";

export interface HyroxRuleChecklistItem {
  id: string;
  label: string;
  penaltyRisk: string;
  autoChecked: boolean;
}

export interface HyroxStation {
  id: HyroxStationId;
  order: number;
  name: string;
  shortName: string;
  distanceOrReps: string;
  analysisMode: AnalysisMode;
  penaltyType: HyroxPenaltyType;
  penaltySummary: string;
  cameraAngleTip: string;
  whatWeTrack: string[];
  verifyManually: string[];
  timeSavingTips: string[];
  checklist: HyroxRuleChecklistItem[];
}

export interface HyroxGeneralTrap {
  id: string;
  title: string;
  penalty: string;
  detail: string;
}

export const HYROX_THRESHOLDS = {
  minVisibility: 0.4,
  emaAlpha: 0.35,
  restSilenceSec: 3.5,

  wallBalls: {
    squatDepthMargin: -0.015,
    maxBottomKneeAngleDeg: 102,
    minStandKneeAngleDeg: 152,
    minOverheadWristMargin: 0.08,
    minRepDurationSec: 0.65,
  },
  sandbagLunges: {
    maxLungeKneeAngleDeg: 118,
    maxFloorGapRatio: 0.55,
    minExtensionAngleDeg: 154,
    maxTorsoLeanDeg: 34,
    minRepDurationSec: 0.6,
  },
  burpeeBroadJumps: {
    maxBottomHeightRatio: 0.48,
    minStandingHeightRatio: 0.68,
    maxStaggeredAnkleRatio: 0.72,
    minRepDurationSec: 0.9,
  },
  skierg: {
    minHingeDeg: 18,
    maxOverLeanDeg: 62,
  },
  sledPush: {
    minLeanDeg: 22,
    maxLeanDeg: 58,
  },
  sledPull: {
    maxBackRoundLeanDeg: 52,
  },
  rowerg: {
    maxLaybackDeg: 38,
    minFinishLeanDeg: 10,
  },
  farmersCarry: {
    maxTorsoLeanDeg: 16,
  },
} as const;

export const HYROX_STATIONS: HyroxStation[] = [
  {
    id: "skierg",
    order: 1,
    name: "SkiErg",
    shortName: "SkiErg",
    distanceOrReps: "1,000 m",
    analysisMode: "efficiency_coach",
    penaltyType: "time_or_dq",
    penaltySummary: "Leaving early before judge confirms risks DQ",
    cameraAngleTip: "Film from a side angle showing hands, shoulders, hips, and knees.",
    whatWeTrack: [
      "Hip-hinge rhythm and torso snap for stronger, cheaper pulls.",
      "Stroke cadence to avoid redlining early on Station 1.",
      "Consistent upright recovery instead of hanging heavy on the arms.",
    ],
    verifyManually: [
      "Monitor hits exactly 1,000 m.",
      "Raise your arm and wait for judge release before stepping off.",
    ],
    timeSavingTips: [
      "Think 'abs down, hips back' — pull with bodyweight, not just triceps.",
      "Target a controlled 28–36 strokes/min so you enter Sled Push fresh.",
      "Use the brief return upward to exhale and reset your grip high.",
    ],
    checklist: [
      { id: "ski-feet", label: "Keep both feet planted on the SkiErg platform", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "ski-finish", label: "Hit 1,000 m, raise arm, wait for judge confirmation", penaltyRisk: "DQ risk", autoChecked: false },
      { id: "ski-chalk", label: "Zero chalk allowed at SkiErg", penaltyRisk: "+2 min", autoChecked: false },
    ],
  },
  {
    id: "sled-push",
    order: 2,
    name: "Sled Push",
    shortName: "Sled Push",
    distanceOrReps: "50 m",
    analysisMode: "efficiency_coach",
    penaltyType: "warning_15s",
    penaltySummary: "1st fault: Warning · Repeat: +15s",
    cameraAngleTip: "Film from a wide side angle showing shoulders, back angle, hips, and knees.",
    whatWeTrack: [
      "Forward body lean angle (optimal power drive without losing traction).",
      "Straight back / hip alignment so force transfers into the sled.",
      "Stepping rhythm consistency across your push interval.",
    ],
    verifyManually: [
      "Entire sled (including plates) crosses every turn & finish line tape.",
      "Sled stays upright inside your lane.",
    ],
    timeSavingTips: [
      "Lock arms straight against the poles (or bend low chest-close) and drive through your midfoot.",
      "Take short, steady choppy steps — avoid lunging too far forward where heels slip.",
      "Plan quick 5-second breath breaks at turns rather than stalling mid-lane.",
    ],
    checklist: [
      { id: "sp-line", label: "Entire sled including plates completely crosses every line", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "sp-upright", label: "Keep sled upright (right it immediately if tipped)", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "sp-lane", label: "Stay inside your assigned lane", penaltyRisk: "Warning / +15s", autoChecked: false },
    ],
  },
  {
    id: "sled-pull",
    order: 3,
    name: "Sled Pull",
    shortName: "Sled Pull",
    distanceOrReps: "50 m",
    analysisMode: "efficiency_coach",
    penaltyType: "warning_15s",
    penaltySummary: "1st fault: Warning · Repeat: +15s",
    cameraAngleTip: "Film from a side angle showing your back posture, hips, knees, and rope pull path.",
    whatWeTrack: [
      "Torso hinge & lower-back stability under load.",
      "Pull cadence & back-step rhythm efficiency.",
      "Excessive hunching/arm-only pulling when fatigue hits.",
    ],
    verifyManually: [
      "Feet and rope stay strictly inside your athlete box/lane tape.",
      "Full sled clears the turn/finish line before switching sides.",
    ],
    timeSavingTips: [
      "Walk backward using your hips and legs instead of pure hand-over-hand bicep pulling.",
      "Keep the rope tidy beside your feet — tangled rope steals easy seconds.",
      "Use allowed chalk lightly right before grabbing the rope.",
    ],
    checklist: [
      { id: "spl-box", label: "Feet and rope pulling stay inside your designated box", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "spl-line", label: "Entire sled clears marker line before turning", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "spl-chalk", label: "Chalk is permitted at Sled Pull", penaltyRisk: "Allowed", autoChecked: false },
    ],
  },
  {
    id: "burpee-broad-jumps",
    order: 4,
    name: "Burpee Broad Jumps",
    shortName: "Burpee Jumps",
    distanceOrReps: "80 m",
    analysisMode: "penalty_check",
    penaltyType: "warning_15s",
    penaltySummary: "1st fault: Warning · Repeat: +15s",
    cameraAngleTip: "Film from a side angle with room to see floor drop and landing feet.",
    whatWeTrack: [
      "Bottom floor drop: shoulders/hips reach close to floor plane.",
      "Two-foot landing alignment heuristic (flags major staggered feet).",
      "Rep pace & fatigue drop-off across the interval.",
    ],
    verifyManually: [
      "Chest and thighs physically touch the floor.",
      "Hands stay behind toes line on each setup.",
    ],
    timeSavingTips: [
      "Step up smoothly instead of exploding to your feet when heart rate spikes.",
      "Aim for consistent medium broad jumps — huge max jumps blow up your calves.",
      "Exhale forcefully on the takeoff to keep breathing rhythmic.",
    ],
    checklist: [
      { id: "bbj-floor", label: "Chest and thighs clearly touch the floor", penaltyRisk: "Warning / +15s", autoChecked: true },
      { id: "bbj-feet", label: "Two-foot takeoff & parallel landing (no major stagger)", penaltyRisk: "Warning / +15s", autoChecked: true },
      { id: "bbj-hands", label: "Hands stay behind/beside toes line on setup", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "bbj-lane", label: "Finish full 80 m inside your lane", penaltyRisk: "Warning / +15s", autoChecked: false },
    ],
  },
  {
    id: "rowerg",
    order: 5,
    name: "RowErg",
    shortName: "RowErg",
    distanceOrReps: "1,000 m",
    analysisMode: "efficiency_coach",
    penaltyType: "time_or_dq",
    penaltySummary: "Standing before 1,000 m + judge release risks DQ",
    cameraAngleTip: "Film from a strict side angle showing seat position, back lean, knees, and stroke path.",
    whatWeTrack: [
      "Torso layback range (flags wasted over-leaning backward).",
      "Stroke rate rhythm (strokes/min) for even 1,000 m splits.",
      "Upright recovery posture & fatigue consistency.",
    ],
    verifyManually: [
      "Monitor clearly shows 1,000 m before stopping.",
      "Remain seated until the judge verbally clears you.",
    ],
    timeSavingTips: [
      "Sequence every stroke cleanly: Legs → Body → Arms, then Arms → Body → Legs.",
      "Aim for a calm 24–28 SPM — frantic short pulls waste oxygen without faster splits.",
      "Use the recovery slide to catch your breath before Lunges.",
    ],
    checklist: [
      { id: "row-seated", label: "Stay seated until 1,000 m AND judge clears you", penaltyRisk: "Major / DQ risk", autoChecked: false },
      { id: "row-chalk", label: "Zero chalk allowed at RowErg", penaltyRisk: "+2 min", autoChecked: false },
    ],
  },
  {
    id: "farmers-carry",
    order: 6,
    name: "Farmer's Carry",
    shortName: "Farmer's Carry",
    distanceOrReps: "200 m",
    analysisMode: "efficiency_coach",
    penaltyType: "warning_15s",
    penaltySummary: "1st fault: Warning · Repeat: +15s",
    cameraAngleTip: "Film from a front-side 45° angle showing shoulders, torso uprightness, and stride.",
    whatWeTrack: [
      "Upright torso stability (flags leaning/swaying under load).",
      "Steady stride cadence to protect grip stamina.",
      "Posture fatigue changes across the carry segment.",
    ],
    verifyManually: [
      "Weights set down calmly (no violent tossing/dropping).",
      "Both kettlebell handles completely cross the finish line.",
    ],
    timeSavingTips: [
      "Walk briskly with short, quick footsteps — long strides make kettlebells swing and wreck grip.",
      "Pack your shoulders down and keep eyes up 10–15 meters ahead.",
      "If grip fades, take one intentional 5-second drop instead of 4 frantic micro-drops.",
    ],
    checklist: [
      { id: "fc-arms", label: "Arms remain extended at your sides", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "fc-drops", label: "Set kettlebells down calmly — no tossing/dropping", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "fc-finish", label: "Both handles cross the finish line before release", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "fc-chalk", label: "Chalk is permitted at Farmer's Carry", penaltyRisk: "Allowed", autoChecked: false },
    ],
  },
  {
    id: "sandbag-lunges",
    order: 7,
    name: "Sandbag Lunges",
    shortName: "Sandbag Lunges",
    distanceOrReps: "100 m",
    analysisMode: "penalty_check",
    penaltyType: "warning_15s",
    penaltySummary: "1st fault: Warning · Repeat: +15s",
    cameraAngleTip: "Film from a straight side angle showing head to floor and trailing knee.",
    whatWeTrack: [
      "Trailing knee descends close to floor plane on every step.",
      "Full hip and knee extension at the top between reps.",
      "Forward torso collapse under fatigue.",
    ],
    verifyManually: [
      "Sandbag remains supported across both shoulders.",
      "Strict alternating legs across the full 100 m.",
    ],
    timeSavingTips: [
      "Keep a slight rhythm pause standing tall — rushing lockouts causes avoidable +15s warnings.",
      "Tap the trailing knee gently (don't crash) to save quad energy for Wall Balls.",
      "Breathe in on the step down, exhale sharply standing through the front heel.",
    ],
    checklist: [
      { id: "sl-knee", label: "Trailing knee clearly touches the floor every step", penaltyRisk: "Warning / +15s", autoChecked: true },
      { id: "sl-lockout", label: "Full hip & knee extension upright between steps", penaltyRisk: "Warning / +15s", autoChecked: true },
      { id: "sl-bag", label: "Sandbag supported across both shoulders", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "sl-alt", label: "Strictly alternating legs every rep", penaltyRisk: "Warning / +15s", autoChecked: false },
    ],
  },
  {
    id: "wall-balls",
    order: 8,
    name: "Wall Balls",
    shortName: "Wall Balls",
    distanceOrReps: "100 reps",
    analysisMode: "penalty_check",
    penaltyType: "no_rep",
    penaltySummary: "Instant No-Rep (no warning — repeat rep)",
    cameraAngleTip: "Film from a 45° side angle showing hips, knees, ankles, and overhead arms.",
    whatWeTrack: [
      "Squat depth: hip crease clearly drops below top of knees.",
      "Full hip/knee extension and overhead throw release.",
      "Borderline depth reps flagged as No-Rep risks.",
    ],
    verifyManually: [
      "Ball strikes the official vertical target zone (9 ft / 10 ft).",
      "Clean catch without rebounding off the floor.",
    ],
    timeSavingTips: [
      "Break 100 reps intentionally (e.g., 25-20-20-20-15) before hitting total failure.",
      "Drop straight into the next squat as you catch — bounce timing saves huge energy.",
      "Go 1 inch deeper than you think necessary so tired reps never get no-repped.",
    ],
    checklist: [
      { id: "wb-depth", label: "Hip crease clearly below top of knees every squat", penaltyRisk: "No-Rep", autoChecked: true },
      { id: "wb-ext", label: "Full hip/knee extension and overhead throw", penaltyRisk: "No-Rep", autoChecked: true },
      { id: "wb-target", label: "Ball hits designated vertical target zone", penaltyRisk: "No-Rep", autoChecked: false },
      { id: "wb-catch", label: "Clean catch — no floor rebound reps", penaltyRisk: "No-Rep", autoChecked: false },
    ],
  },
];

export const HYROX_STATION_MAP: Record<HyroxStationId, HyroxStation> =
  HYROX_STATIONS.reduce(
    (acc, s) => {
      acc[s.id] = s;
      return acc;
    },
    {} as Record<HyroxStationId, HyroxStation>,
  );

export const HYROX_GENERAL_TRAPS: HyroxGeneralTrap[] = [
  {
    id: "trap-arch",
    title: "Wrong Roxzone IN / OUT arch",
    penalty: "+2 min",
    detail: "Always enter through IN and exit through OUT.",
  },
  {
    id: "trap-order",
    title: "Station out of order",
    penalty: "+3 min / DQ",
    detail: "First wrong station adds 3 minutes; second offense is DQ.",
  },
  {
    id: "trap-chalk",
    title: "Unauthorized chalk",
    penalty: "+2 min",
    detail: "Allowed ONLY at Sled Pull and Farmer's Carry.",
  },
  {
    id: "trap-lap",
    title: "Missing a run lap",
    penalty: "+3–7 min / DQ",
    detail: "Missing a lap adds 3–7 min; missing a full 1 km run block is DQ.",
  },
  {
    id: "trap-leave",
    title: "Leaving SkiErg / RowErg early",
    penalty: "DQ risk",
    detail: "Wait for 1,000 m on screen AND explicit judge confirmation.",
  },
];
