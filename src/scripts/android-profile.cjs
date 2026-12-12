// Real Android only. Never starts a desktop browser or substitutes emulation for device data.
const fs=require('node:fs');const path=require('node:path');const {execFileSync,spawn}=require('node:child_process');
const adbPath=path.resolve('.android-tools/platform-tools/adb.exe');
const args=process.argv.slice(2),label=args.find(a=>a.startsWith('--label='))?.slice(8)||'baseline';
const output=path.resolve('artifacts/android-performance',label);fs.mkdirSync(output,{recursive:true});
const rawAdb=(...args)=>execFileSync(adbPath,args,{encoding:'utf8',timeout:30000,windowsHide:true});
const list=rawAdb('devices','-l');fs.writeFileSync(path.join(output,'adb-device-status.txt'),list);
const devices=list.split(/\r?\n/).filter(line=>/^\S+\s+device\b/.test(line));
if(devices.length!==1){console.log(JSON.stringify({status:'blocked',reason:devices.length?'More than one authorized device; select one before profiling.':'No authorized Android device. No Android FPS measured.',deviceList:list}));process.exit(2);}
const serial=devices[0].split(/\s/)[0],adb=(...args)=>rawAdb('-s',serial,...args),shell=(...args)=>adb('shell',...args),prop=name=>shell('getprop',name).trim();
const emulator=prop('ro.kernel.qemu')==='1'||serial.startsWith('emulator-');
if(emulator){console.log('Emulator detected. This harness refuses to label emulator FPS as a physical phone result.');process.exit(2);}
const metadata={kind:'physical-android',model:prop('ro.product.model'),manufacturer:prop('ro.product.manufacturer'),android:prop('ro.build.version.release'),sdk:prop('ro.build.version.sdk'),display:shell('wm','size'),density:shell('wm','density'),webview:shell('dumpsys','webviewupdate'),battery:shell('dumpsys','battery'),package:shell('dumpsys','package','com.mathspace.uipreview')};
fs.writeFileSync(path.join(output,'device.json'),JSON.stringify(metadata,null,2));console.log(JSON.stringify({status:'device-ready',model:metadata.model,android:metadata.android,sdk:metadata.sdk}));
if(args.includes('--inventory'))process.exit(0);
class CDP{
 constructor(url){this.socket=new WebSocket(url);this.id=0;this.pending=new Map();this.listeners=new Map();this.ready=new Promise((resolve,reject)=>{this.socket.addEventListener('open',resolve,{once:true});this.socket.addEventListener('error',reject,{once:true});});this.socket.addEventListener('message',e=>{const value=JSON.parse(String(e.data));if(value.id){const pending=this.pending.get(value.id);if(pending){clearTimeout(pending.timer);this.pending.delete(value.id);value.error?pending.reject(Error(JSON.stringify(value.error))):pending.resolve(value.result);}}else for(const fn of this.listeners.get(value.method)||[])fn(value.params);});}
 async send(method,params={}){await this.ready;const id=++this.id;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.pending.delete(id);reject(Error(method+' timed out'));},30000);this.pending.set(id,{resolve,reject,timer});this.socket.send(JSON.stringify({id,method,params}));});}
 on(name,fn){const list=this.listeners.get(name)||[];list.push(fn);this.listeners.set(name,list);}
 async eval(expression){const result=await this.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));return result.result.value;}
 close(){this.socket.close();}
}
(async()=>{
 const pid=shell('pidof','com.mathspace.uipreview').trim().split(/\s/)[0];if(!/^\d+$/.test(pid))throw Error('Open the diagnostic 慧学 APK first.');
 const sockets=shell('cat','/proc/net/unix'),socket=sockets.split(/\r?\n/).map(l=>l.trim().split(/\s/).at(-1)).find(s=>s===`@webview_devtools_remote_${pid}`);
 if(!socket)throw Error('No debuggable WebView socket. Install the profiling APK, which enables debugging only in its debug build.');
 const port=Number(adb('forward','tcp:0','localabstract:'+socket.slice(1)).trim());let cdp,backup;
 try{
  const targets=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json(),target=targets.find(t=>t.type==='page'&&t.url.startsWith('http://127.0.0.1:18743/'));
  if(!target)throw Error('慧学 WebView page not found.');cdp=new CDP(target.webSocketDebuggerUrl);await cdp.ready;
  if(args.includes('--fixture')){
   backup=await cdp.eval(`({projects:localStorage.getItem('mathspace.projects.v1'),active:localStorage.getItem('mathspace.active'),display:localStorage.getItem('mathspace.display')})`);
   fs.writeFileSync(path.join(output,'user-storage-backup.json'),JSON.stringify(backup));
   const theme=args.find(a=>a.startsWith('--theme='))?.slice(8)||'minimal';
   await cdp.eval(`(()=>{const project={version:1,id:'android-performance-fixture',name:'安卓性能临时测试',view:'2d',objects:[{id:'android-benchmark',name:'f',expression:'x^2',color:'#587bea',visible:true}],pages:{},bounds:[0,1],region:{kind:'circle',cx:0,cy:0,rx:1,ry:1,points:[]},order:5,surface:'wave',amplitude:1};const list=JSON.parse(localStorage.getItem('mathspace.projects.v1')||'[]').filter(p=>p.id!==project.id);localStorage.setItem('mathspace.projects.v1',JSON.stringify([...list,project]));localStorage.setItem('mathspace.active',project.id);localStorage.setItem('mathspace.display',JSON.stringify({...JSON.parse(localStorage.getItem('mathspace.display')||'{}'),theme:${JSON.stringify(theme)}}));})()`);
   await cdp.send('Page.reload');
   for(let i=0;i<100;i++){await new Promise(r=>setTimeout(r,50));if(await cdp.eval(`Boolean(document.querySelector('.main-workspace [data-world-view]'))`))break;}
  }
  const span=Number(args.find(a=>a.startsWith('--span='))?.slice(7));
  if(span>0){
   const setup=await cdp.eval(`(()=>{const s=document.querySelector('.main-workspace [data-world-view]'),r=s.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,delta:Math.log(Number(s.dataset.worldView.split(',')[2])/(r.width/${span}))/.001};})()`);
   await cdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:setup.x,y:setup.y,deltaX:0,deltaY:setup.delta});
   await new Promise(r=>setTimeout(r,700));
  }
  if(args.includes('--no-blur'))await cdp.eval(`(()=>{const s=document.createElement('style');s.textContent='*,*::before,*::after{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}';document.head.appendChild(s);})()`);
  const environment=await cdp.eval(`(()=>{const svg=document.querySelector('.main-workspace [data-world-view]'),rect=svg?.getBoundingClientRect();return {userAgent:navigator.userAgent,dpr:devicePixelRatio,viewport:{width:innerWidth,height:innerHeight,scale:visualViewport?.scale},svgCount:document.querySelectorAll('svg').length,canvas:[...document.querySelectorAll('canvas')].map(c=>({width:c.width,height:c.height,cssWidth:c.clientWidth,cssHeight:c.clientHeight})),worldView:svg?.dataset.worldView,plotRect:rect?{x:rect.x,y:rect.y,width:rect.width,height:rect.height}:null,glass:[...document.querySelectorAll('.glass-face,.canvas-tools,.graph-curve')].filter(e=>e.getClientRects().length).map(e=>({className:e.getAttribute('class'),filter:getComputedStyle(e).filter,backdrop:getComputedStyle(e).backdropFilter})),resources:performance.getEntriesByType('resource').length};})()`);
  fs.writeFileSync(path.join(output,'webview-environment.json'),JSON.stringify(environment,null,2));console.log(JSON.stringify(environment));
  if(args.includes('--inspect'))return;
  const rect=environment.plotRect;if(!rect)throw Error('Switch to a 2D function plot before capturing.');
  const nativePath='/data/local/tmp/mathspace-profile.pftrace';
  const config='buffers { size_kb: 32768 fill_policy: RING_BUFFER }\nduration_ms: 7000\ndata_sources { config { name: "android.surfaceflinger.frametimeline" } }\ndata_sources { config { name: "linux.process_stats" process_stats_config { scan_all_processes_on_start: true } } }\ndata_sources { config { name: "linux.ftrace" ftrace_config { ftrace_events: "sched/sched_switch" ftrace_events: "power/cpu_frequency" atrace_categories: "gfx" atrace_categories: "view" atrace_categories: "webview" atrace_apps: "com.mathspace.uipreview" } } }';
  const native=spawn(adbPath,['-s',serial,'shell','perfetto','--txt','-c','-','-o',nativePath],{windowsHide:true});let nativeLog='';native.stdout.on('data',b=>nativeLog+=b);native.stderr.on('data',b=>nativeLog+=b);native.stdin.end(config);const nativeDone=new Promise(resolve=>native.on('close',code=>resolve(code)));
  await new Promise(r=>setTimeout(r,500));
  const events=[];cdp.on('Tracing.dataCollected',p=>events.push(...p.value));let traceDone;const traced=new Promise(r=>traceDone=r);cdp.on('Tracing.tracingComplete',traceDone);
  await cdp.send('Tracing.start',{categories:'devtools.timeline,blink.user_timing,disabled-by-default-devtools.timeline.frame,cc,viz',transferMode:'ReportEvents'});
  // rAF is renderer scheduling evidence, NOT presented-screen FPS.
  await cdp.eval(`(()=>{window.__androidProfile={start:performance.now(),gaps:[],events:0,longTasks:[],running:true};const s=window.__androidProfile;let last=performance.now();function tick(now){if(!s.running)return;s.gaps.push(now-last);last=now;requestAnimationFrame(tick);}requestAnimationFrame(tick);s.pointer=()=>s.events++;document.addEventListener('pointermove',s.pointer,{passive:true});try{s.observer=new PerformanceObserver(list=>s.longTasks.push(...list.getEntries().map(e=>({start:e.startTime,duration:e.duration}))));s.observer.observe({type:'longtask',buffered:false});}catch{}})()`);
  const uptimeStart=shell('cat','/proc/uptime').trim(),start=performance.now(),duration=4000,x=rect.x+rect.width*.5,y=rect.y+rect.height*.7;
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
  for(let i=1;i<=240;i++){const targetTime=start+i*duration/240,delay=targetTime-performance.now();if(delay>0)await new Promise(r=>setTimeout(r,delay));await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+Math.sin(i/24)*rect.width*.2,y:y+Math.sin(i/35)*rect.height*.12,id:1}]});}
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  const renderer=await cdp.eval(`(()=>{const s=window.__androidProfile;s.running=false;document.removeEventListener('pointermove',s.pointer);s.observer?.disconnect();const gaps=s.gaps.slice(2).sort((a,b)=>a-b);return {kind:'physical-android-renderer-rAF-not-presented-fps',elapsedMs:performance.now()-s.start,callbacks:gaps.length,p50:gaps[Math.floor(gaps.length*.5)],p95:gaps[Math.floor(gaps.length*.95)],max:gaps.at(-1),pointerMoves:s.events,longTasks:s.longTasks,worldView:document.querySelector('[data-world-view]')?.dataset.worldView};})()`);
  const uptimeEnd=shell('cat','/proc/uptime').trim();await cdp.send('Tracing.end');await traced;fs.writeFileSync(path.join(output,'chrome-trace.json'),JSON.stringify({traceEvents:events}));fs.writeFileSync(path.join(output,'renderer.json'),JSON.stringify(renderer,null,2));
  const nativeCode=await nativeDone;fs.writeFileSync(path.join(output,'perfetto-log.txt'),nativeLog);fs.writeFileSync(path.join(output,'gesture-window.json'),JSON.stringify({uptimeStart,uptimeEnd,nativeCode}));if(nativeCode===0)adb('pull',nativePath,path.join(output,'android.pftrace'));
  fs.writeFileSync(path.join(output,'android-gfxinfo.txt'),shell('dumpsys','gfxinfo','com.mathspace.uipreview','framestats'));
  fs.writeFileSync(path.join(output,'surface-layers.txt'),shell('dumpsys','SurfaceFlinger','--list'));
  const summary={...renderer,traceEvents:events.length,notice:'rAF and gfxinfo alone do not establish all WebView compositor presentation frames. Analyze Chrome compositor trace and Android FrameTimeline before reporting actual screen FPS.'};
  console.log(JSON.stringify(summary));
 }finally{if(cdp&&backup){try{await cdp.eval(`(()=>{const values=${JSON.stringify(backup)},keys={projects:'mathspace.projects.v1',active:'mathspace.active',display:'mathspace.display'};for(const [name,key] of Object.entries(keys))values[name]===null?localStorage.removeItem(key):localStorage.setItem(key,values[name]);})()`);await cdp.send('Page.reload');}catch(e){console.error('Restore saved data from user-storage-backup.json:',e.message);}}cdp?.close();adb('forward','--remove','tcp:'+port);}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
