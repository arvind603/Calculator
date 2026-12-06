import * as THREE from 'three';
import type { Delivery } from '../sim/delivery';
import { lbwMarks, type LbwCheck } from '../sim/drs';
import { BALL_R, STRIKER_STUMPS_Z, STUMPS_Z, STUMP_H, STUMP_HALF_W, legSign } from '../sim/field';
import type { Vec3 } from '../sim/types';

// Ball tracking for an LBW review: the path of the ball to the pad, the projected path to the stumps,
// and markers for the three criteria. The camera moves without a cut from a high view to a low view.

export type Tone = 'out' | 'notOut' | 'call';

const TONE: Record<Tone, number> = { out: 0xff3b30, notOut: 0x2ecc71, call: 0xffb020 };

/** Times (s) in the tracking sequence. The UI uses the same times. */
export const TRACK = {
  pathStart: 0.3,
  pathEnd: 2.0,
  pitchRow: 2.0,
  camMoveStart: 2.0,
  camMoveEnd: 3.1,
  impactRow: 2.7,
  projStart: 3.1,
  projEnd: 4.1,
  wicketsRow: 4.3,
  decision: 5.0,
  end: 7.2,
};

export interface TrackingData {
  path: Vec3[];
  projected: Vec3[];
  pitch: Vec3 | null;
  impact: Vec3;
  stumps: Vec3;
  tones: { pitch: Tone; impact: Tone; wickets: Tone };
  side: number;
}

export function trackingFrom(delivery: Delivery, c: LbwCheck): TrackingData {
  const path: Vec3[] = [];
  const n = 90;
  for (let i = 0; i <= n; i++) path.push(delivery.pos((c.tImpact * i) / n));
  const projected: Vec3[] = [];
  const t1 = delivery.timeAtZ(STRIKER_STUMPS_Z);
  for (let i = 0; i <= 30; i++) projected.push(delivery.pos(c.tImpact + ((t1 - c.tImpact) * i) / 30));
  const m = lbwMarks(c);
  return { path, projected, pitch: c.pitch, impact: c.impact, stumps: c.stumps, tones: { pitch: m.pitch, impact: m.impact, wickets: m.wickets }, side: legSign(c.hand) };
}

/** A curve through points, with straight parts between them (keeps the bounce sharp). */
class Polyline extends THREE.Curve<THREE.Vector3> {
  private pts: THREE.Vector3[];
  private cum: number[] = [0];
  constructor(points: Vec3[]) {
    super();
    this.pts = points.map((p) => new THREE.Vector3(p.x, Math.max(p.y, BALL_R), p.z));
    for (let i = 1; i < this.pts.length; i++) this.cum.push(this.cum[i - 1] + this.pts[i].distanceTo(this.pts[i - 1]));
  }
  getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const total = this.cum[this.cum.length - 1] || 1;
    const d = Math.min(1, Math.max(0, t)) * total;
    let i = 1;
    while (i < this.cum.length - 1 && this.cum[i] < d) i++;
    const a = this.cum[i - 1];
    const k = (d - a) / Math.max(1e-6, this.cum[i] - a);
    return target.copy(this.pts[i - 1]).lerp(this.pts[i], k);
  }
}

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const prog = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));

export class TrackingView {
  readonly group = new THREE.Group();
  private path: THREE.Mesh | null = null;
  private proj: THREE.Mesh | null = null;
  private pathCurve: Polyline | null = null;
  private projCurve: Polyline | null = null;
  private pathSegs = 120;
  private projSegs = 40;
  private ball: THREE.Mesh;
  private pitchMark: THREE.Mesh;
  private impactMark: THREE.Mesh;
  private stumpsMark: THREE.Mesh;
  private zone: THREE.Group;
  private lane: THREE.Mesh;
  private data: TrackingData | null = null;
  /** Part of the path (from the release) that is too near the low camera. */
  private nearFrac = 0;
  private tmp = new THREE.Vector3();

  constructor() {
    this.group.visible = false;
    this.lane = new THREE.Mesh(
      new THREE.PlaneGeometry(STUMP_HALF_W * 2, STUMPS_Z * 2),
      new THREE.MeshBasicMaterial({ color: 0x3d8bff, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    this.lane.rotation.x = -Math.PI / 2;
    this.lane.position.y = 0.014;
    this.lane.renderOrder = 2;
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const disc = new THREE.CircleGeometry(0.075, 20);
    this.pitchMark = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ color: 0xffffff, depthWrite: false }));
    this.pitchMark.rotation.x = -Math.PI / 2;
    this.pitchMark.renderOrder = 3;
    this.impactMark = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.085, 24), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, depthTest: false }));
    this.impactMark.renderOrder = 4;
    this.stumpsMark = new THREE.Mesh(new THREE.SphereGeometry(BALL_R * 1.15, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }));
    this.stumpsMark.renderOrder = 5;
    // The wicket zone: outer edges of the stumps and the bottom of the bails.
    this.zone = new THREE.Group();
    const zg = new THREE.PlaneGeometry(STUMP_HALF_W * 2, STUMP_H);
    const zf = new THREE.Mesh(zg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
    const ze = new THREE.LineSegments(new THREE.EdgesGeometry(zg), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 }));
    this.zone.add(zf, ze);
    this.zone.position.set(0, STUMP_H / 2, STRIKER_STUMPS_Z + 0.02);
    this.group.add(this.lane, this.ball, this.pitchMark, this.impactMark, this.stumpsMark, this.zone);
  }

  start(d: TrackingData) {
    this.clear();
    this.data = d;
    this.pathCurve = new Polyline(d.path);
    this.projCurve = new Polyline([d.impact, ...d.projected.slice(1)]);
    this.nearFrac = 0;
    for (let i = 0; i <= 200; i++) {
      if (this.pathCurve.getPoint(i / 200, this.tmp).z < -3.2) break;
      this.nearFrac = i / 200;
    }
    this.path = new THREE.Mesh(new THREE.TubeGeometry(this.pathCurve, this.pathSegs, 0.042, 8, false), new THREE.MeshBasicMaterial({ color: 0xff3b30 }));
    this.proj = new THREE.Mesh(
      new THREE.TubeGeometry(this.projCurve, this.projSegs, 0.042, 8, false),
      new THREE.MeshBasicMaterial({ color: 0xff9a92, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    this.group.add(this.path, this.proj);
    if (d.pitch) this.pitchMark.position.set(d.pitch.x, 0.02, d.pitch.z);
    (this.pitchMark.material as THREE.MeshBasicMaterial).color.setHex(TONE[d.tones.pitch]);
    this.impactMark.position.set(d.impact.x, Math.max(d.impact.y, BALL_R), d.impact.z + 0.01);
    (this.impactMark.material as THREE.MeshBasicMaterial).color.setHex(TONE[d.tones.impact]);
    this.stumpsMark.position.set(d.stumps.x, Math.max(d.stumps.y, BALL_R), STRIKER_STUMPS_Z + 0.03);
    (this.stumpsMark.material as THREE.MeshBasicMaterial).color.setHex(TONE[d.tones.wickets]);
    this.group.visible = true;
    this.update(0);
  }

  clear() {
    for (const m of [this.path, this.proj]) {
      if (!m) continue;
      this.group.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.path = this.proj = null;
    this.data = null;
    this.group.visible = false;
  }

  update(t: number) {
    const d = this.data;
    if (!d || !this.path || !this.proj || !this.pathCurve || !this.projCurve) return;
    const kp = prog(t, TRACK.pathStart, TRACK.pathEnd);
    const kj = prog(t, TRACK.projStart, TRACK.projEnd);
    // TubeGeometry stores 6 indices for each radial step of each tube segment, in path order.
    // When the camera goes down behind the bowler, the near part of the path goes away.
    const hide = Math.floor(this.pathSegs * this.nearFrac * smooth(prog(t, TRACK.camMoveStart, TRACK.camMoveEnd)));
    const shown = Math.floor(this.pathSegs * kp);
    this.path.geometry.setDrawRange(hide * 48, Math.max(0, shown - hide) * 48);
    this.proj.geometry.setDrawRange(0, Math.floor(this.projSegs * kj) * 8 * 6);
    this.ball.visible = kp > 0;
    if (kj > 0) this.projCurve.getPoint(kj, this.tmp);
    else this.pathCurve.getPoint(kp, this.tmp);
    this.ball.position.copy(this.tmp);
    this.pitchMark.visible = !!d.pitch && t >= TRACK.pitchRow;
    this.impactMark.visible = t >= TRACK.impactRow;
    this.stumpsMark.visible = t >= TRACK.wicketsRow;
  }

  /** Camera for the time t. Positions blend without a cut. */
  camera(t: number, aspect: number, pos: THREE.Vector3, look: THREE.Vector3): number {
    const portrait = aspect < 1;
    const k = smooth(prog(t, TRACK.camMoveStart, TRACK.camMoveEnd));
    const a = { pos: new THREE.Vector3(0, portrait ? 8.5 : 6.5, 25), look: new THREE.Vector3(0, 0.3, -4.5), fov: portrait ? 44 : 28 };
    const b = { pos: new THREE.Vector3(0, 0.85, 2.5), look: new THREE.Vector3(0, 0.42, STRIKER_STUMPS_Z), fov: portrait ? 15 : 9.5 };
    pos.copy(a.pos).lerp(b.pos, k);
    look.copy(a.look).lerp(b.look, k);
    return a.fov + (b.fov - a.fov) * k;
  }
}
