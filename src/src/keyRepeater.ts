export function createKeyRepeater(press:()=>void,delay=350,interval=45){
 let timer:ReturnType<typeof setTimeout>|undefined,tick:ReturnType<typeof setInterval>|undefined,repeated=false,active=false;
 function stop(){active=false;clearTimeout(timer);clearInterval(tick);timer=undefined;tick=undefined;}
 return {start(){stop();active=true;repeated=false;timer=setTimeout(()=>{if(!active)return;repeated=true;press();if(active)tick=setInterval(press,interval);},delay);},stop,get repeated(){return repeated;}};
}
