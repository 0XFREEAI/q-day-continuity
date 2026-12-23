import assert from "node:assert/strict";
import bs58 from "bs58";
import {Keypair,SystemProgram,Transaction} from "@solana/web3.js";
import {submitOnce} from "./submit.mjs";

for(const fault of ["none","throttled","timeout","already-landed","expired","wrong-chain","bad-id","failed"]){
  const signer=Keypair.generate(),payer=signer.publicKey;
  const tx=new Transaction().add(SystemProgram.transfer({fromPubkey:payer,toPubkey:Keypair.generate().publicKey,lamports:1}));
  const genesis="EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
  const latest={blockhash:Keypair.generate().publicKey.toString(),lastValidBlockHeight:100};
  let first,resent=0;
  const rpc={
    getGenesisHash:async()=>genesis,getLatestBlockhash:async()=>latest,
    getBlockHeight:async()=>fault==="expired"?101:99,
    getSignatureStatuses:async()=>({value:[fault==="already-landed"?{err:null}:fault==="failed"?{err:"failed"}:null]}),
    sendRawTransaction:async bytes=>{
      if(first) assert.deepEqual(bytes,first);
      resent++;
      return bs58.encode(tx.signature);
    }
  };
  const backup={...rpc,getGenesisHash:async()=>fault==="wrong-chain"?"mainnet":genesis,
    getLatestBlockhash:async()=>{if(fault==="throttled") throw Error("429");return latest;},
    sendRawTransaction:async bytes=>{
      first=Buffer.from(bytes);
      if(fault==="none") return bs58.encode(tx.signature);
      if(fault==="bad-id") return "mismatch";
      throw Error("timeout");
    }};
  const call=submitOnce({rpc,backup,tx,signers:[signer],payer,log:()=>{}});
  if(["wrong-chain","bad-id","failed","expired"].includes(fault)) await assert.rejects(call);
  else assert.equal(await call,bs58.encode(tx.signature));
  if(fault==="wrong-chain") assert.equal(tx.signature,null);
  assert.equal(resent,["throttled","timeout"].includes(fault)?1:0);
}
console.log("Eight offline payout routing checks passed");
