/**
 * How a player is really moving, read from where they are rather than from the velocity they want.
 * A player held at a wall, nudged by a partner or standing between points has a velocity but goes
 * nowhere, and legs driven by it would run on the spot.
 */
const TAU = 0.05;
/** Further than this in one frame is a reset between points, not a run. */
const JUMP = 0.6;

export class Motion {
  vx = 0; vz = 0;
  /** Acceleration, m/s², smoothed enough to lean by. */
  ax = 0; az = 0;
  private x = NaN; private z = NaN;

  update(p: { x: number; z: number }, dt: number) {
    const dx = p.x - this.x, dz = p.z - this.z;
    this.x = p.x; this.z = p.z;
    if (dt <= 0) return;
    if (!(Math.hypot(dx, dz) < JUMP)) { this.vx = this.vz = this.ax = this.az = 0; return; }
    const k = 1 - Math.exp(-dt / TAU), px = this.vx, pz = this.vz;
    this.vx += (dx / dt - px) * k; this.vz += (dz / dt - pz) * k;
    const ka = 1 - Math.exp(-dt / 0.09);
    this.ax += ((this.vx - px) / dt - this.ax) * ka; this.az += ((this.vz - pz) / dt - this.az) * ka;
  }
}
