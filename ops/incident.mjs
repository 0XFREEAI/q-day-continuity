// Local filesystem receiver. One writer per service. No remote message delivery.
import {mkdirSync,readFileSync,writeFileSync,renameSync,linkSync,unlinkSync} from "node:fs";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {execFile} from "node:child_process";
import {fileURLToPath,pathToFileURL} from "node:url";
import {setTimeout as wait} from "node:timers/promises";
import assert from "node:assert/strict";

function save(path,value,exclusive=false){
  const tmp=path+"."+randomUUID();
  writeFileSync(tmp,JSON.stringify(value)+"\n",{mode:0o600,flag:"wx",flush:true});
  if(!exclusive) return renameSync(tmp,path);
  try{linkSync(tmp,path);}catch(e){if(e.code!=="EEXIST") throw e;}
  finally{unlinkSync(tmp);}
}
export function receive(root,service,signal,now=Date.now(),delay=300000){
  assert.match(service,/^[a-z0-9-]{1,64}$/);
  assert.ok(["healthy","unavailable","drift"].includes(signal));
  assert.ok(Number.isSafeInteger(now)&&Number.isSafeInteger(delay)&&delay>0);
  const dir=join(root,service);
  mkdirSync(dir,{recursive:true,mode:0o700});
  const file=join(dir,"state.json");
  let state={last:0,active:null};
  try{state=JSON.parse(readFileSync(file,"utf8"));}catch(e){if(e.code!=="ENOENT") throw e;}
  assert.ok(now>=state.last);
  state.last=now;
  const emit=(action)=>{
    const event={service,action,at:now,...state.active};
    save(join(dir,state.active.id+"-"+action+".json"),event,true);
  };
  if(signal!=="healthy"&&!state.active){
    state.active={id:randomUUID(),opened:now,cause:signal,level:1};
    save(file,state);
  }
  if(state.active){
    assert.match(state.active.id,/^[a-f0-9-]{36}$/);
    if(signal==="healthy"){
      emit("resolve");
      state.active=null;
    }else{
      emit("open");
      if(signal==="drift"||now-state.active.opened>=delay){
        if(signal==="drift") state.active.cause=signal;
        state.active.level=2;
        emit("escalate");
      }
    }
  }
  save(file,state);
  // Node exporter textfile collector. Keep labels bounded and free of endpoints.
  const temp=join(root,service+"."+randomUUID()+".tmp");
  const label='{service="'+service+'"}';
  writeFileSync(temp,[
    "qday_monitor_last_check_seconds"+label+" "+Math.floor(now/1000),
    "qday_incident_level"+label+" "+(state.active?.level??0),
    "qday_incident_opened_seconds"+label+" "+Math.floor((state.active?.opened??0)/1000),
    ""
  ].join("\n"),{flag:"wx",mode:0o600,flush:true});
  renameSync(temp,join(root,service+".prom"));
  return state;
}
export async function check(root,file,pin){
  const script=fileURLToPath(new URL("./watch-accounts.mjs",import.meta.url));
  const signal=await new Promise(resolve=>execFile(process.execPath,[script,"check",file,pin],
    {timeout:20000,maxBuffer:65536},(err,stdout)=>{
      if(err) return resolve(err.code===2?"drift":"unavailable");
      try{if(JSON.parse(stdout).status==="MATCH") return resolve("healthy");}catch{}
      resolve("unavailable");
    }));
  return receive(root,"accounts",signal);
}
export function watchdog(root,now=Date.now()){
  let signal="unavailable";
  try{
    const {last}=JSON.parse(readFileSync(join(root,"accounts","state.json"),"utf8"));
    if(Number.isSafeInteger(last)&&last<=now&&now-last<180000) signal="healthy";
  }catch(e){
    if(e.code!=="ENOENT"&&!(e instanceof SyntaxError)) throw e;
  }
  return receive(root,"monitor",signal,now,60000);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [mode,dir,baseline,pin]=process.argv.slice(2);
  if(mode==="watchdog"){
    const state=watchdog(dir);
    console.log(JSON.stringify(state));
    process.exit(state.active?2:0);
  }
  assert.ok(["once","watch"].includes(mode)&&dir&&baseline&&pin);
  do{
    const state=await check(dir,baseline,pin);
    console.log(JSON.stringify(state));
    if(mode==="once"){process.exitCode=state.active?2:0;break;}
    await wait(60000);
  }while(true);
}
