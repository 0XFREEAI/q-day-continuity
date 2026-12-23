import assert from "node:assert/strict";
import bs58 from "bs58";

const devnet="EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
const options={preflightCommitment:"confirmed",maxRetries:2};

// Both clients are devnet-only. Check the secondary before sending it any bytes.
export async function submitOnce({rpc,backup,tx,signers,payer,log=console.log}){
  assert.equal(await rpc.getGenesisHash(),devnet);
  let source=backup,latest;
  try{
    const genesis=await backup.getGenesisHash();
    assert.equal(genesis,devnet);
    latest=await backup.getLatestBlockhash("confirmed");
  }catch(err){
    if(err.code==="ERR_ASSERTION") throw err;
    source=rpc;
    log("Secondary unavailable before signing",err.name);
    latest=await rpc.getLatestBlockhash("confirmed");
  }
  assert.ok(Number.isSafeInteger(latest.lastValidBlockHeight));
  tx.recentBlockhash=latest.blockhash;
  tx.feePayer=payer;
  tx.sign(...signers);
  const raw=tx.serialize();
  const signature=bs58.encode(tx.signature);
  log("signed payout",signature);
  let submitted;
  try{
    submitted=await source.sendRawTransaction(raw,options);
    log(source===backup?"secondary submitted":"primary submitted",submitted);
  }catch(err){
    // Reconcile an ambiguous response. Never build another payout on timeout.
    const [status]=(await rpc.getSignatureStatuses([signature])).value;
    if(status){
      assert.equal(status.err,null);
      submitted=signature;
    }else{
      if(source===rpc) throw err;
      assert.ok(await rpc.getBlockHeight("confirmed")<=latest.lastValidBlockHeight,"Expired. Reconcile before retry.");
      submitted=await rpc.sendRawTransaction(raw,options);
      log("primary resubmitted",submitted);
    }
  }
  assert.equal(submitted,signature);
  return signature;
}
