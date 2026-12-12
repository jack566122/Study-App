import {useEffect, useRef, useState, type PointerEvent} from 'react';
import {CategoryBar} from '../CategoryBar';
import {type ConnectionAnchor, type ConnectionKind} from './connections';
import {type ObjectKind, type Vector} from './scene';
import {inventoryGroups, inventoryLabels, isConnectionItem, type InventoryItem} from './inventory';
import {InventoryIcon} from './InventoryIcon';
import {isFieldKind, type FieldKind} from './fields';

type Props = {
  active: boolean;
  value: ObjectKind | null;
  fieldTool?: FieldKind | null;
  fieldDisabled?: boolean;
  onField?: (kind: FieldKind) => void;
  onDropField?: (kind: FieldKind, point: Vector) => void;
  disabled: boolean;
  objectDisabled: boolean;
  connectionDisabled: boolean;
  onChoose: (kind: ObjectKind) => void;
  connectionTool: ConnectionKind | null;
  onConnect: (kind: ConnectionKind) => void;
  onSwitch: () => void;
  atPoint: (x: number, y: number) => Vector | null;
  atAnchor: (x: number, y: number) => ConnectionAnchor | null;
  onPreview: (ghost: {kind: ObjectKind; point: Vector} | null) => void;
  onDrop: (kind: ObjectKind, point: Vector) => void;
  onDropConnection: (kind: ConnectionKind, anchor: ConnectionAnchor) => void;
};

type InventoryDrag = {
  pointer: number; item: InventoryItem;
  x: number; y: number; moved: boolean;
};

export function ObjectPalette(props: Props) {
  const itemDisabled = (item: InventoryItem) => isConnectionItem(item) ? props.connectionDisabled : isFieldKind(item) ? props.fieldDisabled : props.objectDisabled;
  const [dragIcon, setDragIcon] = useState<{item: InventoryItem; x: number; y: number} | null>(null);
  const drag = useRef<InventoryDrag | null>(null);
  const skipClick = useRef(false);

  useEffect(() => {
    if (!props.active) {
      drag.current = null;
      setDragIcon(null);
      props.onPreview(null);
    }
  }, [props.active, props.onPreview]);

  function choose(item: InventoryItem) {
    if (props.disabled || itemDisabled(item)) return;
    if (isConnectionItem(item)) props.onConnect(item);
    else if (isFieldKind(item)) props.onField?.(item);
    else props.onChoose(item);
  }

  function start(event: PointerEvent<HTMLButtonElement>, item: InventoryItem) {
    skipClick.current = false;
    if (event.button !== 0 || drag.current || props.disabled || itemDisabled(item)) return;
    drag.current = {pointer: event.pointerId, item, x: event.clientX, y: event.clientY, moved: false};
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    current.moved ||= Math.hypot(event.clientX - current.x, event.clientY - current.y) >= 6;
    if (!current.moved) return;
    setDragIcon({item: current.item, x: event.clientX, y: event.clientY});
    if (!isConnectionItem(current.item) && !isFieldKind(current.item)) {
      const point = props.atPoint(event.clientX, event.clientY);
      props.onPreview(point ? {kind: current.item, point} : null);
    }
  }

  function end(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    drag.current = null;
    setDragIcon(null);
    props.onPreview(null);
    const moved = current.moved || Math.hypot(event.clientX - current.x, event.clientY - current.y) >= 6;
    if (!moved) return;
    skipClick.current = true;
    if (event.type !== 'pointerup' || props.disabled) return;
    if (isConnectionItem(current.item)) {
      const anchor = props.atAnchor(event.clientX, event.clientY);
      if (anchor) {
        props.onDropConnection(current.item, anchor);
      }
    } else if (isFieldKind(current.item)) {
      const point = props.atPoint(event.clientX, event.clientY);
      if (point) props.onDropField?.(current.item, point);
    } else {
      const point = props.atPoint(event.clientX, event.clientY);
      if (point) {
        props.onDrop(current.item, point);
      }
    }
  }

  const armed = props.value ?? props.connectionTool ?? props.fieldTool;
  return <div className="mechanics-inventory">
    <CategoryBar label="物品栏" className="mechanics-palette" groups={inventoryGroups}
      disabled={props.disabled || !!dragIcon} onSwitch={props.onSwitch}>
      {(item, index) => <button key={item} type="button" className="mechanics-palette-item"
        data-slot-index={index} data-kind={item} aria-label={inventoryLabels[item]} title={inventoryLabels[item]}
        aria-pressed={armed === item} disabled={props.disabled || itemDisabled(item)}
        onPointerDown={event => start(event, item)} onPointerMove={move}
        onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}
        onClick={event => { if (!skipClick.current || event.detail === 0) choose(item); }}>
        <InventoryIcon item={item}/>
      </button>}
    </CategoryBar>
    {dragIcon && <div className="mechanics-inventory-drag-icon" style={{left: dragIcon.x, top: dragIcon.y}}><InventoryIcon item={dragIcon.item}/></div>}
  </div>;
}
