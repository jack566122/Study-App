import type {Dimension,ModuleId} from '../moduleCatalog';
import {ComplexWorkbench} from './ComplexWorkbench';
import {GeometryWorkbench} from './GeometryWorkbench';

type Props={module:Extract<ModuleId,'geometry'|'complex'>;dimension:Dimension;active:boolean};
export function ModuleWorkbench(props:Props){
 return props.module==='geometry'?<GeometryWorkbench dimension={props.dimension} active={props.active}/>:<ComplexWorkbench active={props.active}/>;
}
