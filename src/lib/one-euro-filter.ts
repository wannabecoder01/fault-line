/**
 * One-Euro Filter (Casiez et al., CHI 2012) tuned for normalized [0..1] gym pose landmarks.
 * Smooths out single-frame jitter when holding still while staying responsive on fast reps.
 */

class LowPassFilter {
  private y: number | null = null;
  private s: number | null = null;

  filterWithAlpha(value: number, alpha: number): number {
    if (this.y === null || this.s === null) {
      this.s = value;
    } else {
      this.s = alpha * value + (1 - alpha) * this.s;
    }
    this.y = value;
    return this.s;
  }

  last(): number {
    return this.s ?? this.y ?? 0;
  }

  hasValue(): boolean {
    return this.y !== null;
  }

  reset() {
    this.y = null;
    this.s = null;
  }
}

function smoothingFactor(te: number, cutoff: number): number {
  const r = 2 * Math.PI * cutoff * te;
  return r / (r + 1);
}

class OneEuroScalar {
  private xFilter = new LowPassFilter();
  private dxFilter = new LowPassFilter();
  private lastTs: number | null = null;

  constructor(
    private minCutoff: number,
    private beta: number,
    private dCutoff: number,
  ) {}

  filter(value: number, timestampSec: number): number {
    if (this.lastTs === null) {
      this.lastTs = timestampSec;
      this.dxFilter.filterWithAlpha(0, 1);
      return this.xFilter.filterWithAlpha(value, 1);
    }

    const rawDt = timestampSec - this.lastTs;
    // Ignore duplicate or slightly backward timestamps on variable-framerate iOS video.
    if (rawDt <= 0.001) {
      return this.xFilter.last();
    }

    const te = Math.max(1 / 60, Math.min(0.2, rawDt));
    this.lastTs = timestampSec;

    const rawDx = this.xFilter.hasValue()
      ? (value - this.xFilter.last()) / te
      : 0;
    // Clamp outlier velocity spikes so a single noisy MediaPipe frame cannot break smoothing.
    const dx = Math.max(-4, Math.min(4, rawDx));
    const edx = this.dxFilter.filterWithAlpha(dx, smoothingFactor(te, this.dCutoff));
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    return this.xFilter.filterWithAlpha(value, smoothingFactor(te, cutoff));
  }

  reset() {
    this.xFilter.reset();
    this.dxFilter.reset();
    this.lastTs = null;
  }
}

export interface LandmarkPoint {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export class PoseOneEuroFilter {
  private filters: Array<[OneEuroScalar, OneEuroScalar, OneEuroScalar]> = [];

  constructor(
    private minCutoff = 1.0,
    private beta = 0.015,
    private dCutoff = 1.0,
  ) {}

  filter(pose: LandmarkPoint[], timestampSec: number): LandmarkPoint[] {
    if (this.filters.length !== pose.length) {
      this.filters = pose.map(() => [
        new OneEuroScalar(this.minCutoff, this.beta, this.dCutoff),
        new OneEuroScalar(this.minCutoff, this.beta, this.dCutoff),
        new OneEuroScalar(this.minCutoff, this.beta, this.dCutoff),
      ]);
    }

    return pose.map((lm, i) => {
      const [fx, fy, fz] = this.filters[i];
      return {
        x: fx.filter(lm.x, timestampSec),
        y: fy.filter(lm.y, timestampSec),
        z: fz.filter(lm.z, timestampSec),
        visibility: lm.visibility,
      };
    });
  }

  reset() {
    this.filters = [];
  }
}
