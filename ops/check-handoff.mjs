import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PublicKey,verifyCode,dataAddress,compare,observe} from "./handoff.mjs";
const id="8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn";
const vault="CQYrURTqHir88aEYYueKvd8iiEyz41nyrdAW6pYrSAi7";
const owner=new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const elf=Buffer.from("7f454c4601","hex");
const program={owner,executable:true,data:Buffer.concat([Buffer.of(2,0,0,0),dataAddress(id).toBuffer()])};
const code={owner,executable:false,data:Buffer.alloc(64)};
code.data[0]=3;
code.data[4]=9;
code.data[12]=1;
new PublicKey(vault).toBuffer().copy(code.data,13);
elf.copy(code.data,45);
const run=()=>verifyCode(id,vault,elf,program,code,10);
const evidence=run();
for(const [account,offsets] of [[program,[0,4]],[code,[0,4,12,13,45,63]]]){
  for(const i of offsets){
    account.data[i]^=128;
    assert.throws(run);
    account.data[i]^=128;
  }
  account.executable=!account.executable;
  assert.throws(run);
  account.executable=!account.executable;
  account.owner=new PublicKey(id);
  assert.throws(run);
  account.owner=owner;
}
assert.throws(()=>compare([{slot:10,evidence},{slot:11,evidence:{...evidence,deployed:8}}]));
assert.throws(()=>compare([{slot:10,evidence}]));
compare([{slot:10,evidence},{slot:11,evidence:{...evidence}}]);
console.log("Handoff fixture passed");
if(process.argv[2]==="--devnet"){
  const binary=readFileSync(process.argv[3]);
  const observations=[];
  for(const url of ["https://api.devnet.solana.com","https://solana-devnet.gateway.tatum.io","https://solana-devnet.api.onfinality.io/public"]){
    try{
      const result=await observe(url,"EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",id,vault,binary);
      observations.push(result);
      console.log(url,result.slot);
    }catch(error){
      if(error.code==="ERR_ASSERTION") throw error;
      console.error(url,error.message.slice(0,125));
    }
    if(observations.length===2) break;
  }
  const result=compare(observations);
  assert.equal(result.elf,"07651cb58a19a4d36e6a6a9e78ecc27eca2b86941b8e4911e867bc52058f192b");
  console.log(result);
}
