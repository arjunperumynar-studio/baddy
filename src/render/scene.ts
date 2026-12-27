/** Renders a match: the arena, both players, the shuttle and the depth cues around it. */
import * as THREE from 'three';
import { speed, type V3 } from '../sim/physics';
import { REACH, type Game } from '../sim/game';

import { Arena, makeNet } from './arena';
import { Figure, type Avatar, type Look } from './figure';
import { featherTexture } from './textures';
import type { Athlete } from './athlete';
import { Stage, type Region } from './stage';
import type { ShuttleHome } from './shuttleHome';
import { castFor, polished, type AthleteId, type PlayerLook } from './style';

// Sorbet: peach is you, lavender the opponent, mint means in, coral means out.
const PEACH = 0xff9f90, LAV = 0xa58ee8, MINT = 0x3fbf8f, CORAL = 0xe8735f, INK = 0x3b2f4a, GOLD = 0xffcf6e;

const YOU: [Look, number] = [{ shirt: PEACH, shorts: INK, skin: 0xe8b48f, hair: 0x2a1d14, shoes: 0xffffff, trim: 0xfffaf5, band: 0xfffaf5, eye: 0x8a5a3c, grip: 0xb8a4f0, accent: 0xb8a4f0 }, 0x8f76de];

export class Scene {
  renderer: THREE.WebGLRenderer;
  camera = new THREE.PerspectiveCamera(46, 1, 0.1, 200);
  scene = new THREE.Scene();
  arena = new Arena();
  /** Camera distance: 1 is the default framing; below is closer, above further away. */
  zoom = 1;
  portrait = false;
  /** Debug: fixed camera position and look-at point, for close-ups in tests. */
  debugCam: { pos: [number, number, number]; look: [number, number, number] } | null = null;
  /**
   * One figure per player slot, team p first. Partners wear their side's kit with their own skin
   * and hair, so the four read as two pairs. Slots a match doesn't use are hidden.
   */
  private figs: Avatar[] = [
    new Figure(...YOU),
    new Figure({ shirt: PEACH, shorts: INK, skin: 0x8d5a3b, hair: 0x5a3420, shoes: 0xffffff, trim: 0xfffaf5, eye: 0x5a3a2a, grip: 0xb8a4f0, accent: 0xb8a4f0 }, 0x8f76de),
    new Figure({ shirt: LAV, shorts: INK, skin: 0xa86f4c, hair: 0x111111, shoes: polished ? INK : 0xffffff, trim: 0xfffaf5, eye: 0x6a4fb0, grip: 0xffb3a7, accent: 0xffb3a7 }, CORAL),
    new Figure({ shirt: LAV, shorts: INK, skin: 0xf0c8a0, hair: 0x8a5a2b, shoes: polished ? INK : 0xffffff, trim: 0xfffaf5, eye: 0x4f7fb0, grip: 0xffb3a7, accent: 0xffb3a7 }, CORAL),
  ];
  private cartoons = [...this.figs];
  /** The realistic player asked for in each figure's place, or null for the cartoon. */
  private wanted: (AthleteId | null)[] = [null, null, null, null];
  private player: PlayerLook = 'cartoon';
  /** Drawn instead of the match while the Character page is open. */
  private stage: Stage | null = null;
  /** Drawn instead of the match while the home screen is the scrolling one. */
  home: ShuttleHome | null = null;
  /** The match hasn't been drawn with its current cast, so its shaders and textures aren't on the graphics chip yet. */
  private cold = true;
  private shuttle = new THREE.Group();
  private tmp = new THREE.Vector3();
  private shadow: THREE.Mesh;
  private serveMark = new THREE.Group();
  private serveGlow = 0;
  private drop: THREE.Line;
  private trail: THREE.Mesh;
  private trailPts: THREE.Vector3[] = [];
  private aimMark: THREE.Mesh;
  private landMark: THREE.Group;
  private reach: THREE.Mesh;
  private target = new THREE.Vector3(0, 0, -1.6);
  private shake = 0;
  private aspect = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    // Only the shuttle home's lamp casts real shadows; the match draws its own.
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.85;
    this.scene.background = new THREE.Color(this.arena.sky);
    this.scene.fog = new THREE.Fog(this.arena.sky, ...this.arena.fog);
    this.scene.add(this.arena.group, makeNet(0, 0));
    this.scene.add(...this.figs.map((f) => f.root));

    // Shuttle: cork and a feathered skirt, built along +y so it can point along its flight.
    const cork = new THREE.Mesh(new THREE.SphereGeometry(0.034, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), new THREE.MeshLambertMaterial({ color: 0xf5efe0 }));
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.03, 0.02, 14), new THREE.MeshLambertMaterial({ color: CORAL }));
    band.position.y = -0.012;
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.065, 0.085, 16, 1, true), new THREE.MeshLambertMaterial({ map: featherTexture(), side: THREE.DoubleSide, transparent: true, opacity: 0.96 }));
    skirt.position.y = -0.06;
    this.shuttle.add(cork, band, skirt);
    this.shuttle.scale.setScalar(1.7);
    this.scene.add(this.shuttle);

    // Depth cues: a crisp shadow straight below, a faint drop line down to it, and the trail.
    this.shadow = flat(new THREE.CircleGeometry(0.1, 20), INK, 0.55);
    this.drop = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.3 }));
    this.trail = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, vertexColors: true }));
    this.trail.frustumCulled = false;
    this.aimMark = flat(new THREE.RingGeometry(0.2, 0.28, 32), CORAL, 0.85);
    // Expected landing: a ring with a cross, mint when it lands in, coral when it's going out.
    this.landMark = new THREE.Group();
    this.landMark.add(flat(new THREE.RingGeometry(0.26, 0.34, 32), 0xffffff, 0.9));
    const cross = flat(new THREE.PlaneGeometry(0.42, 0.05), 0xffffff, 0.9);
    const cross2 = cross.clone(); cross2.rotation.z = Math.PI / 2;
    this.landMark.add(cross, cross2);
    this.reach = flat(new THREE.RingGeometry(REACH - 0.04, REACH, 48), 0xffffff, 0.5);
    // Whoever is serving stands in a gold circle.
    this.serveMark.add(flat(new THREE.RingGeometry(0.62, 0.74, 48), GOLD, 1), flat(new THREE.CircleGeometry(0.62, 48), GOLD, 1));
    this.serveMark.position.y = 0.011;
    // Not tone mapped, so the gold stays bright on the mint mat.
    for (const m of this.serveMark.children) ((m as THREE.Mesh).material as THREE.MeshBasicMaterial).toneMapped = false;
    this.scene.add(this.serveMark, this.shadow, this.drop, this.trail, this.aimMark, this.landMark, this.reach);
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.aspect = w / h;
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Court lighting: soft, normal or bright (tone-mapping exposure). */
  setLighting(level: 'soft' | 'normal' | 'bright') {
    this.renderer.toneMappingExposure = level === 'soft' ? 0.85 : level === 'normal' ? 1.0 : 1.15;
  }

  toScreen(p: V3, w: number, h: number) {
    const v = new THREE.Vector3(p.x, p.y, p.z).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h };
  }

  /**
   * Sets who you play as, and with it the look of everyone else. Realistic models are downloaded
   * the first time they are needed; the cartoons play on until each is ready. Rejects if your own
   * player can't be loaded, and puts the cartoons back.
   */
  async setPlayer(look: PlayerLook) {
    this.player = look;
    if (look === 'cartoon') {
      this.arena.setRealistic(false).catch(() => {});
      for (let i = 0; i < 4; i++) void this.cast(i, null);
      return;
    }
    // Drop partners from the last choice; they are asked for again when a doubles match is drawn.
    for (const i of [1, 3]) void this.cast(i, null);
    const crew = castFor(look);
    // Yours first, so the player you picked doesn't wait behind the rest.
    try { await this.cast(0, crew[0]); } catch (e) {
      if (this.player === look) await this.setPlayer('cartoon');
      throw e;
    }
    if (this.player !== look) return;
    const extra = (p: Promise<void>) => p.catch((e) => console.warn('Part of the realistic look failed to load', e));
    await Promise.all([extra(this.cast(2, crew[2])), extra(this.arena.setRealistic(true))]);
  }

  /** Puts a realistic player (or the cartoon, for null) in one figure's place. */
  private async cast(i: number, id: AthleteId | null) {
    if (this.wanted[i] === id) return;
    this.wanted[i] = id;
    let next = this.cartoons[i]!;
    if (id) {
      const { loadAthlete } = await import('./athlete');
      const athlete: Athlete = await loadAthlete(id, i !== 0);
      if (this.wanted[i] !== id) { athlete.dispose(); return; }
      next = athlete;
    }
    const old = this.figs[i]!;
    if (old === next) return;
    this.scene.remove(old.root);
    if (old !== this.cartoons[i]) (old as Athlete).dispose();
    this.figs[i] = next;
    this.scene.add(next.root);
    this.cold = true;
  }

  /** Clears the canvas for the Character page, whose characters are its own copies. */
  openStage(region: () => Region, tint: string) {
    this.closeStage();
    this.stage = new Stage(async (id) => {
      if (id === 'cartoon') return new Figure(...YOU);
      const { loadAthlete } = await import('./athlete');
      return loadAthlete(id, true);
    }, region, tint);
    return this.stage;
  }

  closeStage() { this.stage?.dispose(); this.stage = null; }

  kick(amount: number) { this.shake = Math.max(this.shake, amount); }

  render(g: Game, aim: { x: number; z: number } | null, dt: number, opts: { attract: boolean; markers: boolean }) {
    if (this.stage) { this.stage.render(this.renderer, dt); return; }
    if (this.home && opts.attract) {
      // Draw the match once underneath whenever its cast changes, so starting one doesn't stall.
      if (this.cold) this.drawMatch(g, aim, dt, opts);
      this.home.render(this.renderer, dt);
      return;
    }
    this.drawMatch(g, aim, dt, opts);
  }

  private drawMatch(g: Game, aim: { x: number; z: number } | null, dt: number, opts: { attract: boolean; markers: boolean }) {
    this.cold = false;
    const P = g.P, sh = g.sh, t = g.t;
    this.arena.update(performance.now() / 1000, dt, g.score);

    // Camera: raised behind the baseline, drifting a little with the player and the shuttle but
    // always wide enough to see the whole far court.
    const tall = this.aspect < 1;
    const fx = opts.attract ? Math.sin(t * 0.15) * 2.5 : P.x * 0.22 + sh.p.x * 0.18;
    const fz = opts.attract ? -1.6 : -1.6 + THREE.MathUtils.clamp(sh.p.z, -6, 6) * 0.07;
    const k = 1 - Math.exp(-dt * 3);
    this.target.x += (fx - this.target.x) * k;
    this.target.z += (fz - this.target.z) * k;
    const z = this.zoom;
    const off = tall ? new THREE.Vector3(0, 10.4, 12.8) : new THREE.Vector3(0, 6.6, 14.6);
    if (opts.attract) off.set(Math.sin(t * 0.1) * 6, 7.5, 16);
    this.camera.fov = tall ? 68 : 44;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(this.target.x * 0.6 + off.x * z, off.y * z, this.target.z + 1.6 + off.z * z);
    this.camera.lookAt(this.target.x, 0, this.target.z + (tall ? 1.4 : 0));
    // Shake slides the camera after it has aimed, so the whole picture moves, not just the parallax.
    if (this.shake > 0) {
      this.camera.translateX((Math.random() - 0.5) * this.shake);
      this.camera.translateY((Math.random() - 0.5) * this.shake);
      this.shake = Math.max(0, this.shake - dt * 1.1);
    }
    if (this.debugCam) { this.camera.position.set(...this.debugCam.pos); this.camera.lookAt(...this.debugCam.look); }

    // Figures follow slots by team: the near pair uses the first two, the far pair the last two.
    const figFor = (slot: number) => {
      const pl = g.players[slot]!, mates = g.teammates(pl.team);
      return this.figs[(pl.team === 'p' ? 0 : 2) + mates.indexOf(pl)]!;
    };
    // A high shuttle coming in: the receiver's free hand points at it.
    const tracking = (side: 'p' | 'a', b: { x: number; z: number }) => sh.live && sh.lastHitter !== side && sh.p.y > 1.7
      && Math.hypot(sh.p.x - b.x, sh.p.z - b.z) < 4.5 && Math.sign(sh.p.z || 1) === (side === 'p' ? 1 : -1) ? this.tmp.set(sh.p.x, sh.p.y, sh.p.z) : null;
    if (g.format === 'doubles' && this.player !== 'cartoon' && this.wanted[0]) {
      const crew = castFor(this.player);
      for (const i of [1, 3]) if (!this.wanted[i]) this.cast(i, crew[i]!).catch((e) => console.warn('Player model failed to load', e));
    }
    for (const f of this.figs) f.root.visible = false;
    for (const pl of g.players) {
      const f = figFor(pl.slot);
      f.root.visible = true;
      f.holding = sh.held && g.serverSlot === pl.slot;
      f.track = tracking(pl.team, pl.body);
      f.pose(pl.body, t, pl.team === 'p' ? 1 : -1, dt);
    }

    // Shuttle, pointed cork-first along its flight; a badly struck one tumbles.
    const s = sh.p;
    this.shuttle.position.set(s.x, s.y, s.z);
    if (sh.held) {
      // Before the serve the server holds it in the free hand, cork down.
      figFor(g.serverSlot).handWorld(this.shuttle.position);
      this.shuttle.position.y -= 0.06;
      this.shuttle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0));
    }
    const sp = speed(sh.v);
    if (sp > 0.5) {
      const dir = new THREE.Vector3(sh.v.x, sh.v.y, sh.v.z).normalize();
      this.shuttle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      if (sh.wobble > 0 && sh.live) {
        const w = sh.wobble * 0.9;
        this.shuttle.rotateX(Math.sin(t * 31) * w);
        this.shuttle.rotateZ(Math.cos(t * 23) * w);
      }
    }
    this.shadow.position.set(s.x, 0.015, s.z);
    this.shadow.scale.setScalar(1 + s.y * 0.12);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.25, 0.65 - s.y * 0.05);
    const dpos = this.drop.geometry.attributes.position as THREE.BufferAttribute;
    dpos.setXYZ(0, s.x, s.y, s.z); dpos.setXYZ(1, s.x, 0.02, s.z); dpos.needsUpdate = true;
    this.drop.visible = sh.live;

    // On while the server holds the shuttle, then it opens out and fades once the serve is struck.
    this.serveGlow = sh.held ? Math.min(1, this.serveGlow + dt / 0.2) : Math.max(0, this.serveGlow - dt / 0.5);
    this.serveMark.visible = opts.markers && this.serveGlow > 0;
    const at = g.serverPlayer.body;
    if (sh.held) this.serveMark.position.set(at.x, 0.011, at.z);
    this.serveMark.scale.setScalar(sh.held ? 1 : 1.3 - 0.3 * this.serveGlow);
    this.serveMark.children.forEach((m, i) => (((m as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = this.serveGlow * (i ? 0.25 : 1)));

    // Ribbon trail coloured by pace: white soft, amber drive, red smash.
    if (sh.live) this.trailPts.push(new THREE.Vector3(s.x, s.y, s.z));
    else if (sh.held) this.trailPts.length = 0;
    if (this.trailPts.length > 24) this.trailPts.shift();
    this.updateTrail(sp);

    // Expected landing of the current flight.
    const L = sh.landing;
    const showLand = opts.markers && sh.live && !!L;
    this.landMark.visible = showLand;
    if (showLand && L) {
      this.landMark.position.set(L.x, 0.02, L.z);
      const pulse = 1 + Math.sin(performance.now() / 120) * 0.08;
      this.landMark.scale.setScalar(pulse);
      const c = sh.landingIn ? (sh.lastHitter !== g.me.team ? MINT : 0xffffff) : CORAL;
      this.landMark.children.forEach((m) => ((m as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHex(c));
    } else if (!sh.live && !sh.held && L) {
      // After it lands, keep the mark where it fell for a moment.
      this.landMark.visible = true;
      this.landMark.position.set(s.x, 0.02, s.z);
      this.landMark.scale.setScalar(1);
    }
    // In doubles the reach ring stays on, faint, so you can tell yourself from your partner.
    const incoming = sh.live && sh.lastHitter !== g.me.team;
    this.reach.visible = opts.markers && (incoming || g.format === 'doubles');
    (this.reach.material as THREE.MeshBasicMaterial).opacity = incoming ? 0.5 : 0.28;
    this.reach.position.set(P.x, 0.018, P.z);
    this.reach.scale.setScalar(g.level.reach / REACH);
    this.aimMark.visible = !!aim;
    if (aim) this.aimMark.position.set(aim.x, 0.022, aim.z);
    this.renderer.render(this.scene, this.camera);
  }

  private updateTrail(sp: number) {
    const pts = this.trailPts, n = pts.length;
    if (n < 2) { this.trail.visible = false; return; }
    this.trail.visible = true;
    const pos = new Float32Array(n * 2 * 3), col = new Float32Array(n * 2 * 3), idx: number[] = [];
    const c = new THREE.Color(sp > 22 ? CORAL : sp > 13 ? 0xffc35a : 0xffffff);
    const right = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const p = pts[i]!, q = pts[Math.min(n - 1, i + 1)]!, r = pts[Math.max(0, i - 1)]!;
      right.subVectors(q, r).cross(new THREE.Vector3(0, 1, 0)).normalize();
      if (!isFinite(right.x)) right.set(1, 0, 0);
      const w = 0.035 * (i / n);
      const f = i / n;
      for (const [j, sgn] of [[0, -1], [1, 1]] as const) {
        const o = (i * 2 + j) * 3;
        pos[o] = p.x + right.x * w * sgn; pos[o + 1] = p.y + (j ? w : -w); pos[o + 2] = p.z + right.z * w * sgn;
        col[o] = c.r * f; col[o + 1] = c.g * f; col[o + 2] = c.b * f;
      }
      if (i < n - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const geo = this.trail.geometry;
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    (this.trail.material as THREE.MeshBasicMaterial).blending = THREE.AdditiveBlending;
  }
}

function flat(geo: THREE.BufferGeometry, color: number, opacity: number) {
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}
