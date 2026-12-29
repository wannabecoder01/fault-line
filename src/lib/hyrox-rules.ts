/**
 * Official HYROX 8-station standards, penalty rules, plain-English coaching
 * tips, common mistakes, and critical pose thresholds for Fault Line.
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
  commonMistakes: string[];
  timeSavingTips: string[];
  checklist: HyroxRuleChecklistItem[];
}

export interface HyroxGeneralTrap {
  id: string;
  title: string;
  penalty: string;
  detail: string;
}

/**
 * Balanced, structure-first thresholds tuned from 59 real iPhone sessions
 * across all 8 stations:
 * - Accounts for real phone camera angles & 2D perspective foreshortening
 * - Gives credit for solid overall movement flow instead of harsh single-point cutoffs
 * - Still catches clear structural faults (half squats, chest collapse, no floor touch, etc.)
 */
export const HYROX_THRESHOLDS = {
  minVisibility: 0.4,
  emaAlpha: 0.35,
  restSilenceSec: 3.5,

  wallBalls: {
    squatDepthMargin: -0.04,      // Camera-angle tolerant hip-vs-knee margin
    maxBottomKneeAngleDeg: 112,   // Real 2D parallel from 45 deg phone angles reads ~100-112 deg
    minHipDropTorsoRatio: 0.28,   // Relative vertical drop from standing (self-calibrates!)
    minStandKneeAngleDeg: 148,    // Counts fast continuous bounce-tempo reps reliably
    minOverheadWristMargin: 0.02, // Catches obvious low throws without penalizing wall angle
    maxTorsoLeanDeg: 50,          // Allows athletic front-loaded squat lean; flags clear fold
    minRepDurationSec: 0.45,
  },
  sandbagLunges: {
    maxLungeKneeAngleDeg: 130,    // Detects lunges cleanly even in short walking clips
    maxFloorGapRatio: 0.58,       // Camera-friendly back-knee proximity check
    minExtensionAngleDeg: 152,    // Counts steps cleanly without missing fast walkers
    maxTorsoLeanDeg: 38,          // Allows natural balance lean carrying sandbag
    minRepDurationSec: 0.45,
  },
  burpeeBroadJumps: {
    maxBottomHeightRatio: 0.52,   // Works from 45 deg as well as strict side angles
    minStandingHeightRatio: 0.68, // Reliable rep cycle reset
    maxStaggeredAnkleRatio: 0.72, // Ignores minor perspective offset between feet
    minRepDurationSec: 0.75,
  },
  skierg: {
    minHingeDeg: 18,              // Catches very stiff arm-only pulling
    maxOverLeanDeg: 78,           // Allows full deep athletic hinge without false spam
    maxTricepKneeAngleDeg: 158,   // Straight legs + hands pushed far behind hips
  },
  sledPush: {
    minLeanDeg: 26,               // Catches standing nearly upright
    maxLeanDeg: 82,               // Allows strong low sled drive
  },
  sledPull: {
    maxBackRoundLeanDeg: 56,      // Allows athletic sit-back pulling
    minHipTravelSpan: 0.06,       // Flags standing completely planted pulling only with arms
  },
  rowerg: {
    maxLaybackDeg: 42,            // Normal strong finish lean hits ~30-38 deg
    minFinishLeanDeg: 10,         // Catches staying completely vertical
  },
  farmersCarry: {
    maxTorsoLeanDeg: 20,          // Ignores minor phone tilt & natural walking motion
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
    penaltySummary: "Wait for judge before leaving",
    cameraAngleTip: "Film from the side so your hands, back, hips, and knees are in view.",
    whatWeTrack: [
      "Whether you pull with your hips and body weight — not just your arms.",
      "How low you bend forward on every pull.",
      "Pull speed so you don't gas out on Station 1.",
    ],
    verifyManually: [
      "Screen hits exactly 1,000 m.",
      "Raise your hand and wait for the judge to clear you.",
    ],
    commonMistakes: [
      "Pulling mostly with your arms and triceps instead of bending your knees and hips.",
      "Pushing the handles way behind your legs instead of stopping beside your thighs.",
      "Going way too fast at the start and burning out before Sled Push.",
    ],
    timeSavingTips: [
      "Reach tall at the top, bend your knees, and drop your body weight into every pull.",
      "Stop your hands right beside your thighs — pushing further back wastes energy.",
      "Keep a steady rhythm you can hold without losing your breath.",
    ],
    checklist: [
      { id: "ski-feet", label: "Keep both feet planted on the platform", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "ski-finish", label: "Hit 1,000 m, raise arm, wait for judge OK", penaltyRisk: "DQ risk", autoChecked: false },
      { id: "ski-chalk", label: "No chalk allowed here", penaltyRisk: "+2 min", autoChecked: false },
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
    cameraAngleTip: "Film from a wide side angle showing your whole body and the sled.",
    whatWeTrack: [
      "How low and forward you lean into the sled.",
      "Whether your hips pop up higher than your shoulders.",
      "Steady pushing posture across the set.",
    ],
    verifyManually: [
      "The entire sled crosses every line completely.",
      "The sled stays upright inside your lane.",
    ],
    commonMistakes: [
      "Standing too upright and pushing up instead of forward.",
      "Letting your hips rise too high or your lower back sag.",
      "Taking huge lunging steps that make your feet slip.",
    ],
    timeSavingTips: [
      "Get low into the poles with your chest close and keep your back straight.",
      "Take short, quick steps and push through the middle of your foot.",
      "Take one quick 5-second breath at the turns instead of stopping mid-lane.",
    ],
    checklist: [
      { id: "sp-line", label: "Push the whole sled past every line", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "sp-upright", label: "Keep the sled upright", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "sp-lane", label: "Stay inside your lane", penaltyRisk: "Warning / +15s", autoChecked: false },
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
    cameraAngleTip: "Film from the side so we can see you walk backward inside the box.",
    whatWeTrack: [
      "Whether you actually walk backward using your legs and space.",
      "If your back rounds or collapses forward while pulling.",
      "Standing in one spot and pulling only with your arms.",
    ],
    verifyManually: [
      "Feet and rope stay inside your box lines.",
      "Entire sled crosses the line before you switch sides.",
    ],
    commonMistakes: [
      "Standing in one spot and yanking the rope with only your arms.",
      "Not walking all the way back to use the full box space.",
      "Letting loose rope bunch up under your feet.",
    ],
    timeSavingTips: [
      "Grab the rope, drop your hips, lean back slightly, and walk backward with your legs.",
      "Use all the space inside your box on every single pull.",
      "Keep loose rope neat off to the side so you don't trip on it.",
    ],
    checklist: [
      { id: "spl-box", label: "Keep feet and pulling inside your box", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "spl-line", label: "Pull the whole sled past the line", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "spl-chalk", label: "Chalk is allowed here", penaltyRisk: "Allowed", autoChecked: false },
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
    cameraAngleTip: "Film from the side with room to see the floor drop and your landing feet.",
    whatWeTrack: [
      "Getting all the way down flat at the bottom of each burpee.",
      "Landing with both feet lined up side by side.",
      "Standing up cleanly before jumping forward.",
    ],
    verifyManually: [
      "Chest and thighs touch the floor every rep.",
      "Hands stay behind your toe line on each setup.",
    ],
    commonMistakes: [
      "Stopping halfway down without touching chest and thighs to the floor.",
      "Landing uneven with one foot ahead of the other.",
      "Losing balance at the start or crashing down hard on your knees.",
    ],
    timeSavingTips: [
      "Step your feet up smoothly instead of jumping up when you're tired.",
      "Do steady medium jumps — huge max jumps tire your legs fast.",
      "Breathe out hard on every jump to keep a calm rhythm.",
    ],
    checklist: [
      { id: "bbj-floor", label: "Chest and thighs touch the floor", penaltyRisk: "Warning / +15s", autoChecked: true },
      { id: "bbj-feet", label: "Jump and land with both feet even", penaltyRisk: "Warning / +15s", autoChecked: true },
      { id: "bbj-hands", label: "Keep hands behind your toe line", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "bbj-lane", label: "Finish all 80 m inside your lane", penaltyRisk: "Warning / +15s", autoChecked: false },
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
    penaltySummary: "Stay seated until judge OK",
    cameraAngleTip: "Film strictly from the side showing the seat, back, knees, and handle.",
    whatWeTrack: [
      "Leaning too far back at the end of each stroke.",
      "Sitting too straight and pulling with just your arms.",
      "Stroke speed so you pace evenly.",
    ],
    verifyManually: [
      "Monitor clearly shows 1,000 m.",
      "Stay seated until the judge tells you to get up.",
    ],
    commonMistakes: [
      "Leaning way too far back at the end — wastes energy and slows you down.",
      "Pulling with your arms first before pushing with your legs.",
      "Rushing fast, short strokes instead of smooth, strong ones.",
    ],
    timeSavingTips: [
      "Go in order every pull: Legs first, then body lean, then arms.",
      "Slide forward slowly to catch your breath — push hard only on the pull back.",
      "Keep a calm, steady pace so your legs aren't fried for lunges.",
    ],
    checklist: [
      { id: "row-seated", label: "Stay seated until 1,000 m and judge OK", penaltyRisk: "Major / DQ risk", autoChecked: false },
      { id: "row-chalk", label: "No chalk allowed here", penaltyRisk: "+2 min", autoChecked: false },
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
    cameraAngleTip: "Film from a slight front-side angle showing shoulders, torso, and walking pace.",
    whatWeTrack: [
      "Leaning forward or swaying side to side while walking.",
      "Keeping shoulders steady and posture tall.",
    ],
    verifyManually: [
      "Set kettlebells down gently — no tossing or dropping.",
      "Both handles cross the finish line before letting go.",
    ],
    commonMistakes: [
      "Leaning side to side or hunching your shoulders forward.",
      "Taking big steps that swing the weights and tire your grip.",
      "Dropping the weights hard instead of placing them down.",
    ],
    timeSavingTips: [
      "Stand tall, look straight ahead, and take short, quick steps.",
      "Keep your shoulders pulled down away from your ears.",
      "If your grip burns, take one planned 5-second rest instead of dropping repeatedly.",
    ],
    checklist: [
      { id: "fc-arms", label: "Keep arms straight at your sides", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "fc-drops", label: "Put weights down calmly — no dropping", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "fc-finish", label: "Carry both handles past the line", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "fc-chalk", label: "Chalk is allowed here", penaltyRisk: "Allowed", autoChecked: false },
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
    cameraAngleTip: "Film straight from the side showing head to floor and your back knee.",
    whatWeTrack: [
      "Back knee getting all the way down to the floor on every step.",
      "Standing completely upright between steps.",
      "Chest collapsing forward over your front knee.",
    ],
    verifyManually: [
      "Sandbag stays on both shoulders (never dropped to hands/ground).",
      "Switch legs strictly left-right every step.",
    ],
    commonMistakes: [
      "Stopping your back knee an inch above the floor (causes +15s penalty).",
      "Not standing all the way tall between reps before the next lunge.",
      "Leaning your chest forward over your front leg.",
    ],
    timeSavingTips: [
      "Pause for a split second standing straight tall on every step — avoids silly warnings.",
      "Tap your back knee gently so you save your legs for Wall Balls.",
      "Keep looking straight ahead to stop your chest from dropping.",
    ],
    checklist: [
      { id: "sl-knee", label: "Back knee touches the floor every rep", penaltyRisk: "Warning / +15s", autoChecked: true },
      { id: "sl-lockout", label: "Stand fully tall between steps", penaltyRisk: "Warning / +15s", autoChecked: true },
      { id: "sl-bag", label: "Keep sandbag on both shoulders", penaltyRisk: "Warning / +15s", autoChecked: false },
      { id: "sl-alt", label: "Alternate legs every single step", penaltyRisk: "Warning / +15s", autoChecked: false },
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
    penaltySummary: "Instant No-Rep (repeat rep)",
    cameraAngleTip: "Film from a 45° side angle showing hips, knees, ankles, and arms overhead.",
    whatWeTrack: [
      "Squatting low enough so your hips go clearly below your knees.",
      "Pushing your arms all the way up on the throw.",
      "Keeping your chest upright instead of falling forward.",
    ],
    verifyManually: [
      "Ball hits the target line every single rep.",
      "Catch the ball cleanly — don't let it bounce off the floor.",
    ],
    commonMistakes: [
      "Stopping squats an inch too high — instant no-rep.",
      "Dropping your hands low on the catch and throwing off-balance.",
      "Leaning your chest too far forward on the way down.",
    ],
    timeSavingTips: [
      "Break the 100 reps into small sets early (like 20s) before you completely stop.",
      "Start squatting as soon as you catch the ball — don't wait and pause.",
      "Squat 1 inch lower than you think so tired reps still count.",
    ],
    checklist: [
      { id: "wb-depth", label: "Hips clearly below knees every squat", penaltyRisk: "No-Rep", autoChecked: true },
      { id: "wb-ext", label: "Stand tall and push arms straight up", penaltyRisk: "No-Rep", autoChecked: true },
      { id: "wb-target", label: "Ball hits the target every rep", penaltyRisk: "No-Rep", autoChecked: false },
      { id: "wb-catch", label: "Clean catch — no floor bounce", penaltyRisk: "No-Rep", autoChecked: false },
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
    title: "Wrong IN / OUT gate",
    penalty: "+2 min",
    detail: "Always enter through IN and leave through OUT.",
  },
  {
    id: "trap-order",
    title: "Wrong station order",
    penalty: "+3 min / DQ",
    detail: "First time adds 3 minutes. Second time is disqualification.",
  },
  {
    id: "trap-chalk",
    title: "Chalk at the wrong station",
    penalty: "+2 min",
    detail: "Use chalk ONLY at Sled Pull and Farmer's Carry.",
  },
  {
    id: "trap-lap",
    title: "Missing a run lap",
    penalty: "+3–7 min / DQ",
    detail: "Missing a lap adds 3–7 minutes. Skipping a full run is DQ.",
  },
  {
    id: "trap-leave",
    title: "Leaving SkiErg or RowErg early",
    penalty: "DQ risk",
    detail: "Wait until 1,000 m shows AND the judge clears you.",
  },
];
