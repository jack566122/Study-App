import type {ExperimentScene} from './scene';

export const validItemNumber = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value < Number.MAX_SAFE_INTEGER;

/** Number older experiments once, preserving every existing reference. */
export function numberSceneItems(scene: ExperimentScene): ExperimentScene {
  const items = [...scene.objects, ...(scene.connections ?? []), ...(scene.fields ?? [])];
  let next = Math.max(scene.nextItemNumber ?? 1, ...items.map(item => (item.number ?? 0) + 1));
  const objects = scene.objects.map(item => ({...item, number: item.number ?? next++}));
  const connections = scene.connections?.map(item => ({...item, number: item.number ?? next++}));
  const fields = scene.fields?.map(item => ({...item, number: item.number ?? next++}));
  return {...scene,
    objects, connections, fields, nextItemNumber: next,
  };
}
