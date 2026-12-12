import {modelColor} from './modelColors';
import type {ObjectKind} from './scene';
import type {ConnectionKind} from './connections';
import type {CSSProperties} from 'react';

export function ModelColorField({kind, value, disabled, onChange}: {
  kind: ObjectKind | ConnectionKind; value?: string; disabled: boolean; onChange: (color: string) => void;
}) {
  return <ColorSliders label="物体颜色" color={modelColor(kind,value)} disabled={disabled} onChange={onChange}/>;
}

export function ColorSliders({label,color,disabled,onChange}: {
  label:string; color:string; disabled:boolean; onChange:(color:string)=>void;
}) {
  const channels = [1,3,5].map(offset=>parseInt(color.slice(offset,offset+2),16));
  function withChannel(index:number,value:number) {
    return '#'+channels.map((current,i)=>(i===index?value:current).toString(16).padStart(2,'0')).join('').toUpperCase();
  }
  return <details className="mechanics-model-colors">
    <summary>{label}<span className="mechanics-color-value"><i style={{backgroundColor:color}}/>{color}</span></summary>
    <fieldset aria-label={label} disabled={disabled}>
      {['红色','绿色','蓝色'].map((name,index)=><label key={name}>
        <span>{name}</span>
        <input type="range" min={0} max={255} step={1} value={channels[index]}
          aria-label={`${label}${name}分量`} style={{'--color-track':`linear-gradient(90deg,${withChannel(index,0)},${withChannel(index,255)})`} as CSSProperties}
          onChange={event=>onChange(withChannel(index,event.currentTarget.valueAsNumber))}/>
        <output>{channels[index]}</output>
      </label>)}
    </fieldset>
  </details>;
}
