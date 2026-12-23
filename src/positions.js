import { createHash } from "node:crypto";
import { positionRoot } from "./pq.js";

const layouts = [
  ["whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc","Orca","Position","Whirlpool",216,40,8,72,88],
  ["DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH","Raydium","PersonalPositionState","PoolState",281,9,41,81,73]
];
const disc=name=>createHash("sha256").update("account:"+name).digest().subarray(0,8);
function decode(account,PublicKey){
  if(!account || account.executable) throw new Error("missing position");
  const layout=layouts.find(([id])=>account.owner.toBase58()===id);
  if(!layout) throw new Error("unsupported devnet program");
  const [,protocol,kind,poolKind,size,m,p,l,t]=layout;
  const b=Buffer.from(account.data);
  if(b.length!==size || !disc(kind).equals(b.subarray(0,8))) throw new Error("invalid position layout");
  const mint=new PublicKey(b.subarray(m,m+32)),pool=new PublicKey(b.subarray(p,p+32));
  const [address,bump]=PublicKey.findProgramAddressSync([Buffer.from("position"),mint.toBuffer()],account.owner);
  const lower=b.readInt32LE(t),upper=b.readInt32LE(t+4);
  if(lower>=upper || (protocol==="Raydium" && b[8]!==bump)) throw new Error("invalid position fields");
  return {address,protocol,poolKind,mint,pool,lower,upper,liquidity:b.readBigUInt64LE(l)+(b.readBigUInt64LE(l+8)<<64n)};
}

// Supply PublicKey from the caller's web3.js installation. No wallet required.
export async function readDevnetPositions(rpc,PublicKey,addresses){
  if(await rpc.getGenesisHash()!=="EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG") throw new Error("devnet required");
  if(!addresses.length || addresses.length>4) throw new RangeError("one to four positions required");
  const ids=addresses.map(a=>new PublicKey(a));
  const first=await rpc.getMultipleAccountsInfo(ids,"confirmed");
  const keys=first.flatMap(a=>{const {pool,mint}=decode(a,PublicKey);return [pool,mint];});
  const {context,value}=await rpc.getMultipleAccountsInfoAndContext([...ids,...keys],"confirmed");
  const positions=ids.map((id,i)=>{
    const account=value[i],x=decode(account,PublicKey);
    const j=ids.length+2*i,pool=value[j],mint=value[j+1];
    if(!x.address.equals(id)||!x.pool.equals(keys[2*i])||!x.mint.equals(keys[2*i+1])) throw new Error("position mismatch");
    if(!pool || pool.executable || !pool.owner.equals(account.owner) ||
      !disc(x.poolKind).equals(pool.data.subarray(0,8))) throw new Error("pool mismatch");
    if(!mint || mint.executable || !["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA","TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"].includes(mint.owner.toBase58()) ||
      mint.data.length<82 || mint.data[45]!==1 || mint.data[44]!==0 || mint.data.readBigUInt64LE(36)!==1n)
      throw new Error("invalid position NFT mint");
    return {protocol:x.protocol,address:id.toBase58(),pool:x.pool.toBase58(),mint:x.mint.toBase58(),
      lower:x.lower,upper:x.upper,liquidity:x.liquidity};
  });
  const root=positionRoot(ids.map((k,i)=>({address:k.toBuffer(),program:value[i].owner.toBuffer(),
    account:{...value[i],owner:value[i].owner.toBuffer()}})));
  return {slot:context.slot,positions,root};
}
