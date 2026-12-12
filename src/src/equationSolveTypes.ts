import type {CalculusGraph} from './calculusInput';

export type EquationRequest={
 equations:string[];
 variables:string[];
 constants:Record<string,number>;
 domain:'real'|'complex';
 representation:'algebraic'|'polar'|'exponential';
 search?:[number,number];
 differential?:{independent:string;unknown:string;conditions?:string[];start?:string;end?:string;step?:string;method?:string;initial?:string;boundary?:string};
};

export type EquationResult={
 status:'solved'|'empty'|'family'|'approximate'|'unsupported'|'insufficient'|'conflict'|'numerical-failure';
 solutions:string[];
 note?:string;
 generalSolutions?:string[];
 conditionSteps?:string[];
 numericalSolutions?:string[];
 numericalNote?:string;
 graph?:{
  curves?:CalculusGraph;
  points?:{x:number;y:number;label?:string}[];
  paths?:{x:number;y:number}[][];
  pathLabels?:string[];
  complex?:boolean;
  xLabel?:string;
  yLabel?:string;
 };
};
