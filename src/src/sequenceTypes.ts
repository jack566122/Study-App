type SequenceParameters = Record<string, number>;

export type SequenceSource =
  | { kind: 'formula'; formula: string; parameters: SequenceParameters }
  | { kind: 'recurrence'; formula: string; initial: string; parameters: SequenceParameters }
  | { kind: 'finite'; terms: string[]; continuation?: string; parameters: SequenceParameters };

export type SequenceCandidate = { label: string; formula: string };
export type SequenceViewport = { xScale: number; yScale: number; bottom: number; top: number; width: number; height: number };
export type SequenceBand = { left: number; right: number; bottom: number; top: number };

export type PreparedSequence = {
  at: (index: number) => number;
  finiteLength?: number;
  general?: string;
  recurrence?: string;
  initial?: string;
  candidates: SequenceCandidate[];
};

export type SequenceProperties = {
  asymptote?: string;
  sumFormula?: string;
  limit: string;
  monotonicity: string;
  boundedness: string;
  supremum: string;
  infimum: string;
  convergence: string;
  series: string;
  absolute: string;
  conditional: string;
  infiniteSum: string;
  infiniteSumValue?: number;
  infiniteSumError?: number;
  limitError?: number;
  criterion: string;
  speed: string;
};

export type SequenceRequest = (
  | { action: 'inspect'; source: SequenceSource }
  | { action: 'edit'; source: SequenceSource }
  | { action: 'graph'; source: SequenceSource; range: [number, number]; trace?: 'terms' | 'sums'; viewport?: SequenceViewport; withSum?: boolean }
  | { action: 'value'; source: SequenceSource; target?: string; lower?: string; upper?: string; product?: boolean }
) & { sumStart?: 0 | 1; sumOrder?: number };

export type SequenceResult = {
  editableSource?: SequenceSource;
  editableSumOrder?: number;
  domainStart?: 0 | 1;
  points?: { n: number; value: number }[];
  coverage?: SequenceBand[];
  partialSumGraph?: Pick<SequenceResult,'points'|'coverage'|'graphNote'>;
  graphNote?: string;
  finiteLength?: number;
  general?: string;
  recurrence?: string;
  initial?: string;
  candidates?: SequenceCandidate[];
  properties?: SequenceProperties;
  limitValue?: number;
  parameterNames?: string[];
  term?: number;
  sum?: number;
  sumStart?: 0 | 1;
  product?: number;
};

export type SequenceJob = { id: number; request: SequenceRequest };
export type SequenceReply = { id: number; result: SequenceResult } | { id: number; error: string };
