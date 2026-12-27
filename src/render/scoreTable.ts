/**
 * The scorer's table at the far end of the court: a referee sitting behind it, and a flip-card
 * stand either side showing the score. Low enough that the crowd is seen over it. When a score
 * changes its card flips by itself, top leaf over bottom, like a club scoreboard.
 */
import * as THREE from 'three';
import { Figure } from './figure';
import { DISPLAY, FAR_END, brandTexture, canvas, hex, tex } from './textures';

const INK = 0x3b2f4a, CREAM = 0xfffaf5, PEACH = 0xffb3a7, LAVENDER = 0xb8a4f0;
const CARD = { w: 0.84, h: 0.96, y: 0.86 };
/** The cards are the only score during a match, so they are sized to be read from the near end. */
const BIG = 1.38;
/** Just in front of the far boards. */
const Z = FAR_END - 0.12;
const FLIP = 0.45;

/** Half a card: a plane whose texture is the top or bottom of the number's canvas. */
function half(map: THREE.Texture, top: boolean) {
  const g = new THREE.PlaneGeometry(CARD.w, CARD.h / 2);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) / 2 + (top ? 0.5 : 0));
  g.translate(0, (top ? 1 : -1) * CARD.h / 4, 0);
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map }));
}

class FlipCard {
  group = new THREE.Group();
  private leaf = new THREE.Group();
  private now;
  private was;
  private shown = -1;
  private before = -1;
  private t = 1;

  constructor(private color: number) {
    const face = () => { const { c, g } = canvas(256, 292); return { g, map: tex(c) }; };
    this.now = face(); this.was = face();
    const ink = new THREE.MeshLambertMaterial({ color: INK }), g = this.group;
    const back = new THREE.Mesh(new THREE.BoxGeometry(CARD.w + 0.12, CARD.h + 0.12, 0.05), ink);
    back.position.z = -0.035;
    g.add(back);
    // An easel: two legs in front and a prop behind.
    for (const [x, z, tilt] of [[-0.3, 0, 0], [0.3, 0, 0], [0, -0.22, 0.3]] as const) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, CARD.y), ink);
      leg.position.set(x, -CARD.y / 2, z - 0.04); leg.rotation.x = tilt;
      g.add(leg);
    }
    for (const x of [-0.2, 0.2]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.014, 6, 14), new THREE.MeshLambertMaterial({ color: CREAM }));
      ring.position.set(x, CARD.h / 2 + 0.02, 0); ring.rotation.y = Math.PI / 2;
      g.add(ring);
    }
    // Behind the leaf: the new top and the old bottom. On it: the old top, and the new bottom on its back.
    const under = half(this.was.map, false), over = half(this.was.map, true), next = half(this.now.map, false);
    next.rotation.x = Math.PI; next.position.z = -0.004;
    this.leaf.add(over, next);
    this.leaf.position.z = 0.012;
    const seam = new THREE.Mesh(new THREE.PlaneGeometry(CARD.w, 0.012), new THREE.MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.45 }));
    seam.position.z = 0.03;
    g.add(half(this.now.map, true), under, this.leaf, seam);
    // The number is redrawn once its font has loaded.
    void document.fonts?.load(`400 40px 'DM Serif Display'`).then(() => { this.draw(this.now, this.shown); this.draw(this.was, this.before); }).catch(() => {});
  }

  private draw(f: { g: CanvasRenderingContext2D; map: THREE.Texture }, n: number) {
    const { g } = f, { width: w, height: h } = g.canvas;
    g.fillStyle = hex(this.color); g.fillRect(0, 0, w, h);
    g.fillStyle = '#3b2f4a14'; g.fillRect(0, h * 0.42, w, h * 0.08);
    g.fillStyle = hex(INK); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.font = `400 ${n > 9 ? 214 : 262}px ${DISPLAY}`;
    if (n >= 0) g.fillText(String(n), w / 2, h / 2 + (n > 9 ? 74 : 92));
    f.map.needsUpdate = true;
  }

  show(n: number, dt: number) {
    if (n !== this.shown) {
      // A new match starts from its score; only a point won flips the card.
      const flip = n === this.shown + 1 && this.shown >= 0;
      this.before = flip ? this.shown : n; this.shown = n;
      this.draw(this.was, this.before); this.draw(this.now, n);
      this.t = flip ? 0 : 1;
    }
    this.t = Math.min(1, this.t + dt / FLIP);
    // Falls faster as it goes, like a card let go.
    this.leaf.rotation.x = Math.PI * this.t * this.t;
  }
}

export class ScoreTable {
  group = new THREE.Group();
  private you = new FlipCard(PEACH);
  private them = new FlipCard(LAVENDER);
  private ref: Figure;
  /** Where the realistic referee sits, low enough that the cloth hides the legs. */
  static readonly SEAT = { x: 0, y: -0.27, z: Z - 0.42 };

  constructor() {
    const g = this.group;
    g.position.z = Z;
    this.you.group.position.set(-1.76, CARD.y * BIG, 0); this.them.group.position.set(1.76, CARD.y * BIG, 0);
    this.you.group.scale.setScalar(BIG); this.them.group.scale.setScalar(BIG);
    // Turned in a little, towards the player reading them.
    this.you.group.rotation.set(-0.12, 0.1, 0); this.them.group.rotation.set(-0.12, -0.1, 0);
    const cloth = new THREE.MeshLambertMaterial({ color: CREAM });
    const front = new THREE.MeshBasicMaterial({ map: brandTexture(['@'], '#fffaf5', '#3b2f4a', 512, 180, '#b8a4f0') });
    const table = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.68, 0.5), [cloth, cloth, cloth, cloth, front, cloth]);
    table.position.y = 0.34;
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.02, 0.24), new THREE.MeshLambertMaterial({ color: PEACH }));
    pad.position.set(0.5, 0.69, 0.04); pad.rotation.y = 0.2;
    this.ref = new Figure({ shirt: 0x1b2340, shorts: 0x1b2340, skin: 0xc68a63, hair: 0x2a1d14, shoes: 0x111111, trim: PEACH });
    this.ref.sit();
    this.ref.root.position.set(0, -0.22, -0.42); this.ref.root.rotation.y = Math.PI;
    this.ref.root.scale.setScalar(0.86);
    g.add(this.you.group, this.them.group, table, pad, this.ref.root);
  }

  /** The realistic crowd brings its own referee. */
  set cartoon(on: boolean) { this.ref.root.visible = on; }

  update(score: { p: number; a: number }, dt: number) {
    this.you.show(score.p, dt);
    this.them.show(score.a, dt);
  }
}
