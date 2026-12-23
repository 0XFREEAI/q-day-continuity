// Pinned devnet programs only. Never point this harness at production keys.
import * as s from "@sqds/multisig";
import {Connection,Keypair,PublicKey,Transaction,TransactionInstruction,TransactionMessage,
  SYSVAR_CLOCK_PUBKEY,SYSVAR_RENT_PUBKEY,sendAndConfirmTransaction} from "@solana/web3.js";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {setTimeout as wait} from "node:timers/promises";

const connection=new Connection("https://api.devnet.solana.com","confirmed");
assert.equal(await connection.getGenesisHash(),"EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG");
const key=name=>Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(join(process.env.QDAY_TEST_KEYS,name+".json"),"utf8"))));
const feePayer=key("devpayer"),createKey=key("create"),members=["member1","member2","member3"].map(key);
const [multisigPda]=s.getMultisigPda({createKey:createKey.publicKey});
const [vault]=s.getVaultPda({multisigPda,index:0});
assert.equal(multisigPda.toBase58(),"2vSNSeUiRi43bXtrAcB4twWsD5AeGqfHzktbdXrLQTkX");
assert.equal(vault.toBase58(),"CQYrURTqHir88aEYYueKvd8iiEyz41nyrdAW6pYrSAi7");
assert.equal(feePayer.publicKey.toBase58(),"J5hCvJYebSXApHneXXyXq2pxzANnizUedH4Ae9jUUKBp");
const wire=process.argv.includes("--upgrade-wire");
const funded=wire||process.argv.includes("--upgrade-vault");
const program=new PublicKey(funded?"8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn":"EbaUuGRB7esoDxFWj1FWAzeue68izXCTxywJrDMSc4oC");
const buffer=new PublicKey(funded?"3kZiR4Tt2Nt1ioBVRrNtvbeMhcF22o81bhpR8GrcdvTe":"2NEQdQqrVaqnSZFutSzo6z4wFRybKP7MqZ1mskmA1yAN");
const loader=new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const [data]=PublicKey.findProgramAddressSync([program.toBuffer()],loader);
const sha=b=>createHash("sha256").update(b).digest("hex");
const previous="db3b750b449c9bb9bd836a07d0ac26620d298ded96a1d6de94a4ae7bc6592a20";
const before=wire?previous:funded?"a344a0834f6fc088a41f658df7364edaf09dd3d74d3dfa50706192b3f89fb424":"272dd5d90510f56e0e34150ddadb736b3168abb4078e005b9676b0fc2de47b1b";
const after=wire?"07651cb58a19a4d36e6a6a9e78ecc27eca2b86941b8e4911e867bc52058f192b":funded?previous:"edebf5009d18087afbc02275312147a5198c9032d69cb992bf35ae348ff78822";
function matches(bytes,digest){
  const end=wire?(digest===before?650624:593184):funded?(digest===before?648608:650624):bytes.length;
  return sha(bytes.subarray(0,end))===digest && !bytes.subarray(end).some(Boolean);
}
const meta=(pubkey,isWritable=false,isSigner=false)=>({pubkey,isWritable,isSigner});
const read=async k=>(await connection.getAccountInfo(k))?.data;
const confirm=async(label,promise)=>{
  const sig=await promise;
  console.log(label,sig);
  const result=await connection.confirmTransaction(sig,"confirmed");
  assert.equal(result.value.err,null);
};
const transactionIndex=wire?3n:funded?2n:1n;
const common={connection,multisigPda,feePayer,transactionIndex,sendOptions:{preflightCommitment:"confirmed"}};
console.log("multisig",multisigPda.toBase58(),"vault",vault.toBase58());
if(!await read(multisigPda)){
  const config=await s.accounts.ProgramConfig.fromAccountAddress(connection,s.getProgramConfigPda({})[0]);
  assert.equal(config.multisigCreationFee.toString(),"0");
  await confirm("create",s.rpc.multisigCreateV2({...common,creator:feePayer,createKey,treasury:config.treasury,
    configAuthority:null,threshold:2,timeLock:20,rentCollector:null,
    members:members.map(k=>({key:k.publicKey,permissions:s.types.Permissions.all()}))}));
}
const cfg=await s.accounts.Multisig.fromAccountAddress(connection,multisigPda);
assert.equal(cfg.threshold,2);
assert.equal(cfg.timeLock,20);
assert.ok(cfg.configAuthority.equals(PublicKey.default));
assert.equal(cfg.members.length,3);
for(const k of members) assert.ok(cfg.members.some(m=>m.key.equals(k.publicKey)&&m.permissions.mask===7));
const deployed=await read(data);
if(matches(deployed.subarray(45),after)){
  assert.ok(deployed.subarray(13,45).equals(vault.toBuffer()));
  if(process.argv.includes("--handoff-vault")){
    assert.equal(cfg.transactionIndex.toString(),"1");
    assert.equal(new Set(members.map(k=>k.publicKey.toBase58())).size,3);
    const target=new PublicKey("8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn");
    const [address]=PublicKey.findProgramAddressSync([target.toBuffer()],loader);
    async function inspect(){
      const [program,code]=await connection.getMultipleAccountsInfo([target,address],"finalized");
      assert.ok(program.executable&&program.owner.equals(loader)&&code.owner.equals(loader));
      assert.deepEqual(program.data.subarray(4),address.toBuffer());
      assert.equal(code.data.readUInt32LE(),3);
      assert.equal(code.data[12],1);
      assert.equal(sha(code.data.subarray(45)),"a344a0834f6fc088a41f658df7364edaf09dd3d74d3dfa50706192b3f89fb424");
      return new PublicKey(code.data.subarray(13,45));
    }
    const current=await inspect();
    if(!current.equals(vault)){
      assert.ok(current.equals(feePayer.publicKey));
      const tx=new Transaction().add(new TransactionInstruction({programId:loader,
        keys:[meta(address,true),meta(current,false,true),meta(vault)],data:Buffer.of(4,0,0,0)}));
      console.log("handoff",await sendAndConfirmTransaction(connection,tx,[feePayer],{commitment:"finalized"}));
    }
    assert.ok((await inspect()).equals(vault));
    console.log("Verified vault authority",vault.toBase58());
  }
  console.log("Verified upgraded program");process.exit(0);
}
assert.ok(!process.argv.includes("--handoff-vault"));
assert.ok(matches(deployed.subarray(45),before));
if(funded) assert.deepEqual(deployed.subarray(13,45),vault.toBuffer());
const pending=await read(buffer);
assert.ok(pending,"Verified upgrade buffer required before creating the proposal");
assert.ok([transactionIndex-1n,transactionIndex].includes(BigInt(cfg.transactionIndex.toString())));
assert.equal(pending.readUInt32LE(),1);
assert.equal(pending[4],1);
assert.equal(sha(pending.subarray(37)),after);
const transfer=new Transaction();
for(const [account,authority] of [[buffer,pending.subarray(5,37)],[data,deployed.subarray(13,45)]]){
  if(authority.equals(vault.toBuffer())) continue;
  assert.ok(authority.equals(feePayer.publicKey.toBuffer()));
  transfer.add(new TransactionInstruction({programId:loader,keys:[meta(account,true),meta(feePayer.publicKey,false,true),meta(vault)],data:Buffer.of(4,0,0,0)}));
}
if(transfer.instructions.length) console.log("handoff",await sendAndConfirmTransaction(connection,transfer,[feePayer],{commitment:"confirmed"}));
const upgrade=new TransactionInstruction({programId:loader,data:Buffer.of(3,0,0,0),
  keys:[meta(data,true),meta(program,true),meta(buffer,true),meta(feePayer.publicKey,true),
    meta(SYSVAR_RENT_PUBKEY),meta(SYSVAR_CLOCK_PUBKEY),meta(vault,false,true)]});
const transactionMessage=new TransactionMessage({payerKey:vault,recentBlockhash:(await connection.getLatestBlockhash()).blockhash,instructions:[upgrade]});
if(BigInt(cfg.transactionIndex.toString())===transactionIndex-1n) await confirm("stage",s.rpc.vaultTransactionCreate({...common,creator:members[0].publicKey,
  signers:[members[0]],rentPayer:feePayer.publicKey,vaultIndex:0,ephemeralSigners:0,transactionMessage}));
const [proposal]=s.getProposalPda({multisigPda,transactionIndex});
const [staged]=s.getTransactionPda({multisigPda,index:transactionIndex});
const saved=await s.accounts.VaultTransaction.fromAccountAddress(connection,staged);
assert.equal(saved.vaultIndex,0);
assert.equal(saved.ephemeralSignerBumps.length,0);
const message=saved.message;
assert.equal(message.instructions.length,1);
assert.equal(message.addressTableLookups.length,0);
const ix=message.instructions[0];
assert.ok(message.accountKeys[ix.programIdIndex].equals(loader));
assert.deepEqual(Buffer.from(ix.data),upgrade.data);
assert.deepEqual(Array.from(ix.accountIndexes,i=>message.accountKeys[i].toBase58()),upgrade.keys.map(k=>k.pubkey.toBase58()));
if(!await read(proposal)) await confirm("propose",s.rpc.proposalCreate({...common,creator:members[0],rentPayer:feePayer}));
const state=()=>s.accounts.Proposal.fromAccountAddress(connection,proposal);
const exec={...common,member:members[0].publicKey,signers:[members[0]]};
async function rejectExecution(){
  const tx=await s.transactions.vaultTransactionExecute({...exec,feePayer:feePayer.publicKey,blockhash:(await connection.getLatestBlockhash()).blockhash});
  const result=await connection.simulateTransaction(tx);
  assert.equal(result.value.err?.InstructionError?.[1]?.Custom,(await state()).approved.length===1?6008:6021);
  console.log("execution rejected",JSON.stringify(result.value.err),result.value.logs.slice(-3));
}
for(const member of members.slice(0,2)){
  if((await state()).approved.some(k=>k.equals(member.publicKey))) continue;
  await confirm("approve",s.rpc.proposalApprove({...common,member}));
  await rejectExecution();
}
assert.equal((await state()).approved.length,2);
await wait(22000);
assert.equal(sha((await read(buffer)).subarray(37)),after);
await confirm("execute",s.rpc.vaultTransactionExecute(exec));
assert.ok(matches((await read(data)).subarray(45),after));
assert.equal((await state()).status.__kind,"Executed");
console.log("Verified",proposal.toBase58(),after);
