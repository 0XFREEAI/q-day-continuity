// Public-key-only ceremony preview. No RPC calls, secret keys or transaction output.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
const require=createRequire(new URL("../governance/package.json",import.meta.url));
const {PublicKey}=require("@solana/web3.js");
const s=require("@sqds/multisig");
const json=name=>JSON.parse(readFileSync(new URL("../governance/"+name,import.meta.url)));
const example=json("production.example.json");
const fixture=json("devnet-evidence.json");
const rehearsal={create:fixture.create,members:fixture.members};
export function preview(input,test=false){
  assert.deepEqual(Object.keys(input).sort(),["create","members"]);
  if(test) assert.deepEqual(input,rehearsal);
  assert.ok(Array.isArray(input.members)&&input.members.length===5);
  const ids=[input.create,...input.members];
  assert.equal(new Set(ids).size,6);
  for(const id of ids){
    assert.equal(typeof id,"string");
    assert.equal(new PublicKey(id).toBase58(),id);
    assert.ok(PublicKey.isOnCurve(id)&&id!==PublicKey.default.toString());
    if(!test) assert.ok(![fixture.create,...fixture.members,"J5hCvJYebSXApHneXXyXq2pxzANnizUedH4Ae9jUUKBp"].includes(id),"test key");
  }
  const [account]=s.getMultisigPda({createKey:new PublicKey(input.create)});
  const [vault]=s.getVaultPda({multisigPda:account,index:0});
  const review={purpose:test?"devnet rehearsal":"unsigned policy preview",create:input.create,
    members:input.members,threshold:3,delaySeconds:172800,configAuthority:null,rentCollector:null,
    permissions:s.types.Permissions.all().mask,multisig:account.toString(),vault:vault.toString(),vaultIndex:0};
  assert.equal(review.permissions,7);
  assert.equal(example.threshold,review.threshold);
  assert.equal(example.delaySeconds,review.delaySeconds);
  return {review,reviewSha256:createHash("sha256").update(JSON.stringify(review)).digest("hex")};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv[2]==="--rehearse"){
    const result=preview(rehearsal,true);
    assert.equal(result.review.multisig,fixture.address);
    assert.equal(result.review.vault,fixture.vault);
    assert.throws(()=>preview(rehearsal),/test key/);
    assert.throws(()=>preview({create:fixture.create,members:Array(5).fill(fixture.create)}));
    assert.throws(()=>preview({...rehearsal,threshold:1}));
    console.log(JSON.stringify(result,null,2));
  }else{
    const input=JSON.parse(readFileSync(process.argv[2],"utf8"));
    console.log(JSON.stringify(preview(input),null,2));
  }
}
