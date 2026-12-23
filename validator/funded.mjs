// Fresh devnet-only pools. Both sides are disposable test mints.
import assert from "node:assert/strict";
import {PublicKey as P,Keypair,Transaction,TransactionInstruction,ComputeBudgetProgram,
  sendAndConfirmTransaction,SYSVAR_RENT_PUBKEY} from "@solana/web3.js";
import {readDevnetPositions} from "../src/positions.js";

export async function openFunded({ray,rpc,relay,wallet,owner,probeMint,token,nftPosition,program,
  tokenProgram,ataProgram,system,allocate,tokenIx,meta,hash,u64,num}){
  assert.equal(await rpc.getGenesisHash(),"EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG");
  const payer=relay.publicKey,mint=probeMint.publicKey;
  const w=k=>meta(k,true), sign=k=>meta(k,true,true),ro=k=>meta(k);
  const rent=ro(SYSVAR_RENT_PUBKEY),tp=ro(tokenProgram),ata=ro(ataProgram);
  const derive=(tag,...seeds)=>P.findProgramAddressSync([Buffer.from(tag),
    ...seeds.map(k=>k instanceof P?k.toBuffer():k)],program);
  const i32=(n,be=false)=>{const b=Buffer.alloc(4);if(be)b.writeInt32BE(n);else b.writeInt32LE(n);return b;};
  const ix=(name,keys,...args)=>new TransactionInstruction({programId:program,keys,
    data:Buffer.concat([hash("global:"+name).subarray(0,8),...args])});
  async function run(label,ixs,...keys){
    const tx=new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({units:800000}),...ixs);
    const sig=await sendAndConfirmTransaction(rpc,tx,[relay,...keys],{commitment:"confirmed",preflightCommitment:"confirmed"});
    console.log(label,sig);
  }
  const mints=[];
  for(let i=0;i<2;i++) mints.push(await allocate(82,k=>tokenIx([w(k)],Buffer.of(20,6),payer.toBuffer(),Buffer.of(0))));
  mints.sort((a,b)=>Buffer.compare(a.toBuffer(),b.toBuffer()));
  const accounts=async user=>{
    const out=[];
    for(const m of mints) out.push(await allocate(165,k=>tokenIx([w(k),ro(m)],Buffer.of(18),user.toBuffer())));
    return out;
  };
  const src=await accounts(ray?payer:owner);
  const balances=async keys=>(await rpc.getMultipleAccountsInfo(keys)).map(a=>a.data.readBigUInt64LE(64));
  const initial=1000000n;
  await run("mint-test-pair",src.map((a,i)=>tokenIx([w(mints[i]),w(a),sign(payer)],Buffer.of(7),u64(initial))));
  const config=new P(ray?"CD4aJtX11cqTCAc83nxSPkkh5JW2yjD6uwHeovjqQ1qu":"6mJRb5LYzFSeNYnQEXVUuBWELix7DCyptSnPZau3GtJk");
  const spacing=ray?60:64;
  const [pool,bump]=ray?derive("pool",config,...mints):derive("whirlpool",config,...mints,num(spacing,2));
  const vaultKeys=[Keypair.generate(),Keypair.generate()];
  const vaults=ray?mints.map(m=>derive("pool_vault",pool,m)[0]):vaultKeys.map(k=>k.publicKey);
  const price=Buffer.concat([u64(0n),u64(1n)]);
  if(ray){
    await run("create-pool",[ix("create_pool",[sign(payer),ro(config),w(pool),...mints.map(ro),...vaults.map(w),
      w(derive("observation",pool)[0]),w(derive("pool_tick_array_bitmap_extension",pool)[0]),tp,tp,system,rent],price,u64(0n))]);
  }else{
    await run("initialize-pool",[ix("initialize_pool",[ro(config),...mints.map(ro),sign(payer),w(pool),
      ...vaults.map(sign),ro(derive("fee_tier",config,num(spacing,2))[0]),tp,system,rent],
      Buffer.of(bump),num(spacing,2),price)],...vaultKeys);
  }
  const ticks=[-10*spacing,10*spacing],starts=[-(ray?60:88)*spacing,0];
  const arrays=starts.map(i=>derive("tick_array",pool,ray?i32(i,true):Buffer.from(String(i)))[0]);
  const liquidity=10000000n,liq=Buffer.concat([u64(liquidity),u64(0n)]);
  const protocol=derive("position",pool,...ticks.map(n=>i32(n,true)))[0];
  const token22=ro(new P("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"));
  const metadata=new P("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
  const orcaKeys=(user,accts)=>[w(pool),tp,meta(user,false,true),w(nftPosition),ro(token),
    ...accts.map(w),...vaults.map(w),...arrays.map(w)];
  if(ray){
    const md=P.findProgramAddressSync([Buffer.from("metadata"),metadata.toBuffer(),mint.toBuffer()],metadata)[0];
    await run("open-funded",[ix("open_position_v2",[sign(payer),ro(owner),sign(mint),w(token),w(md),w(pool),
      w(protocol),...arrays.map(w),w(nftPosition),...src.map(w),...vaults.map(w),rent,system,tp,ata,ro(metadata),token22,...mints.map(ro)],
      ...[...ticks,...starts].map(n=>i32(n)),liq,u64(initial),u64(initial),Buffer.of(0,0))],probeMint);
  }else{
    await run("ticks",arrays.map((a,i)=>ix("initialize_tick_array",[ro(pool),sign(payer),w(a),system],i32(starts[i]))));
    await run("open-funded",[ix("open_position",[sign(payer),ro(owner),w(nftPosition),sign(mint),w(token),
      ro(pool),tp,system,rent,ata],Buffer.of(derive("position",mint)[1]),...ticks.map(n=>i32(n))),
      ix("increase_liquidity",orcaKeys(owner,src),liq,u64(initial),u64(initial))],probeMint,wallet);
  }
  wallet=null;
  const deposited=(await balances(src)).map(n=>initial-n);
  assert.ok(deposited.every(n=>n>1n));
  assert.deepEqual(await balances(vaults),deposited);
  const snapshot=async()=>(await readDevnetPositions(rpc,P,[nftPosition.toBase58()])).positions[0];
  const before=await snapshot();
  assert.equal(before.liquidity,liquidity);
  assert.equal(before.pool,pool.toBase58());
  assert.equal(before.mint,mint.toBase58());
  console.log(before,deposited);
  return async next=>{
    assert.deepEqual(await snapshot(),before);
    const user=next.publicKey,out=await accounts(user);
    const mins=deposited.map(n=>u64(n-1n));
    const remove=ray?ix("decrease_liquidity_v2",[meta(user,false,true),ro(token),w(nftPosition),w(pool),w(protocol),
      ...vaults.map(w),...arrays.map(w),...out.map(w),tp,token22,ro(new P("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr")),...mints.map(ro)],liq,...mins):
      ix("decrease_liquidity",orcaKeys(user,out),liq,...mins);
    await run("withdraw",[remove],next);
    assert.equal((await snapshot()).liquidity,0n);
    const received=await balances(out);
    assert.deepEqual(received,deposited.map(n=>n-1n));
    console.log("received",received);
    const close=ray?[sign(user),w(mint),w(token),w(nftPosition),system,tp]:
      [meta(user,false,true),w(payer),w(nftPosition),w(mint),w(token),tp];
    await run("close",[ix("close_position",close)],next);
    assert.equal(await rpc.getAccountInfo(nftPosition),null);
  };
}
