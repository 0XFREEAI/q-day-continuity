import {chromium} from "playwright-core";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";

const server=createServer(async(req,res)=>{
  const path=req.url==="/"?"/index.html":req.url;
  if(!/^\/(records\/)?[\w.-]+\.(html|js|css|json|svg|woff2)$/.test(path))return res.writeHead(404).end();
  try{
    const mime={js:"text/javascript",css:"text/css",html:"text/html",json:"application/json",svg:"image/svg+xml",woff2:"font/woff2"};
    res.setHeader("Content-Type",mime[path.split(".").pop()]);
    res.end(await readFile("dist"+path));
  }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const browser=await chromium.launch({channel:"chrome",headless:true});
try{
  const page=await browser.newPage({viewport:{width:1400,height:970}});
  const errors=[];
  page.on("pageerror",e=>{console.error(e);errors.push(e.message)});
  page.on("console",m=>{if(m.type()==="error")console.log(m.text().slice(0,140))});
  await page.goto(process.argv[2]||"http://127.0.0.1:"+server.address().port+"/");
  await page.waitForTimeout(400);
  const text=id=>page.locator("#"+id).innerText();
  const wait=async label=>page.getByText(label,{exact:true}).first().waitFor({timeout:8000});
  console.log(await text("title"),await text("status"));
  await wait("Record checked");
  await page.screenshot({path:"node_modules/desktop.png",fullPage:true});
  for(const [id,slot] of [["orca","536,331,922"],["raydium","536,332,096"],["token","536,327,502"]]){
    await page.selectOption("#asset",id);
    await wait(slot);
    assert.equal(await page.locator(".pass").count(),4);
  }
  if(process.env.LIVE){
    await page.click("#primary");
    await page.locator("#primary:enabled").waitFor();
    console.log(await text("status"));
    assert.equal(await text("title"),"Recovery verified");
  }
  await page.route("https://api.devnet.solana.com/**",r=>r.abort());
  await page.click("#primary");
  await page.locator("#primary:enabled").waitFor();
  assert.match(await text("status"),/Live check failed/);
  await page.selectOption("#asset","custom");
  await page.fill("#lock","invalid");
  await page.click("#primary");await wait("Check failed");
  await page.click("#proof");
  await page.click("#primary");await wait("Signature valid");
  await page.click("#primary");await wait("Change rejected");
  await page.click("#primary");await wait("Test a proof");
  await page.click("#replay");await page.selectOption("#asset","token");await wait("Record checked");
  for(const width of [320,390,768,810,1024]){
    await page.setViewportSize({width,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    if(width===390)await page.screenshot({path:"node_modules/mobile.png",fullPage:true});
  }
  assert.deepEqual(errors,[]);
  console.log("Browser regression checks passed");
} finally {await browser.close();server.close();}
