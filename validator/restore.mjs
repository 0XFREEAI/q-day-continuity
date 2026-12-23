// Disposable devnet fixtures only. Never import existing wallets or recovery material.
import assert from "node:assert/strict";
import {createCipheriv,createDecipheriv,createHash,createPrivateKey,createPublicKey,
  generateKeyPairSync,randomBytes,sign,verify} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {Keypair} from "@solana/web3.js";

const aad=Buffer.from("QDAY disposable restore devnet v1");
const paths=()=>[join(process.env.QDAY_DRILL_DIR,"test-only.key"),join(process.env.QDAY_BACKUP_DIR,"test-only.aes")];
const fingerprint=key=>createHash("sha256").update(createPublicKey(key).export({format:"der",type:"spki"}).subarray(-1312)).digest("hex");
function open(key,blob){
  const d=createDecipheriv("aes-256-gcm",key,blob.subarray(0,12));
  d.setAAD(aad);
  d.setAuthTag(blob.subarray(12,28));
  const bytes=Buffer.concat([d.update(blob.subarray(28)),d.final()]);
  try{return JSON.parse(bytes);}finally{bytes.fill(0);}
}
export function restore(){
  const [file,backup]=paths();
  const key=readFileSync(file),blob=readFileSync(backup);
  const changed=Buffer.from(blob);
  changed[changed.length-1]^=1;
  assert.throws(()=>open(key,changed));
  assert.throws(()=>open(randomBytes(32),blob));
  const data=open(key,blob);
  key.fill(0);
  const privateKey=createPrivateKey({key:Buffer.from(data.pq,"base64"),format:"der",type:"pkcs8"});
  assert.equal(privateKey.asymmetricKeyType,"ml-dsa-44");
  const members=data.members.map(s=>Keypair.fromSecretKey(Buffer.from(s,"base64")));
  const publicKey=createPublicKey(privateKey);
  const manifest=JSON.parse(readFileSync(join(process.env.QDAY_DRILL_DIR,"public.json")));
  assert.equal(fingerprint(privateKey),manifest.pq);
  assert.deepEqual(members.map(k=>k.publicKey.toString()),manifest.members);
  return {members,publicKey,privateKey};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const [file,backup]=paths();
  const action=process.argv[2];
  if(action==="prepare"){
    const {privateKey}=generateKeyPairSync("ml-dsa-44");
    const members=Array.from({length:5},()=>Keypair.generate());
    const key=randomBytes(32),iv=randomBytes(12);
    const cipher=createCipheriv("aes-256-gcm",key,iv);
    cipher.setAAD(aad);
    const input=Buffer.from(JSON.stringify({pq:privateKey.export({format:"der",type:"pkcs8"}).toString("base64"),
      members:members.map(k=>Buffer.from(k.secretKey).toString("base64"))}));
    const encrypted=Buffer.concat([cipher.update(input),cipher.final()]);
    input.fill(0);
    const opt={flag:"wx",mode:0o600};
    writeFileSync(file,key,opt);
    key.fill(0);
    writeFileSync(backup,Buffer.concat([iv,cipher.getAuthTag(),encrypted]),opt);
    const manifest={pq:fingerprint(privateKey),members:members.map(k=>k.publicKey.toString())};
    writeFileSync(join(process.env.QDAY_DRILL_DIR,"public.json"),JSON.stringify(manifest),opt);
    console.log(manifest);
  }else{
    assert.equal(action,"verify");
    const {privateKey,publicKey}=restore();
    const challenge=randomBytes(64);
    assert.ok(verify(null,challenge,publicKey,sign(null,challenge,privateKey)));
    console.log("Fresh-process restore verified, wrong key and tampering rejected",fingerprint(privateKey));
  }
}
