/** The 3D court: a night arena with a navy court, white lines, a lime player and a coral opponent. */
import * as THREE from 'three';
import { COURT, speed, type V3 } from '../sim/physics';
import type { Body, Game } from '../sim/game';

const LIME = 0xc6f432, CORAL = 0xff6b5a, NAVY = 0x14306b, NIGHT = 0x070d22;

export class Scene {
  renderer: THREE.WebGLRenderer;
  camera = new THREE.PerspectiveCamera(46, 1, 0.1, 200);
  scene = new THREE.Scene();
  private player: Figure;
  private opp: Figure;
  private shuttle = new THREE.Group();
  private shadow: THREE.Mesh;
  private trail: THREE.Line;
  private trailPts: THREE.Vector3[] = [];
  private marker: THREE.Mesh;
  private landMark: THREE.Mesh;
  private shake = 0;
  private landT = -9;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene.background = new THREE.Color(NIGHT);
    this.scene.fog = new THREE.Fog(NIGHT, 22, 48);
    this.scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x0a0f24, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(3, 12, 6);
    this.scene.add(sun);

    // Floor, court and lines.
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshLambertMaterial({ color: 0x0b1533 }));
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);
    const court = new THREE.Mesh(new THREE.PlaneGeometry(COURT.doublesHalfW * 2 + 1.2, COURT.halfL * 2 + 1.6), new THREE.MeshLambertMaterial({ color: NAVY }));
    court.rotation.x = -Math.PI / 2;
    court.position.y = 0.002;
    this.scene.add(court);
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const line = (x1: number, z1: number, x2: number, z2: number) => {
      const w = 0.04, len = Math.hypot(x2 - x1, z2 - z1) + w;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 === x2 ? w : len, x1 === x2 ? len : w), lineMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set((x1 + x2) / 2, 0.004, (z1 + z2) / 2);
      this.scene.add(m);
    };
    const W = COURT.doublesHalfW, S = COURT.halfW, L = COURT.halfL, SL = COURT.shortLine;
    for (const x of [-W, -S, S, W]) line(x, -L, x, L);
    for (const z of [-L, L, -SL, SL, -(L - 0.76), L - 0.76]) line(-W, z, W, z);
    line(0, SL, 0, L);
    line(0, -SL, 0, -L);

    // Net and posts.
    const net = new THREE.Mesh(
      new THREE.PlaneGeometry(W * 2, 0.76),
      new THREE.MeshBasicMaterial({ color: 0xdfe8ff, transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
    );
    net.position.set(0, COURT.netH - 0.38, 0);
    this.scene.add(net);
    const tape = new THREE.Mesh(new THREE.BoxGeometry(W * 2, 0.05, 0.02), lineMat);
    tape.position.set(0, COURT.netH, 0);
    this.scene.add(tape);
    for (const x of [-W, W]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, COURT.netH), new THREE.MeshLambertMaterial({ color: 0xdddddd }));
      post.position.set(x, COURT.netH / 2, 0);
      this.scene.add(post);
    }

    this.player = new Figure(LIME);
    this.opp = new Figure(CORAL);
    this.scene.add(this.player.root, this.opp.root);

    // Shuttle: cork ball and feather skirt, built along +y so it can be pointed along its flight.
    const cork = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.09, 14, 1, true), new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
    skirt.position.y = -0.055;
    skirt.rotation.x = Math.PI;
    this.shuttle.add(cork, skirt);
    this.shuttle.scale.setScalar(1.6);
    this.scene.add(this.shuttle);
    this.shadow = disc(0.09, 0x000000, 0.45);
    this.scene.add(this.shadow);
    this.trail = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
    this.scene.add(this.trail);
    this.marker = ring(0.22, 0.3, LIME);
    this.landMark = ring(0.12, 0.2, 0xffffff);
    this.scene.add(this.marker, this.landMark);
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Keep the whole court in view on tall screens too.
    this.camera.fov = w / h < 1.2 ? 66 : 46;
    this.camera.updateProjectionMatrix();
  }

  /** Projects a world point to CSS pixels on the canvas. */
  toScreen(p: V3, w: number, h: number) {
    const v = new THREE.Vector3(p.x, p.y, p.z).project(this.camera);
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, behind: v.z > 1 };
  }

  kick(amount: number) { this.shake = Math.max(this.shake, amount); }

  showLanding(at: V3) { this.landMark.position.set(at.x, 0.01, at.z); this.landT = performance.now(); }

  render(g: Game, preview: { x: number; z: number } | null, dt: number) {
    const P = g.P;
    // Raised camera behind the baseline, drifting with the player.
    const cx = P.x * 0.3;
    this.camera.position.set(cx + (Math.random() - 0.5) * this.shake, 6.4 + (Math.random() - 0.5) * this.shake, 12.6 + Math.max(0, P.z - 5) * 0.3);
    this.camera.lookAt(cx * 0.5, 0, -1.6);
    this.shake = Math.max(0, this.shake - dt * 1.5);

    this.player.pose(P, g.t, 1);
    this.opp.pose(g.A, g.t, -1);

    const s = g.sh.p;
    this.shuttle.position.set(s.x, s.y, s.z);
    const sp = speed(g.sh.v);
    if (sp > 0.5) {
      const dir = new THREE.Vector3(g.sh.v.x, g.sh.v.y, g.sh.v.z).normalize();
      this.shuttle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    }
    this.shadow.position.set(s.x, 0.006, s.z);
    this.shadow.scale.setScalar(1 + s.y * 0.15);

    // Trail coloured by pace: white soft, amber drive, red smash.
    if (g.sh.live) this.trailPts.push(new THREE.Vector3(s.x, s.y, s.z));
    else if (g.sh.held) this.trailPts.length = 0;
    if (this.trailPts.length > 26) this.trailPts.shift();
    this.trail.geometry.setFromPoints(this.trailPts);
    (this.trail.material as THREE.LineBasicMaterial).color.set(sp > 22 ? 0xff4a3d : sp > 13 ? 0xffb020 : 0xffffff);

    this.marker.visible = !!preview;
    if (preview) this.marker.position.set(preview.x, 0.012, preview.z);
    const age = (performance.now() - this.landT) / 1000;
    this.landMark.visible = age < 1.5;
    (this.landMark.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - age / 1.5);
    this.renderer.render(this.scene, this.camera);
  }
}

function disc(r: number, color: number, opacity: number) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 20), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}
function ring(r1: number, r2: number, color: number) {
  const m = new THREE.Mesh(new THREE.RingGeometry(r1, r2, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.visible = false;
  return m;
}

/** A low-poly player: body, head and a racket arm that swings. */
class Figure {
  root = new THREE.Group();
  private body = new THREE.Group();
  private arm = new THREE.Group();

  constructor(color: number) {
    const mat = new THREE.MeshLambertMaterial({ color });
    const skin = new THREE.MeshLambertMaterial({ color: 0xf1c7a1 });
    const dark = new THREE.MeshLambertMaterial({ color: 0x1b1f33 });
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.7, 10), mat);
    torso.position.y = 1.15;
    const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.8, 10), dark);
    legs.position.y = 0.4;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), skin);
    head.position.y = 1.68;
    this.body.add(torso, legs, head);
    // Racket arm on the right shoulder, pivoting there.
    this.arm.position.set(0.24, 1.42, 0);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.6, 6), skin);
    upper.position.y = 0.3;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.4, 6), dark);
    shaft.position.y = 0.8;
    const head2 = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.014, 6, 20), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    head2.position.y = 1.1;
    this.arm.add(upper, shaft, head2);
    this.body.add(this.arm);
    this.root.add(this.body);
    const shadow = disc(0.35, 0x000000, 0.35);
    shadow.position.y = 0.005;
    this.root.add(shadow);
  }

  /** facing: 1 looks towards -z (the player), -1 towards +z (the opponent). */
  pose(b: Body, t: number, facing: number) {
    this.root.position.set(b.x, 0, b.z);
    this.root.rotation.y = facing === 1 ? 0 : Math.PI;
    const since = t - b.swingT;
    const jump = t - b.jumpT;
    this.body.position.y = jump < 0.45 ? Math.sin((jump / 0.45) * Math.PI) * 0.45 : 0;
    // Lean into the run.
    this.body.rotation.x = -b.vz * facing * 0.04;
    this.body.rotation.z = -b.vx * facing * 0.04;
    // Swing: racket back over the shoulder, then whipped forward and down.
    let a: number;
    if (since < 0.08) a = -0.4 - (since / 0.08) * 0.6;
    else if (since < 0.3) a = -1.0 + ((since - 0.08) / 0.22) * 2.6;
    else if (since < 0.6) a = 1.6 - ((since - 0.3) / 0.3) * 1.8;
    else a = -0.2;
    this.arm.rotation.x = a;
    this.arm.rotation.z = -0.35;
  }
}
