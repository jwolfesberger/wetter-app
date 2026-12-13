/* Daily GitHub runner: official Donau / Wildungsmauer station only. */
"use strict";
const fs=require("node:fs/promises");
const path=require("node:path");
require("../extras.js");
async function main(){
  const E=globalThis.WeatherExtras;
  const response=await fetch(E.sources.donauTemperature.upstream,{signal:AbortSignal.timeout(30000),headers:{"User-Agent":"wetter-app daily public temperature fetch"},credentials:"omit"});
  if(!response.ok)throw Error("Land NOE HTTP "+response.status);
  const reading=E.donauTemperatureCSV(await response.text());
  const data={source:"Land Niederösterreich",location:"Wildungsmauer",river:"Donau",station:207373,unit:"°C",...reading,sourceURL:E.sources.donauTemperature.upstream,retrievedAt:new Date().toISOString()};
  E.donauTemperature(data);
  const directory=path.join(__dirname,"../data");await fs.mkdir(directory,{recursive:true});
  const target=path.join(directory,"donau-temperature.json");
  await fs.writeFile(target+".tmp",JSON.stringify(data,null,2)+"\n","utf8");
  await fs.rename(target+".tmp",target);
  console.log("Donau / Wildungsmauer erfolgreich abgerufen: "+data.retrievedAt);
}
main().catch(error=>{console.error(error);process.exitCode=1;});
