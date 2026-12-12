import {useId} from 'react';
import type {InventoryItem} from './inventory';
import {placeObject, type ObjectKind} from './scene';
import {ModelMaterialDefinitions} from './ModelMaterials';
import {ModelSurface} from './ModelSurface';
import {connectionPath, ConnectionSurface} from './ConnectionSurface';
import {isFieldKind} from './fields';

export function InventoryIcon({item}: {item: InventoryItem}) {
  const materials = useId();
  if (isFieldKind(item)) {
    const color = item === 'electricField' ? '#559FE2' : item === 'magneticField' ? '#AD83D5' : '#35AB95';
    return <svg className="inventory-model" data-model={item} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="3" y="4" width="26" height="24" rx="7" fill={color} fillOpacity=".14" stroke={color} strokeOpacity=".6"/>
      {[10,22].flatMap(y => [10,22].map(x => item === 'magneticField'
        ? <g key={`${x}-${y}`} stroke={color} strokeWidth="1.5"><circle cx={x} cy={y} r="3.5"/><circle cx={x} cy={y} r=".8" fill={color}/></g>
        : <path key={`${x}-${y}`} d={`M${x-4} ${y}h8m-3 -3 3 3 -3 3`} stroke={color} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/>))}
    </svg>;
  }
  const connector = item === 'rope' || item === 'rod' || item === 'spring';
  const object = connector ? null : {...placeObject(item as ObjectKind, {x: 0, y: 0}, false, ''),
    width: item === 'wall' ? .38 : item === 'platform' ? 1.35 : item === 'ramp' ? 1.25 : 1,
    height: item === 'wall' ? 1.25 : item === 'platform' ? .32 : item === 'ramp' ? .95 : 1,
    arcPadding: item === 'arcPlatform' ? .2 : undefined,
    radius: item === 'point' ? .12 : item === 'arcPlatform' ? .8 : item === 'arc' ? 1.05 : .52};
  const a = item === 'rod' ? {x: -.47, y: -.47} : {x: -.58, y: item === 'rope' ? .42 : 0};
  const b = item === 'rod' ? {x: .47, y: .47} : {x: .58, y: item === 'rope' ? .42 : 0};
  const connectorPath = item === 'spring'
    ? 'M-.58 0H-.4C-.35 .2 -.25 .2 -.2 0S-.05 -.2 0 0S.15 .2 .2 0S.35 -.2 .4 0H.58'
    : connector ? connectionPath(item, a, b, 1.9) : '';
  return <svg className="inventory-model" data-model={item} viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <ModelMaterialDefinitions id={materials}/>
    <g transform="translate(16 16) scale(20 -20)">
      {connector ? <ConnectionSurface kind={item} path={connectorPath} materials={materials} scale={28} anchors={[a, b]}/>
        : object && <g transform={item === 'arc' ? 'translate(-.52 -.52)' : item === 'arcPlatform' ? 'translate(0 -.5)' : undefined}>
          <ModelSurface object={object} materials={materials} scale={20}/>
          {item === 'point' && <path d="M-.48 0H-.23M.23 0H.48M0 -.48V-.23M0 .23V.48"
            stroke="currentColor" strokeOpacity=".6" strokeWidth=".035"/>}
          {item === 'particle' && <circle r=".045" fill="#fff9dc"/>}
        </g>}
    </g>
  </svg>;
}
