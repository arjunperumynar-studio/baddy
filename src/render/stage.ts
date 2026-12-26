/**
 * The Character page's own little scene: the chosen character stands in front of a plain backdrop, and
 * changing character walks one off while the next walks on. Drawn on the match's canvas, in place of
 * the match, while the page is open.
 */
import * as THREE from 'three';
import type { Avatar } from './figure';
import type { PlayerLook } from './style';

/** Brisk, and never longer than this however wide the screen is. */
const WALK = 2.3, LONGEST = 0.95;
/** Half a body and a racket, so nobody pops in or out at the edge. */
const MARGIN = 0.75;
/** Space around a standing player, metres. */
const TALL = 2.24, WIDE = 1.5;
/** The cartoon has less detail to show and a big head, so it stands a little smaller. */
const CARTOON = 0.7;
/** Turned to the camera. A quarter turn either side of it walks across. */
const FRONT = Math.PI;

interface Actor {
  id: PlayerLook;
  avatar: Avatar;
  holder: THREE.Group;
  yaw: number;
  /** Where they are going: the middle, or off to one side. */
  leaving: -1 | 0 | 1;
  speed: number;
}

export interface Region { left: number; top: number; width: number; height: number }

export class Stage {
  /** Skip the walk and swap on the spot (reduced motion). */
  still = false;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(20, 1, 0.1, 60);
  private backdrop = new THREE.Color();
  private tint = new THREE.Color();
  private ready = new Map<PlayerLook, Promise<Avatar>>();
  private actors: Actor[] = [];
  private wanted: PlayerLook | null = null;
  private shadow = softShadow();
  private half = 1.5;

  /** `make` builds a character; `region` says which part of the screen they stand in. */
  constructor(private make: (id: PlayerLook) => Promise<Avatar>, private region: () => Region, tint: string) {
    this.backdrop.set(tint); this.tint.set(tint);
    this.scene.background = this.backdrop;
    this.scene.add(new THREE.HemisphereLight(0xfffaf5, 0xf0dfe0, 2.0));
    for (const [color, power, x, y, z] of [[0xfff1e2, 1.9, -1.8, 2.4, 5], [0xffffff, 1.3, 2.5, 3, -4]] as const) {
      const d = new THREE.DirectionalLight(color, power);
      d.position.set(x, y, z);
      this.scene.add(d);
    }
  }

  /** Loads a character ahead of time, so they can walk straight on. */
  load(id: PlayerLook) {
    let p = this.ready.get(id);
    if (!p) {
      p = this.make(id).then((a) => {
        a.shadow.material = this.shadow;
        a.shadow.scale.setScalar(1.15);
        return a;
      });
      this.ready.set(id, p);
      // A failed download can be tried again.
      p.catch(() => this.ready.delete(id));
    }
    return p;
  }

  /**
   * Brings a character to the middle. `way` is the direction everyone walks: -1 left, 1 right, 0 to
   * be standing there already. The last one asked for wins; rejects if they can't be loaded.
   */
  async show(id: PlayerLook, way: -1 | 0 | 1, tint: string) {
    this.wanted = id;
    const avatar = await this.load(id);
    if (this.wanted !== id) return;
    this.tint.set(tint);
    if (this.still) way = 0;
    if (!way) { this.backdrop.copy(this.tint); for (const a of this.actors.splice(0)) this.scene.remove(a.holder); }
    for (const a of this.actors) if (a.id !== id) a.leaving = way;
    const back = this.actors.find((a) => a.id === id);
    if (back) { back.leaving = 0; return; }
    const holder = new THREE.Group();
    holder.add(avatar.root);
    if (id === 'cartoon') holder.scale.setScalar(CARTOON);
    holder.position.x = way ? -way * (this.half + MARGIN) : 0;
    this.scene.add(holder);
    this.actors.push({ id, avatar, holder, yaw: FRONT + way * Math.PI / 2, leaving: 0, speed: way ? WALK : 0 });
  }

  /** True while anyone is still on their way. */
  get moving() { return this.actors.some((a) => a.leaving || a.speed > 0.05); }

  render(renderer: THREE.WebGLRenderer, dt: number) {
    dt = Math.min(dt, 0.05);
    const size = renderer.getSize(new THREE.Vector2()), box = this.region();
    const cam = this.camera, tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    // Metres per pixel that fit a player into the region, then the camera slid so they stand in it.
    const scale = Math.max(TALL / box.height, WIDE / box.width);
    const dist = scale * size.y / (2 * tan);
    cam.aspect = size.x / size.y;
    cam.position.set(0, 1.02 + dist * 0.045, dist);
    cam.lookAt(0, 1.02, 0);
    const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    cam.setViewOffset(size.x, size.y, size.x / 2 - cx, size.y / 2 - cy, size.x, size.y);
    this.half = scale * Math.max(cx, size.x - cx);

    this.backdrop.lerp(this.tint, 1 - Math.exp(-dt * 7));
    for (const a of [...this.actors]) {
      const x = a.holder.position.x, edge = this.half + MARGIN;
      const goal = a.leaving * edge, gap = goal - x, way = Math.sign(gap);
      const there = !a.leaving && Math.abs(gap) < 0.01;
      const heading = there ? FRONT : FRONT + way * Math.PI / 2;
      // Turn to the camera over the last step rather than after it.
      const face = !a.leaving && Math.abs(gap) < 0.3 ? FRONT : heading;
      a.yaw += (face - a.yaw) * (1 - Math.exp(-dt * (face === FRONT ? 9 : 14)));
      const top = Math.max(WALK, edge / LONGEST);
      const want = there ? 0 : a.leaving ? top : Math.min(top, Math.abs(gap) * 7 + 0.15);
      // Set off once mostly turned.
      const turned = 1 - Math.min(1, Math.abs(heading - a.yaw) / (Math.PI / 2));
      a.speed = a.leaving ? Math.min(want, a.speed + dt * 14 * (0.25 + turned)) : want;
      const step = Math.min(Math.abs(gap), a.speed * dt);
      a.holder.position.x += way * step;
      a.holder.rotation.y = a.yaw;
      a.avatar.stroll(step / a.holder.scale.x, dt);
      if (a.leaving && Math.abs(gap) <= step + 1e-4) {
        this.scene.remove(a.holder);
        this.actors.splice(this.actors.indexOf(a), 1);
      }
    }
    renderer.render(this.scene, cam);
  }

  dispose() {
    this.wanted = null;
    for (const p of this.ready.values()) p.then((a) => a.dispose()).catch(() => {});
    this.ready.clear();
    this.actors.length = 0;
    this.shadow.map?.dispose(); this.shadow.dispose();
  }
}

function softShadow() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!, fade = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  fade.addColorStop(0, 'rgba(59,47,74,.5)'); fade.addColorStop(0.5, 'rgba(59,47,74,.2)'); fade.addColorStop(1, 'rgba(59,47,74,0)');
  g.fillStyle = fade; g.fillRect(0, 0, 128, 128);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
}
