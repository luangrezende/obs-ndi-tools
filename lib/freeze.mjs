/** Tracks consecutive identical thumbnails of a source; reports when it has been frozen for `threshold` checks. */
export class FreezeDetector {
  constructor(threshold = 2) {
    this.threshold = threshold;
    this.reset();
  }

  reset() {
    this.last = null;
    this.repeats = 0;
  }

  /** Feed one thumbnail fingerprint; returns true when the source should be restarted. */
  observe(fingerprint) {
    this.repeats = fingerprint === this.last ? this.repeats + 1 : 0;
    this.last = fingerprint;
    if (this.repeats >= this.threshold) {
      this.reset();
      return true;
    }
    return false;
  }
}
