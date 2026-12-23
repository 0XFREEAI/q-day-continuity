// Cancel only an upload belonging to this test payer and the supplied vault.
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, sendAndConfirmTransaction } from "@solana/web3.js";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const rpc=new Connection("https://api.devnet.solana.com","confirmed");
assert.equal(await rpc.getGenesisHash(),"EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG");
const programId=new PublicKey("8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn");
const frame=new PublicKey(process.argv[2]);
const payer=Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(process.env.QDAY_DEVNET_PAYER,"utf8"))));
const [upload]=PublicKey.findProgramAddressSync([Buffer.from("proof"),frame.toBuffer(),payer.publicKey.toBuffer()],programId);
const account=await rpc.getAccountInfo(upload);
assert.ok(account?.owner.equals(programId));
const disc=name=>createHash("sha256").update(name).digest().subarray(0,8);
assert.deepEqual(account.data.subarray(0,8),disc("account:Upload"));
const tx=new Transaction().add(new TransactionInstruction({programId,keys:[
  {pubkey:frame,isSigner:false,isWritable:false},
  {pubkey:upload,isSigner:false,isWritable:true},
  {pubkey:payer.publicKey,isSigner:true,isWritable:true}
],data:disc("global:cancel_upload")}));
console.log(await sendAndConfirmTransaction(rpc,tx,[payer],{commitment:"confirmed"}));
assert.equal(await rpc.getAccountInfo(upload),null);
console.log("Upload rent refunded",account.lamports);
