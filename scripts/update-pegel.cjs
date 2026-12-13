"use strict";
const fs=require("node:fs/promises"),path=require("node:path");
require("../extras.js");require("../pegel.js");
async function main(){
  const G=globalThis.Gauge;
  const read=async url=>{const r=await fetch(url,{signal:AbortSignal.timeout(30000),credentials:"omit"});if(!r.ok)throw Error("Land NOE HTTP "+r.status);return r.text();};
  const [observed,forecast]=await Promise.all([read(G.observedURL).then(t=>G.parseCSV(t)),read(G.forecastURL).then(t=>G.parseCSV(t,true))]);
  const data={source:"Land Niederösterreich",location:"Korneuburg",station:207241,unit:"cm",observedURL:G.observedURL,forecastURL:G.forecastURL,retrievedAt:new Date().toISOString(),observed,forecast};
  G.validate(data);
  const dir=path.join(__dirname,"../data");await fs.mkdir(dir,{recursive:true});
  const file=path.join(dir,"pegel.json");await fs.writeFile(file+".tmp",JSON.stringify(data)+"\n","utf8");await fs.rename(file+".tmp",file);
  console.log("Korneuburg: Messverlauf und Quellenprognose abgerufen");
}
main().catch(e=>{console.error(e);process.exitCode=1;});
