/** Metres. x runs across the pitch, y is up, z runs from the bowler's stumps (0) to the batter's. */
export type Vec3 = readonly [x: number, y: number, z: number];

export interface Camera {
  from: Vec3;
  at: Vec3;
  /** Focal length as a share of the picture's height. Bigger is closer. */
  zoom: number;
}

export interface Spot {
  x: number;
  y: number;
  /** Pixels per metre at this distance. */
  scale: number;
  /** Metres in front of the camera. Zero or less is behind it. */
  depth: number;
}

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const times = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const size = (a: Vec3): number => Math.sqrt(dot(a, a));
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
export const mix3 = (a: Vec3, b: Vec3, k: number): Vec3 => [
  mix(a[0], b[0], k),
  mix(a[1], b[1], k),
  mix(a[2], b[2], k),
];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: Vec3): Vec3 => times(a, 1 / (size(a) || 1));

export const mixCamera = (a: Camera, b: Camera, k: number): Camera => ({
  from: mix3(a.from, b.from, k),
  at: mix3(a.at, b.at, k),
  zoom: mix(a.zoom, b.zoom, k),
});

const NEAR = 0.6;

/** Turns points in the ground into points in the picture. `centre` is where the camera aims. */
export class Lens {
  private readonly ahead: Vec3;
  private readonly right: Vec3;
  private readonly up: Vec3;
  private readonly focal: number;

  constructor(
    private readonly camera: Camera,
    private readonly centre: { x: number; y: number },
    height: number,
  ) {
    this.ahead = unit(sub(camera.at, camera.from));
    this.right = unit(cross([0, 1, 0], this.ahead));
    this.up = cross(this.ahead, this.right);
    this.focal = camera.zoom * height;
  }

  see(point: Vec3): Spot {
    const offset = sub(point, this.camera.from);
    const depth = dot(offset, this.ahead);
    const scale = this.focal / Math.max(depth, 0.01);
    return {
      x: this.centre.x + dot(offset, this.right) * scale,
      y: this.centre.y - dot(offset, this.up) * scale,
      scale,
      depth,
    };
  }

  isWide(): boolean {
    return this.camera.zoom < 4;
  }

  /** Projects a flat shape, cutting off whatever is behind the camera. */
  outline(shape: readonly Vec3[]): Spot[] {
    const spots = shape.map((point) => this.see(point));
    if (spots.every(({ depth }) => depth > NEAR)) return spots;
    const kept: Vec3[] = [];
    shape.forEach((point, i) => {
      const j = (i + 1) % shape.length;
      const here = spots[i]!.depth - NEAR;
      const there = spots[j]!.depth - NEAR;
      if (here > 0) kept.push(point);
      if (here > 0 !== there > 0) kept.push(mix3(point, shape[j]!, here / (here - there)));
    });
    return kept.map((point) => this.see(point));
  }
}
