// Low-volume devnet test. Only a fresh memo is broadcast.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Connection,Keypair,PublicKey,ComputeBudgetProgram,TransactionInstruction,
  TransactionMessage,VersionedTransaction} from "@solana/web3.js";
const rpc=new Connection("https://api.devnet.solana.com","confirmed");
assert.equal(await rpc.getGenesisHash(),"EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG");
const payer=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(process.env.QDAY_DEVNET_PAYER,"utf8"))));
assert.equal(payer.publicKey.toBase58(),"J5hCvJYebSXApHneXXyXq2pxzANnizUedH4Ae9jUUKBp");
const tip=await rpc.getSlot("finalized");
const [slot]=await rpc.getBlocks(tip-500,tip-450,"finalized");
const block=await rpc.getBlock(slot,{commitment:"finalized",transactionDetails:"none",rewards:false,maxSupportedTransactionVersion:0});
assert.equal((await rpc.isBlockhashValid(block.blockhash)).value,false);
const samples=await rpc.getRecentPrioritizationFees();
assert.ok(samples.length);
const fees=samples.map(f=>f.prioritizationFee).sort((a,b)=>a-b);
const median=fees[Math.floor(fees.length/2)];
const price=Math.min(10000,Math.max(1000,median));
console.log({tip,slot,median,price,samples:fees.length});
function build(recentBlockhash,units){
  const message=new TransactionMessage({payerKey:payer.publicKey,recentBlockhash,instructions:[
    ComputeBudgetProgram.setComputeUnitLimit({units}),
    ComputeBudgetProgram.setComputeUnitPrice({microLamports:price}),
    new TransactionInstruction({programId:new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"),
      keys:[],data:Buffer.from("QDay devnet expiry drill "+slot)})
  ]}).compileToV0Message();
  const tx=new VersionedTransaction(message);
  tx.sign([payer]);
  return tx;
}
const simulate=async tx=>(await rpc.simulateTransaction(tx,{sigVerify:true,commitment:"confirmed"})).value;
assert.equal((await simulate(build(block.blockhash,30000))).err,"BlockhashNotFound");
const fresh=await rpc.getLatestBlockhash("confirmed");
const low=await simulate(build(fresh.blockhash,1));
assert.match(JSON.stringify(low.err),/ComputationalBudgetExceeded|ProgramFailedToComplete/);
const tx=build(fresh.blockhash,30000);
const result=await simulate(tx);
assert.equal(result.err,null);
const signature=await rpc.sendRawTransaction(tx.serialize(),{maxRetries:2,preflightCommitment:"confirmed"});
console.log("fresh memo",signature,"low budget",low.err,"units",result.unitsConsumed);
assert.equal((await rpc.confirmTransaction({...fresh,signature},"finalized")).value.err,null);
console.log("finalized",signature);
