import type {DrawingPlane} from './geometryDrawing';
import type {Point3} from './plotRuntime';
import type {EllipticArc} from './curveSampling';
export const derivedKinds=['交点','垂线','中点','垂直平分线','切线','重心','垂心','内心','外心','角平分线'] as const;
export type DerivedKind=typeof derivedKinds[number];
export const derivedPointKinds=['交点','中点','重心','垂心','内心','外心'] as const;
export type IntersectionSource=
 |{kind:'equation';expression:string;parameters:Record<string,number>;transform:[number,number,number,number]}
 |{kind:'line';points:[Point3,Point3];extent:'segment'|'line'|'ray'}
 |{kind:'conic';curve:EllipticArc};
export type DerivedGeometry={kind:DerivedKind;sources:string[];branch:number;plane?:DrawingPlane;seed?:Point3;numeric?:boolean;names?:string[];quadraticBranch?:number;intersectionAnchor?:[IntersectionSource,IntersectionSource]};
export const isDerivedKind=(value:string):value is DerivedKind=>(derivedKinds as readonly string[]).includes(value);
