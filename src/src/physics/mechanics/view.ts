import type {Vector} from './scene';

export type Camera = Vector & {scale: number};
export type ViewSize = {width: number; height: number};
export const initialCamera: Camera = {x: 0, y: 3, scale: 54};

export function worldToScreen(position: Vector, camera: Camera, size: ViewSize): Vector {
  return {
    x: size.width / 2 + (position.x - camera.x) * camera.scale,
    y: size.height / 2 - (position.y - camera.y) * camera.scale,
  };
}

export function screenToWorld(position: Vector, camera: Camera, size: ViewSize): Vector {
  return {
    x: camera.x + (position.x - size.width / 2) / camera.scale,
    y: camera.y - (position.y - size.height / 2) / camera.scale,
  };
}

export function zoomView(camera: Camera, size: ViewSize, factor: number, anchor: Vector, destination = anchor): Camera {
  const point = screenToWorld(anchor, camera, size);
  const scale = Math.max(1e-4, Math.min(1e8, camera.scale * factor));
  const offset = screenToWorld(destination, {x: 0, y: 0, scale}, size);
  return {scale, x: point.x - offset.x, y: point.y - offset.y};
}

export function gridSpacing(scale: number) {
  const target = 32 / scale;
  const decade = 10 ** Math.floor(Math.log10(target));
  return Number((( [1, 2, 5, 10].find(step => step * decade >= target - target * 1e-12) ?? 10) * decade).toPrecision(12));
}
