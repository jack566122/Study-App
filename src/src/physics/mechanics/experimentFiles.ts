import {isExperimentScene, isRecord, type ExperimentScene} from './scene';
import {numberSceneItems} from './itemNumbers';

export type SavedExperiment = {id: string; name: string; scene: ExperimentScene};
type ExperimentStorage = Pick<Storage, 'getItem' | 'setItem'>;
const storageKey = 'mathspace.physics.mechanics.v1';

function isSavedExperiment(value: unknown): value is SavedExperiment {
  return isRecord(value) && typeof value.id === 'string' && !!value.id
    && typeof value.name === 'string' && !!value.name.trim() && isExperimentScene(value.scene);
}

export function loadExperiments(storage: ExperimentStorage): SavedExperiment[] {
  const raw = storage.getItem(storageKey);
  if (raw === null) return [];
  const data: unknown = JSON.parse(raw);
  if (!Array.isArray(data) || !data.every(isSavedExperiment) || new Set(data.map(item => item.id)).size !== data.length) {
    throw new Error('实验场景文件格式无效');
  }
  return data.map(record => ({...record, scene: numberSceneItems(record.scene)}));
}

export function saveExperiment(storage: ExperimentStorage, experiment: SavedExperiment) {
  if (!isSavedExperiment(experiment)) throw new Error('实验场景参数无效');
  const experiments = [experiment, ...loadExperiments(storage).filter(item => item.id !== experiment.id)];
  storage.setItem(storageKey, JSON.stringify(experiments));
  return experiments;
}
