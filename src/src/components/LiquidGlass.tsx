import { forwardRef, type ComponentPropsWithoutRef } from 'react';

// The visual layer presses inward; the original button and hit area never move.
export const LiquidGlassButton = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<'button'>>(
  function LiquidGlassButton({ className = '', children, type = 'button', onClick, ...props }, ref) {
    return <button {...props} type={type} ref={ref} onClick={onClick} className={`liquid-glass-button ${className}`}>
      <span className="glass-face" aria-hidden="true" />
      <span className="glass-button-content">{children}</span>
    </button>;
  },
);

// One backdrop surface per toolbar avoids nested blur on every tool.
export function FloatingGlassToolbar({ className = '', children, ...props }: ComponentPropsWithoutRef<'div'>) {
  return <div {...props} className={`floating-glass-toolbar ${className}`}>
    <span className="glass-face" aria-hidden="true" />{children}
  </div>;
}

export function LiquidGlassLabel({className='',children,...props}:ComponentPropsWithoutRef<'div'>){
  return <div {...props} className={`liquid-glass-label ${className}`}><span className="glass-face" aria-hidden="true"/><span className="glass-button-content">{children}</span></div>;
}
