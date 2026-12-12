import {forwardRef, useRef, type ButtonHTMLAttributes} from 'react';
import {LiquidGlassButton} from '../../components/LiquidGlass';

/** Touch browsers can suppress the compatibility click immediately after a drag.
 * Activate a stationary touch at pointer-up, then ignore its duplicate click.
 * Mouse and keyboard activation retain the shared button's ordinary behaviour.
 */
export const MechanicsActionButton = forwardRef<HTMLButtonElement, Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & {onActivate: () => void}>(
  function MechanicsActionButton({onActivate, ...props}, ref) {
    const press = useRef<{id: number; x: number; y: number; moved: boolean} | null>(null);
    const lastTouch = useRef(0);
    return <LiquidGlassButton {...props} ref={ref}
      onPointerDown={event => {
        if (event.pointerType === 'touch') press.current = {id: event.pointerId, x: event.clientX, y: event.clientY, moved: false};
      }}
      onPointerMove={event => {
        if (press.current && Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > 9) press.current.moved = true;
      }}
      onPointerCancel={() => {press.current = null;}}
      onPointerUp={event => {
        const start = press.current; press.current = null;
        if (event.pointerType === 'touch' && start?.id === event.pointerId && !start.moved && !props.disabled) {
          event.preventDefault(); lastTouch.current = Date.now(); onActivate();
        }
      }}
      onClick={event => {
        if (event.detail === 0 || Date.now() - lastTouch.current > 600) onActivate();
      }}/>
  },
);
