"use strict";
const fs=require("node:fs/promises"),path=require("node:path");
require("../extras.js");
async function main(){
  const E=globalThis.WeatherExtras;
  const r=await fetch(E.sources.snow.url,{signal:AbortSignal.timeout(30000),credentials:"omit"});
  if(!r.ok)throw Error("Postalm HTTP "+r.status);
  const data={provider:"Postalm",sourceURL:E.sources.snow.url,unit:"cm",...E.postalmHTML(await r.text()),measurementAt:null,retrievedAt:new Date().toISOString()};
  E.postalm(data);
  const dir=path.join(__dirname,"../data");await fs.mkdir(dir,{recursive:true});
  const file=path.join(dir,"postalm.json");await fs.writeFile(file+".tmp",JSON.stringify(data,null,2)+"\n","utf8");await fs.rename(file+".tmp",file);
  console.log("Postalm-Betreiberbericht abgerufen");
}
main().catch(e=>{console.error(e);process.exitCode=1;});
