import {writeFile} from "node:fs/promises";
import * as web3 from "@qdayguy/q-day-continuity/web3";
import {cases} from "./cases.js";
import {fetchDevnetPair,verifyDevnetPair} from "../src/devnet.js";
for (const item of cases) {
  const pair = await fetchDevnetPair(item);
  const receipt = verifyDevnetPair(web3,item,pair);
  console.log(item.name,receipt.claimSlot,receipt.lamports,receipt.rawAmount);
  for (const entry of [pair.lock,pair.claim]) {
    for (const name of Object.keys(entry.meta)) {
      if (!["err","fee","preBalances","postBalances","preTokenBalances","postTokenBalances"].includes(name))
        delete entry.meta[name];
    }
  }
  verifyDevnetPair(web3,item,pair);
  await writeFile("public/records/"+item.id+".json",JSON.stringify(pair)+"\n");
}
