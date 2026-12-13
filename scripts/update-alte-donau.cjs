/* GitHub runner only; no local Node.js installation needed for the app. */
"use strict";
const fs=require("node:fs/promises");
const path=require("node:path");
require("../extras.js");
async function main(){
  const E=globalThis.WeatherExtras;
  const response=await fetch(E.sources.alteDonau.upstream,{signal:AbortSignal.timeout(30000),headers:{"User-Agent":"wetter-app daily public temperature fetch"},credentials:"omit"});
  if(!response.ok)throw Error("Wien HTTP "+response.status);
  const value=E.alteDonauXML(await response.text());
  const data={source:"Stadt Wien",location:"Alte Donau",unit:"°C",value,sourceURL:E.sources.alteDonau.upstream,retrievedAt:new Date().toISOString(),measurementAt:null};
  E.alteDonau(data);
  const directory=path.join(__dirname,"../data");await fs.mkdir(directory,{recursive:true});
  const target=path.join(directory,"alte-donau.json");
  await fs.writeFile(target+".tmp",JSON.stringify(data,null,2)+"\n","utf8");
  await fs.rename(target+".tmp",target);
  console.log("Wiener Temperaturquelle erfolgreich abgerufen: "+data.retrievedAt);
}
main().catch(error=>{console.error(error);process.exitCode=1;});
