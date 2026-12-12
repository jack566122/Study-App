export type PiecewiseBranch={expression:string;domain:string};
export type PlotDefinition=
 | {kind:'piecewise';branches:PiecewiseBranch[]}
 | {kind:'parametric';expressions:string[];variables:string[];ranges:[number,number][]}
 | {kind:'polar';range:[number,number]};
export type FunctionFeatures={zeros:boolean;extrema:boolean;range:[number,number]};
