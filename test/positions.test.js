import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {readDevnetPositions} from "../src/index.js";

const digest=s=>createHash("sha256").update(s).digest();
const genesis="EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
// Deterministic substitutes for the RPC and address class. The devnet
// integration runner separately exercises real web3 PDA derivation.
class Key {
  constructor(value){ this.bytes=typeof value==="string"?digest(value):value; this.name=value; }
  toBase58(){return this.name;}
  toBuffer(){return this.bytes;}
  equals(other){return this.bytes.equals(other.bytes);}
  static findProgramAddressSync(){return [new Key("position"),250];}
}
function fixture(ray){
  const owner=new Key(ray?"DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH":"whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc");
  const account=(type,n)=>{
    const data=Buffer.alloc(n);
    digest("account:"+type).copy(data,0,0,8);
    return {owner,data,executable:false};
  };
  const pos=account(ray?"PersonalPositionState":"Position",ray?281:216);
  const pool=account(ray?"PoolState":"Whirlpool",ray?1544:653);
  const mint=account("Mint",82);
  mint.owner=new Key("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
  mint.data.writeBigUInt64LE(1n,36);
  mint.data[45]=1;
  pos.data[8]=250;
  pos.data.writeInt32LE(-100,ray?73:88);
  pos.data.writeInt32LE(500,ray?77:92);
  pos.data.writeBigUInt64LE(1n,ray?89:80);
  const rpc={getGenesisHash:async()=>genesis,getMultipleAccountsInfo:async()=>[pos],
    getMultipleAccountsInfoAndContext:async()=>({context:{slot:8},value:[pos,pool,mint]})};
  return {pos,pool,mint,read:(id="position")=>readDevnetPositions(rpc,Key,[id])};
}
for(const ray of [false,true]){
  test((ray?"Raydium":"Orca")+" validates position, pool and unique mint",async()=>{
    const {read,pos,pool,mint}=fixture(ray);
    const {positions}=await read();
    assert.equal(positions[0].liquidity,1n<<64n);
    assert.equal(positions[0].lower,-100);
    await assert.rejects(read("substitution"),/position mismatch/);
    mint.data[36]=2;
    await assert.rejects(read(),/NFT mint/);
    mint.data[36]=1;
    pool.data[0]^=1;
    await assert.rejects(read(),/pool mismatch/);
    pos.data[0]^=1;
    await assert.rejects(read(),/position layout/);
  });
}
