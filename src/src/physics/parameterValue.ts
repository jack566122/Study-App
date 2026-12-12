import {freeVariables} from '../expression';
import {evaluate} from '../math';

export const parameterNames = ['a', 'b', 'c'] as const;
export type ParameterDrafts = Partial<Record<typeof parameterNames[number], string>>;

export function parameterValue(expression: string, drafts: ParameterDrafts = {}): number {
  const parameters: Record<string, number> = {};
  for (const name of freeVariables(expression, [])) {
    if (!Object.hasOwn(drafts, name) || !drafts[name as keyof ParameterDrafts]?.trim()) {
      throw new Error(name === 'a' || name === 'b' || name === 'c' ? `请先填写参数 ${name}` : `数值参数不支持变量 ${name}`);
    }
    const value = Number(drafts[name as keyof ParameterDrafts]);
    if (!Number.isFinite(value)) throw new Error(`参数 ${name} 必须为有限数值`);
    parameters[name] = value;
  }
  const result = evaluate(expression, 0, parameters);
  if (!Number.isFinite(result)) throw new Error('算式结果必须为有限数值');
  return result;
}
