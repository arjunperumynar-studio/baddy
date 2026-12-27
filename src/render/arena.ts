/**
 * The venue: a converted warehouse hosting a tournament. A lit show court in the middle with
 * advertising boards and an umpire's chair, a bank of seating with a crowd behind the far end, and
 * practice courts either side where other players are mid-rally. Built once; only the crowd moves.
 */
import * as THREE from 'three';
import { COURT } from '../sim/physics';
import { Figure, type Look, type Pose } from './figure';
import { FAR_END, MAT_L, MAT_W, brandTexture, courtMaterial, floorTexture, netTexture, wallTexture, windowTexture } from './textures';
import { VENUE, polished } from './style';
import { Fans, type Seat } from './fans';
import type { People } from './people';
import { ScoreTable } from './scoreTable';
import { glasshouse, lantern, rooftop, seaside, type StandOpts, type VenueBuild } from './venues';

const HALL = { x: 30, zBack: -30, zFront: 24, h: 14 };
const SIDE_X = [-19, -9.6, 9.6, 19];
const HALL_STANDS: StandOpts = { rows: 9, w: 15, z0: FAR_END - 2.2, depth: 0.85, rise: 0.48, colors: [0xf4d6cb, 0xe8beb1], rail: 0xd9b6ab };

const LOOKS: Look[] = [
  { shirt: 0xfffaf5, shorts: 0x3b2f4a, skin: 0xe8b48f, hair: 0x2a1d14, shoes: 0xffffff, trim: 0xffb3a7 },
  { shirt: 0x7fc8f8, shorts: 0xffffff, skin: 0xa86f4c, hair: 0x111111, shoes: 0x3b2f4a },
  { shirt: 0xffcf6e, shorts: 0x3b2f4a, skin: 0xf1c7a1, hair: 0x6b3b1d, shoes: 0xffffff },
  { shirt: 0xb8a4f0, shorts: 0x3b2f4a, skin: 0xc68a63, hair: 0x111111, shoes: 0xffffff },
  { shirt: 0x6fcfa5, shorts: 0xffffff, skin: 0x8d5a3b, hair: 0x111111, shoes: 0x3b2f4a },
  { shirt: 0xf7a99b, shorts: 0x3b2f4a, skin: 0xf3d2b5, hair: 0xd9b26a, shoes: 0xffffff },
];

export class Arena {
  group = new THREE.Group();
  private crowd: { body: THREE.InstancedMesh; head: THREE.InstancedMesh; seats: Seat[] } | null = null;
  private fans: Fans | null = null;
  private seats: Seat[] = [];
  private umpireFig: Figure | null = null;
  private table = new ScoreTable();
  private people: People | null = null;
  private realistic = false;
  private venue: VenueBuild | null = null;
  /** Background and fog colour for the scene, and the fog's near and far distances. */
  sky = 0xfbe6dc;
  fog: [number, number] = [34, 80];
  private extras: { fig: Figure; pose: Pose; facing: number; period: number; off: number }[] = [];
  private excite = 0;
  private m4 = new THREE.Matrix4();

  constructor() {
    const g = this.group;
    g.add(this.table.group);
    const build = { glasshouse, lantern, rooftop, seaside }[VENUE as 'glasshouse'];
    if (build) {
      this.venue = build(g);
      this.sky = this.venue.sky; this.fog = this.venue.fog;
      this.showCourt();
      this.boards(false);
      this.stands(this.venue.stands);
      this.umpire();
      return;
    }
    // Floor, walls, roof.
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(HALL.x * 2, HALL.zFront - HALL.zBack), new THREE.MeshLambertMaterial({ map: floorTexture(HALL.x * 2, HALL.zFront - HALL.zBack) }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = (HALL.zFront + HALL.zBack) / 2;
    g.add(floor);
    const wallMat = new THREE.MeshLambertMaterial({ map: wallTexture() });
    const winMat = new THREE.MeshBasicMaterial({ map: windowTexture() });
    const wall = (w: number, x: number, z: number, ry: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, HALL.h), wallMat);
      m.position.set(x, HALL.h / 2, z); m.rotation.y = ry; g.add(m);
      const win = new THREE.Mesh(new THREE.PlaneGeometry(w - 4, 2.2), winMat);
      win.position.set(x, HALL.h - 3, z); win.rotation.y = ry; win.translateZ(0.02); g.add(win);
    };
    wall(HALL.x * 2, 0, HALL.zBack, 0);
    wall(HALL.zFront - HALL.zBack, -HALL.x, (HALL.zFront + HALL.zBack) / 2, Math.PI / 2);
    wall(HALL.zFront - HALL.zBack, HALL.x, (HALL.zFront + HALL.zBack) / 2, -Math.PI / 2);
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(HALL.x * 2, HALL.zFront - HALL.zBack), new THREE.MeshBasicMaterial({ color: 0xf6dcd2 }));
    roof.rotation.x = Math.PI / 2; roof.position.set(0, HALL.h, (HALL.zFront + HALL.zBack) / 2);
    g.add(roof);
    this.trusses();

    // Courts: the show court, then practice courts either side.
    this.showCourt();
    const practice = courtMaterial('#c9b8f2', '#b6a3e8');
    for (const x of SIDE_X) {
      for (const z of [0]) {
        const c = new THREE.Mesh(new THREE.PlaneGeometry(MAT_W, MAT_L), practice);
        c.rotation.x = -Math.PI / 2; c.position.set(x, 0.008, z);
        g.add(c);
        g.add(net(x, z));
      }
    }
    // Practice players, two a court, swinging on their own rhythm.
    SIDE_X.forEach((x, i) => {
      for (const side of [1, -1]) {
        const look = LOOKS[(i * 2 + (side > 0 ? 0 : 1)) % LOOKS.length]!;
        const fig = new Figure(look, i % 2 ? 0xffcf6e : 0x7fc8f8);
        const pose: Pose = { x: x + (Math.random() - 0.5) * 2, z: side * (2.5 + Math.random() * 2), vx: 0, vz: 0, swingT: -9, swingShot: null, jumpT: -9 };
        this.extras.push({ fig, pose, facing: side, period: 1.4 + Math.random() * 0.6, off: Math.random() * 2 });
        g.add(fig.root);
      }
    });

    this.boards(true);
    this.stands(HALL_STANDS);
    this.umpire();
    this.lights();
  }

  private showCourt() {
    const show = new THREE.Mesh(new THREE.PlaneGeometry(MAT_W, MAT_L), courtMaterial('#8fd0b9', '#79bfa6', '#ffffff', '#ffb3a7'));
    show.rotation.x = -Math.PI / 2; show.position.y = 0.01;
    this.group.add(show);
  }

  /**
   * Swaps the cartoon crowd, umpire and practice players for the realistic crowd and an umpire
   * standing by the chair, or back. The cartoon crowd stays until the new one has loaded.
   */
  async setRealistic(on: boolean) {
    this.realistic = on;
    if (on && !this.people) {
      const { loadPeople } = await import('./people');
      const people = await loadPeople([...this.seats, { x: -(MAT_W / 2 + 0.2), y: 0, z: 1.2, ph: 0, yaw: Math.PI / 2, top: 0x2b3350 },
        { ...ScoreTable.SEAT, ph: 2, yaw: 0, top: 0x2b3350 }]);
      if (this.people || !this.realistic) { people.dispose(); return; }
      this.people = people;
      this.group.add(people.group);
    } else if (!on && this.people) {
      this.group.remove(this.people.group);
      this.people.dispose();
      this.people = null;
    }
    const cartoon = !this.people;
    this.table.cartoon = cartoon;
    if (this.fans) this.fans.group.visible = cartoon;
    if (this.crowd) this.crowd.body.visible = this.crowd.head.visible = cartoon;
    if (this.umpireFig) this.umpireFig.root.visible = cartoon;
    for (const e of this.extras) e.fig.root.visible = cartoon;
  }

  /** The crowd jumps when a rally ends; size is the rally length. */
  cheer(size: number) { this.excite = Math.min(1, 0.3 + size * 0.05); }

  update(t: number, dt: number, score: { p: number; a: number }) {
    this.table.update(score, dt);
    if (!this.people) for (const e of this.extras) {
      // A simple practice drill: swing every period, shuffle in between.
      const k = (t + e.off) % (e.period * 2);
      const mine = e.facing === 1 ? k < e.period : k >= e.period;
      const phase = k % e.period;
      if (mine && phase < dt * 1.5) { e.pose.swingT = t; e.pose.swingShot = Math.random() < 0.3 ? 'lift' : 'clear'; }
      e.pose.vx = Math.sin(t * 1.3 + e.off) * 1.2;
      e.pose.x += e.pose.vx * dt * 0.3;
      e.fig.pose(e.pose, t, e.facing, dt);
    }
    this.excite = Math.max(0, this.excite - dt * 0.35);
    this.venue?.update?.(t, this.excite);
    if (this.people) { this.people.update(t, this.excite); return; }
    if (this.fans) this.fans.update(t, this.excite);
    const c = this.crowd;
    if (!c) return;
    for (let i = 0; i < c.seats.length; i++) {
      const s = c.seats[i]!;
      const bob = Math.max(0, Math.sin(t * 9 + s.ph)) * this.excite * 0.35 + Math.sin(t * 1.5 + s.ph) * 0.015;
      this.m4.makeTranslation(s.x, s.y + 0.42 + bob, s.z);
      c.body.setMatrixAt(i, this.m4);
      this.m4.makeTranslation(s.x, s.y + 0.86 + bob, s.z);
      c.head.setMatrixAt(i, this.m4);
    }
    c.body.instanceMatrix.needsUpdate = true;
    c.head.instanceMatrix.needsUpdate = true;
  }

  private trusses() {
    const box = new THREE.BoxGeometry(1, 1, 1);
    const parts: THREE.Matrix4[] = [];
    const q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const beam = (a: THREE.Vector3, b: THREE.Vector3, th: number) => {
      p.copy(a).add(b).multiplyScalar(0.5);
      const d = b.clone().sub(a);
      s.set(th, d.length(), th);
      q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      parts.push(new THREE.Matrix4().compose(p.clone(), q.clone(), s.clone()));
    };
    for (let z = HALL.zBack + 4; z < HALL.zFront; z += 6) {
      const top = HALL.h - 0.6, bot = HALL.h - 2;
      beam(new THREE.Vector3(-HALL.x, top, z), new THREE.Vector3(HALL.x, top, z), 0.22);
      beam(new THREE.Vector3(-HALL.x, bot, z), new THREE.Vector3(HALL.x, bot, z), 0.18);
      for (let x = -HALL.x; x < HALL.x; x += 3) {
        beam(new THREE.Vector3(x, bot, z), new THREE.Vector3(x + 3, top, z), 0.08);
        beam(new THREE.Vector3(x, bot, z), new THREE.Vector3(x, top, z), 0.08);
      }
    }
    for (const x of [-HALL.x + 0.3, HALL.x - 0.3]) for (let z = HALL.zBack + 4; z < HALL.zFront; z += 6) {
      beam(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, HALL.h, z), 0.45);
    }
    const im = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial({ color: 0xf1d9d0 }), parts.length);
    parts.forEach((m, i) => im.setMatrixAt(i, m));
    this.group.add(im);
  }

  private boards(hall: boolean) {
    const g = this.group;
    const ad = brandTexture(['@', 'Open 2026', '@'], '#fffaf5', '#3b2f4a', 2048, 128, '#b8a4f0');
    const ad2 = brandTexture(['@', 'Rally on', '@'], '#ffb3a7', '#3b2f4a', 2048, 128, undefined, { skirt: '#fffaf5', cork: '#8f76de' });
    const mk = (tex: THREE.Texture, w: number, h: number, x: number, z: number, ry: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), [0, 0, 0, 0, 1, 1].map((k) => (k ? new THREE.MeshBasicMaterial({ map: tex }) : new THREE.MeshLambertMaterial({ color: 0xead2c8 }))));
      m.position.set(x, h / 2, z); m.rotation.y = ry; g.add(m);
    };
    mk(ad, 12, 0.9, 0, FAR_END - 0.6, 0);
    mk(ad2, 12, 0.9, 0, MAT_L / 2 + 0.6, Math.PI);
    for (const sx of [-1, 1]) mk(sx < 0 ? ad2 : ad, MAT_L - 1, 0.6, sx * (MAT_W / 2 + 0.5), 0, sx * Math.PI / 2 * -1);
    if (!hall) return;
    // A long banner on the back wall.
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(24, 3), new THREE.MeshBasicMaterial({ map: brandTexture(['*', '@', 'Open', '*'], '#fffaf5', '#3b2f4a', 2048, 256, '#ffb3a7') }));
    banner.position.set(0, 9.4, HALL.zBack + 0.05);
    g.add(banner);
    for (const x of [-15, 15]) {
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 5), new THREE.MeshBasicMaterial({ map: brandTexture(['*', '*'], x < 0 ? '#b8a4f0' : '#ffb3a7', '#3b2f4a', 256, 800, undefined, { skirt: '#fffaf5', cork: x < 0 ? '#ffb3a7' : '#8f76de' }), side: THREE.DoubleSide }));
      flag.position.set(x, 9.5, -12);
      g.add(flag);
    }
  }

  private stands(o: StandOpts) {
    const g = this.group;
    const { rows, z0, depth, rise, w } = o;
    const stepMat = new THREE.MeshLambertMaterial({ color: o.colors[0] });
    const edgeMat = new THREE.MeshLambertMaterial({ color: o.colors[1] });
    const seats: Seat[] = [];
    const gap = polished ? 0.62 : 0.58;
    for (let r = 0; r < rows; r++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(w, rise * (r + 1), depth), r % 2 ? stepMat : edgeMat);
      step.position.set(0, (rise * (r + 1)) / 2, z0 - r * depth);
      g.add(step);
      for (let x = -w / 2 + 0.4; x < w / 2 - 0.3; x += gap) {
        if (Math.random() < 0.14) continue;
        seats.push({ x: x + (Math.random() - 0.5) * 0.1, y: rise * (r + 1), z: z0 - r * depth - 0.1, ph: Math.random() * 6.28 });
      }
    }
    this.seats = seats;
    if (polished) {
      this.fans = new Fans(seats);
      g.add(this.fans.group);
    } else {
      const n = seats.length;
      const body = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.19, 0.22, 0.62, 7), new THREE.MeshLambertMaterial(), n);
      const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshLambertMaterial(), n);
      const shirts = [0xffb3a7, 0xb8a4f0, 0xa8d8c8, 0xfffaf5, 0xffcf6e, 0x7fc8f8, 0xf7a99b, 0xe8735f, 0x8f76de, 0x3b2f4a];
      const skins = [0xf1c7a1, 0xe8b48f, 0xc68a63, 0xa86f4c, 0x8d5a3b, 0xf3d2b5];
      const col = new THREE.Color();
      for (let i = 0; i < n; i++) {
        body.setColorAt(i, col.setHex(shirts[Math.floor(Math.random() * shirts.length)]!));
        head.setColorAt(i, col.setHex(skins[Math.floor(Math.random() * skins.length)]!));
      }
      g.add(body, head);
      this.crowd = { body, head, seats };
    }
    // Stairs to the stands at each end.
    for (const x of [-w / 2 - 0.6, w / 2 + 0.6]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1, rows * depth + 0.4), new THREE.MeshLambertMaterial({ color: o.rail }));
      rail.position.set(x, rows * rise * 0.5 + 0.5, z0 - (rows * depth) / 2);
      rail.rotation.x = Math.atan2(rows * rise, rows * depth);
      g.add(rail);
    }
  }

  private umpire() {
    const g = this.group;
    const x = -(MAT_W / 2 + 0.2);
    const metal = new THREE.MeshLambertMaterial({ color: 0xcfd6e6 });
    for (const [dx, dz] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]] as const) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.8), metal);
      leg.position.set(x + dx, 0.9, dz); g.add(leg);
    }
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.9), metal);
    seat.position.set(x, 1.8, 0); g.add(seat);
    const ump = new Figure({ shirt: 0x1b2340, shorts: 0x1b2340, skin: 0xe8b48f, hair: 0x888888, shoes: 0x111111, trim: 0xffb3a7 }, 0x1b2340);
    ump.root.position.set(x, 1.1, 0);
    ump.root.rotation.y = -Math.PI / 2;
    ump.root.scale.setScalar(0.92);
    g.add(ump.root);
    this.umpireFig = ump;
  }

  private lights() {
    const g = this.group;
    g.add(new THREE.HemisphereLight(0xfff4ee, 0xd8c2d6, 1.15));
    const key = new THREE.DirectionalLight(0xfff2e0, 1.1);
    key.position.set(-6, 14, 8);
    g.add(key);
    // Show court spotlights and their beams.
    for (const z of [-4, 4]) {
      const s = new THREE.SpotLight(0xfff4ea, 70, 30, 0.6, 0.8, 1.4);
      s.position.set(0, 11, z);
      s.target.position.set(0, 0, z * 0.6);
      g.add(s, s.target);
    }
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff2e0, transparent: true, opacity: 0.015, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const panelMat = new THREE.MeshBasicMaterial({ color: 0xfff6e6 });
    for (const cx of [0, ...SIDE_X]) {
      for (const z of [-4.5, 0, 4.5]) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.5), panelMat);
        panel.position.set(cx, HALL.h - 2.4, z);
        g.add(panel);
        if (cx === 0 && z !== 0) {
          const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 4.2, HALL.h - 2.4, 20, 1, true), beamMat);
          beam.position.set(cx, (HALL.h - 2.4) / 2, z);
          g.add(beam);
        }
      }
    }
  }
}

function net(x: number, z: number) {
  const grp = new THREE.Group();
  const W = COURT.doublesHalfW;
  const netMat = polished
    ? new THREE.MeshBasicMaterial({ map: netTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false })
    : new THREE.MeshBasicMaterial({ color: 0x3b2f4a, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, 0.76), netMat);
  mesh.position.set(0, COURT.netH - 0.38, 0);
  const tape = new THREE.Mesh(new THREE.BoxGeometry(W * 2, 0.05, 0.02), new THREE.MeshBasicMaterial({ color: polished ? 0xfffaf5 : 0xffffff }));
  tape.position.y = COURT.netH;
  grp.add(mesh, tape);
  if (polished) {
    // A faint tint behind the mesh, a soft plum edge under the tape and along the bottom cord.
    const tint = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, 0.76), new THREE.MeshBasicMaterial({ color: 0x3b2f4a, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }));
    tint.position.copy(mesh.position);
    const ink = new THREE.MeshBasicMaterial({ color: 0x75648a });
    const edge = new THREE.Mesh(new THREE.BoxGeometry(W * 2, 0.012, 0.024), ink);
    edge.position.y = COURT.netH - 0.028;
    const cord = new THREE.Mesh(new THREE.BoxGeometry(W * 2, 0.014, 0.014), ink);
    cord.position.y = COURT.netH - 0.76;
    grp.add(tint, edge, cord);
  }
  for (const px of [-W, W]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, COURT.netH), new THREE.MeshLambertMaterial({ color: 0xb8a4f0 }));
    post.position.set(px, COURT.netH / 2, 0);
    grp.add(post);
    if (polished) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshLambertMaterial({ color: 0xfffaf5 }));
      cap.position.set(px, COURT.netH + 0.03, 0);
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.05, 16), new THREE.MeshLambertMaterial({ color: 0x8f76de }));
      foot.position.set(px, 0.025, 0);
      grp.add(cap, foot);
    }
  }
  grp.position.set(x, 0, z);
  return grp;
}
export { net as makeNet };
