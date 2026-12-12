import * as THREE from 'three';
export type FlightAction='forward'|'backward'|'left'|'right'|'up'|'down';
export function flightVelocity(direction:THREE.Vector3,actions:Iterable<FlightAction>,scale:number,dt:number){
 const pressed=new Set(actions),right=new THREE.Vector3(direction.y,-direction.x,0).normalize();
 const vector=new THREE.Vector3().addScaledVector(direction,Number(pressed.has('forward'))-Number(pressed.has('backward'))).addScaledVector(right,Number(pressed.has('right'))-Number(pressed.has('left')));
 vector.z+=Number(pressed.has('up'))-Number(pressed.has('down'));
 if(!Number.isFinite(scale)||scale<=0||!Number.isFinite(dt))return vector.set(0,0,0);
 return vector.normalize().multiplyScalar(scale*.9*Math.max(0,Math.min(.05,dt)));
}
export function flightKey(code:string):FlightAction|undefined{return ({KeyW:'forward',KeyS:'backward',KeyA:'left',KeyD:'right',Space:'up',ShiftLeft:'down',ShiftRight:'down'} as Record<string,FlightAction>)[code];}
export function editableTarget(target:EventTarget|null){return typeof Element!=='undefined'&&target instanceof Element&&Boolean(target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]'));}
export class SpectatorController{
 enabled=false;scale=1;private yaw=0;private pitch=0;
 private held=new Map<string,FlightAction>();private pointers=new Map<number,{x:number;y:number}>();
 private forward=new THREE.Vector3();private scratch=new THREE.Vector3();
 constructor(private camera:THREE.PerspectiveCamera,private canvas:HTMLCanvasElement){
  canvas.tabIndex=0;canvas.setAttribute('aria-label','三维图像，拖动观察');
  canvas.addEventListener('pointerdown',this.down);canvas.addEventListener('pointermove',this.move);canvas.addEventListener('pointerup',this.up);canvas.addEventListener('pointercancel',this.up);canvas.addEventListener('lostpointercapture',this.up);
  canvas.addEventListener('wheel',this.wheel,{passive:false});canvas.addEventListener('contextmenu',this.menu);
  window.addEventListener('keydown',this.keydown);window.addEventListener('keyup',this.keyup);window.addEventListener('blur',this.clear);document.addEventListener('visibilitychange',this.visibility);
  canvas.addEventListener('blur',this.clearKeys);
 }
 sync(){const d=this.camera.getWorldDirection(this.forward);this.yaw=Math.atan2(d.y,d.x);this.pitch=Math.asin(Math.max(-1,Math.min(1,d.z)));}
 setEnabled(enabled:boolean,focus=false){this.enabled=enabled;this.clear();if(enabled){this.sync();this.canvas.style.touchAction='none';if(focus)this.canvas.focus({preventScroll:true});}}
 hold(action:FlightAction,token:string){if(this.enabled)this.held.set(token,action);}
 release(token:string){this.held.delete(token);}
 get moving(){return this.held.size>0;}
 get direction(){return this.camera.getWorldDirection(this.forward);}
 update(dt:number){if(!this.enabled)return;const delta=flightVelocity(this.direction,this.held.values(),this.scale,dt),next=this.scratch.copy(this.camera.position).add(delta);if(next.toArray().every(Number.isFinite))this.camera.position.copy(next);}
 private look(dx:number,dy:number){
  this.yaw-=dx*.004;this.pitch=Math.max(-Math.PI/2+.005,Math.min(Math.PI/2-.005,this.pitch-dy*.004));
  this.forward.set(Math.cos(this.pitch)*Math.cos(this.yaw),Math.cos(this.pitch)*Math.sin(this.yaw),Math.sin(this.pitch));
  this.camera.lookAt(this.scratch.copy(this.camera.position).add(this.forward));
 }
 private down=(e:PointerEvent)=>{if(!this.enabled||!['touch','pen'].includes(e.pointerType)&&e.button!==0&&e.button!==2)return;e.preventDefault();this.canvas.focus({preventScroll:true});this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});this.canvas.setPointerCapture(e.pointerId);};
 private move=(e:PointerEvent)=>{
  if(!this.enabled)return;const old=this.pointers.get(e.pointerId);if(!old)return;
  if(this.pointers.size===1)this.look(e.clientX-old.x,e.clientY-old.y);
  this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 };
 private up=(e:PointerEvent)=>{this.pointers.delete(e.pointerId);};
 private wheel=(e:WheelEvent)=>{if(this.enabled)e.preventDefault();};
 private menu=(e:Event)=>{if(this.enabled)e.preventDefault();};
 private keydown=(e:KeyboardEvent)=>{if(!this.enabled||document.activeElement!==this.canvas||editableTarget(e.target)||e.ctrlKey||e.metaKey||e.altKey)return;const action=flightKey(e.code);if(action){e.preventDefault();this.hold(action,e.code);}};
 private keyup=(e:KeyboardEvent)=>{this.release(e.code);};
 private clearKeys=()=>{this.held.clear();};
 clear=()=>{this.held.clear();for(const id of this.pointers.keys())if(this.canvas.hasPointerCapture(id))this.canvas.releasePointerCapture(id);this.pointers.clear();};
 private visibility=()=>{if(document.hidden)this.clear();};
 dispose(){this.setEnabled(false);this.canvas.removeEventListener('pointerdown',this.down);this.canvas.removeEventListener('pointermove',this.move);for(const type of ['pointerup','pointercancel','lostpointercapture'])this.canvas.removeEventListener(type,this.up as EventListener);this.canvas.removeEventListener('wheel',this.wheel);this.canvas.removeEventListener('contextmenu',this.menu);this.canvas.removeEventListener('blur',this.clearKeys);window.removeEventListener('keydown',this.keydown);window.removeEventListener('keyup',this.keyup);window.removeEventListener('blur',this.clear);document.removeEventListener('visibilitychange',this.visibility);}
}
