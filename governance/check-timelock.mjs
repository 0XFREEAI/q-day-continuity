import assert from "node:assert/strict";
import {gate,verifyMemo} from "./execute-rehearsal.mjs";
const approval=Date.parse("2026-12-23T20:41:13Z")/1000;
const unlock=approval+172800;
assert.equal(gate("Approved",approval,unlock-1),"locked");
for(const t of [unlock,unlock+1]) assert.equal(gate("Approved",approval,t),"ready");
assert.equal(gate("Executed",unlock,unlock+1),"done");
for(const args of [["Cancelled",approval,unlock],["Approved",approval-1,unlock],
  ["Executed",unlock-1,unlock],["Executed",unlock+1,unlock],["Approved",approval,NaN]])
  assert.throws(()=>gate(...args));
const id="Program MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
const logs=[id+" invoke [2]",id+" success"];
verifyMemo(logs);
assert.throws(()=>verifyMemo(logs.slice(0,1)));
assert.throws(()=>verifyMemo(logs.reverse()));
console.log("Timelock and memo checks passed");
