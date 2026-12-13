/* Runs in both browsers and the optional Cloudflare Worker. */
"use strict";
globalThis.WeatherExtras = (()=>{
  const sources={
    donauTemperature:{title:"Donau · Wassertemperatur",url:"https://www.noe.gv.at/wasserstand/#/de/Messstellen/Details/207373/Wassertemperatur/3Tage",unit:"°C",dataURL:"./data/donau-temperature.json",upstream:"https://www.noe.gv.at/wasserstand/kidata/stationdata/207373_Wassertemperatur_3Tage.csv"},
    alteDonau:{title:"Alte Donau · Wassertemperatur",url:"https://www.wien.gv.at/umwelt/badewetter",unit:"°C",dataURL:"./data/alte-donau.json",upstream:"https://www.wien.gv.at/assets/sonderloesungen/wassertemperatur/wassertemperatur.xml"},
    lake:{title:"Wassertemperatur Wolfgangsee",url:"https://www.salzburgerland.com/de/seenbericht/",unit:"°C"},
    snow:{title:"Postalm · Schneebericht",url:"https://postalm.ski/service/schneeinfo/",unit:"cm",dataURL:"./data/postalm.json",sourceURL:"https://postalm.ski/service/schneeinfo/"},
    pegel:{title:"Donaupegel Korneuburg",url:"https://www.noe.gv.at/wasserstand/#/de/Messstellen/Details/207241/WasserstandPrognose/48Stunden",unit:"cm",dataURL:"https://www.noe.gv.at/wasserstand/kidata/stationdata/207241_Wasserstand_3Tage.csv"},
    discharge:{title:"Donau · Durchfluss Korneuburg",url:"https://ehyd.gv.at/",unit:"m³/s",dataURL:"https://gis.lfrz.gv.at/api/geodata/i000501/ogc/features/v1/collections/i000501%3Apegel_aktuell/items/pegel_aktuell.207241?f=json"}
  };
  function unique(values){const list=[...new Set(values.map(s=>s.trim()))];if(list.length!==1)throw Error("Kein eindeutiger Quellenwert");return list[0];}
  function lake(html){
    const cells=[...html.matchAll(/<div\b[^>]*\bdata-hash=['"]Wolfgangsee['"][^>]*>\s*<div\b[^>]*>\s*<div\b[^>]*>\s*<div\b[^>]*>\s*<strong>\s*Wolfgangsee\s*<\/strong>\s*<\/div>\s*<\/div>\s*<div\b[^>]*>([^<]*)<\/div>/gi)].map(m=>m[1].replace(/&nbsp;/g," ").replace(/&deg;/g,"°"));
    const match=unique(cells).match(/^(-?\d+(?:[,.]\d+)?)\s*°\s*C(?:\s*\/\s*([01]?\d|2[0-3]):([0-5]\d))?$/);
    if(!match)throw Error("Ungültige Wolfgangsee-Angabe");
    const value=Number(match[1].replace(",","."));if(value< -5||value>40)throw Error("Wassertemperatur außerhalb Prüfbereich");
    return {value,note:(match[2]?`Uhrzeit laut Quelle: ${match[2].padStart(2,"0")}:${match[3]} Uhr. `:"")+"Kein Messdatum veröffentlicht; Aktualität unbestätigt."};
  }
  function snow(html){
    const values=[...html.matchAll(/<h5\b[^>]*>\s*Schneeh(?:ö|&ouml;)he\s*<\/h5>\s*<div\b[^>]*class="price-list__item-separator"[^>]*>\s*<\/div>\s*<div\b[^>]*class="price-list__item-price"[^>]*>\s*(\d+(?:[,.]\d+)?)\s*(?:&nbsp;\s*)?cm\s*<\/div>/gi)].map(m=>m[1]);
    const value=Number(unique(values).replace(",","."));if(!Number.isFinite(value)||value>1000)throw Error("Ungültige Schneehöhe");
    return {value,note:"Betreiberangabe ohne Messdatum/-zeit; Aktualität unbestätigt. Kein GeoSphere-Messwert."};
  }
  function postalmHTML(html){
    if(typeof html!=="string"||html.length>3000000)throw Error("Ungültiger Betreiberbericht");
    function cm(label){
      const pattern=new RegExp('<h5\\b[^>]*>\\s*'+label+'\\s*</h5>\\s*<div\\b[^>]*class="price-list__item-separator"[^>]*>\\s*</div>\\s*<div\\b[^>]*class="price-list__item-price"[^>]*>\\s*([^<]*)</div>','gi');
      const raw=unique([...html.matchAll(pattern)].map(m=>m[1].replace(/&nbsp;|&#160;/g," ")));
      const match=raw.match(/^(\d+(?:[,.]\d+)?)\s*cm$/);
      if(!match)throw Error("Ungültiger Schneewert");
      const value=Number(match[1].replace(",","."));if(value>1000)throw Error("Schneewert außerhalb Prüfbereich");return value;
    }
    return {value:cm('Schneeh(?:ö|&ouml;)he'),freshSnow:cm('Neuschnee')};
  }
  function postalm(data,now=Date.now()){
    if(data?.provider!=="Postalm"||data.sourceURL!==sources.snow.url||data.unit!=="cm"||data.measurementAt!==null||![data.value,data.freshSnow].every(n=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=1000)||typeof data.retrievedAt!=="string"||!/(Z|[+-]\d{2}:\d{2})$/.test(data.retrievedAt)||!Number.isFinite(Date.parse(data.retrievedAt))||Date.parse(data.retrievedAt)>now+300000)throw Error("Ungültige Postalm-Betreiberangabe");
    return {provider:"Postalm",sourceURL:sources.snow.url,unit:"cm",value:data.value,freshSnow:data.freshSnow,measurementAt:null,retrievedAt:data.retrievedAt};
  }
  function pegel(csv){
    if(!/^Stationsnummer;207241\s*$/m.test(csv)||!/^Einheit;cm\s*$/m.test(csv)||!/^Parameter;Wasserstand\s*$/m.test(csv)||!/^Zeitreihenname;Messwerte\s*$/m.test(csv))throw Error("Unerwartete Pegelquelle oder Einheit");
    const rows=[...csv.matchAll(/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2});\s*(-?\d+(?:[,.]\d+)?)\s*$/gm)].map(m=>({time:m[1],value:Number(m[2].replace(",","."))})).filter(r=>Number.isFinite(r.value)&&r.value>=0&&r.value<=3000).sort((a,b)=>a.time.localeCompare(b.time));
    if(!rows.length)throw Error("Keine gültigen Pegelmesswerte");
    const latest=rows[rows.length-1];
    return {value:latest.value,sourceTime:latest.time,note:"Ungeprüfte Rohdaten. Zeit laut Quelle (ohne UTC-Offset), keine Hochwasserwarnung."};
  }
  function discharge(data){
    const features=data?.type==="Feature"?[data]:data?.features;
    if(!Array.isArray(features)||features.length!==1)throw Error("Keine eindeutige eHYD-Messstelle");
    const p=features[0].properties;
    if(p?.hzbnr!==207241||p.parameter!=="Q"||p.einheit!=="m³/s"||typeof p.wert!=="number"||!Number.isFinite(p.wert)||p.wert<0||typeof p.zeitpunkt!=="string"||!/(?:Z|[+-]\d{2}:\d{2})$/.test(p.zeitpunkt)||!Number.isFinite(Date.parse(p.zeitpunkt)))throw Error("Unerwartete Station, Durchflusseinheit oder Messzeit");
    return {value:p.wert,sourceTimestamp:p.zeitpunkt,note:"Durchfluss, kein Wasserstand in cm. Aktuelle Rohdaten; keine amtliche Hochwasserwarnung."};
  }
  function abtenau(data){
    if(data?.id!==7434||typeof data.content?.rendered!=="string")throw Error("Unerwarteter Abtenau-Bericht");
    const html=data.content.rendered;
    const dates=[...html.matchAll(/<h2\b[^>]*class="[^"]*\btvb-sb__headline\b[^"]*"[^>]*>\s*(\d{2}\.\d{2}\.\d{4})\s*<\/h2>/g)].map(m=>m[1]);
    const reportDate=unique(dates),[day,month,year]=reportDate.split(".").map(Number),check=new Date(Date.UTC(year,month-1,day));
    if(check.getUTCFullYear()!==year||check.getUTCMonth()!==month-1||check.getUTCDate()!==day)throw Error("Ungültiges Berichtsdatum");
    const values=new Map();
    for(const m of html.matchAll(/<div\b[^>]*class="[^"]*\btvb-kv__k\b[^"]*"[^>]*>\s*([^<]+)\s*<\/div>\s*<div\b[^>]*class="[^"]*\btvb-kv__v\b[^"]*"[^>]*>\s*([^<]+)\s*<\/div>/g)){
      const label=m[1].trim();if(!values.has(label))values.set(label,[]);values.get(label).push(m[2].replace(/&nbsp;|&#160;/g," "));
    }
    function cm(label){const raw=unique(values.get(label)||[]),m=raw.match(/^(\d+(?:[,.]\d+)?)\s*cm$/);if(!m)throw Error("Ungültiger Schneewert");const n=Number(m[1].replace(",","."));if(n>1000)throw Error("Schneewert außerhalb Prüfbereich");return n;}
    return {value:cm("Schneehöhe Tal"),freshSnow:cm("Neuschnee (24h)"),reportDate,reportDay:`${year}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}`,provider:"Abtenau",note:"Gemeldete Schneehöhe Tal und Neuschnee der letzten 24 Stunden. Keine Messuhrzeit veröffentlicht; kein GeoSphere-Messwert."};
  }
  function alteDonauXML(xml){
    if(typeof xml!=="string"||xml.length>1000000||/<!DOCTYPE|<!ENTITY/i.test(xml)||!/<rss\b/.test(xml)||!/<\/rss>\s*$/.test(xml))throw Error("Ungültiger Wiener Temperaturfeed");
    const items=[...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/g)].map(m=>m[1]).filter(item=>/<title>\s*Alte Donau\s*<\/title>/.test(item));
    if(items.length!==1)throw Error("Keine eindeutige Alte-Donau-Angabe");
    if(!/xmlns:vie=["']http:\/\/www.wien.gv.at\/vierss["']/.test(xml))throw Error("Unerwarteter XML-Namensraum");
    const values=[...items[0].matchAll(/<vie:bwwta>\s*([^<]*)\s*<\/vie:bwwta>/g)];
    if(values.length!==1||! /^-?\d+(?:[,.]\d+)?$/.test(values[0][1].trim()))throw Error("Kein gültiger Temperaturwert");
    const value=Number(values[0][1].trim().replace(",","."));
    if(!Number.isFinite(value)||value< -5||value>40)throw Error("Wassertemperatur außerhalb Prüfbereich");
    return value;
  }
  function alteDonau(data,now=Date.now()){
    if(data?.source!=="Stadt Wien"||data.location!=="Alte Donau"||data.unit!=="°C"||data.sourceURL!==sources.alteDonau.upstream||data.measurementAt!==null||typeof data.value!=="number"||!Number.isFinite(data.value)||data.value< -5||data.value>40||typeof data.retrievedAt!=="string"||!/(?:Z|[+-]\d{2}:\d{2})$/.test(data.retrievedAt)||!Number.isFinite(Date.parse(data.retrievedAt))||Date.parse(data.retrievedAt)>now+300000)throw Error("Ungültige Alte-Donau-Daten");
    return {source:data.source,location:data.location,unit:data.unit,sourceURL:data.sourceURL,measurementAt:null,value:data.value,retrievedAt:data.retrievedAt,note:"Quelle: Stadt Wien · Messzeit unbekannt."};
  }
  function viennaTime(raw){
    if(typeof raw!=="string"||!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw))throw Error("Ungültige Messzeit");
    const format=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Vienna",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
    const candidates=["+01:00","+02:00"].map(offset=>Date.parse(raw.replace(" ","T")+offset)).filter(t=>{
      if(!Number.isFinite(t))return false;
      const p=Object.fromEntries(format.formatToParts(t).map(part=>[part.type,part.value]));
      return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`===raw;
    });
    if(!candidates.length)throw Error("Ungültiges Wiener Datum");
    // At the autumn clock change, use the older occurrence conservatively.
    return new Date(Math.min(...candidates)).toISOString();
  }
  function donauTemperatureCSV(csv){
    if(typeof csv!=="string"||csv.length>2000000)throw Error("Ungültige Temperaturdatei");
    csv=csv.replace(/^\uFEFF/,"").replace(/\r/g,"");
    if(!/^Stationsname;Wildungsmauer\s*$/m.test(csv)||!/^Stationsnummer;207373\s*$/m.test(csv)||!/^Parameter;Wassertemperatur\s*$/m.test(csv)||!/^Zeitreihenname;Messwerte\s*$/m.test(csv)||!/^Einheit;°C\s*$/m.test(csv))throw Error("Unerwartete Donau-Messstelle oder Einheit");
    const rows=[...csv.matchAll(/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2});\s*(-?\d+(?:[,.]\d+)?)\s*$/gm)].map(m=>({sourceTime:m[1],value:Number(m[2].replace(",","."))})).filter(r=>r.value>= -5&&r.value<=40).sort((a,b)=>a.sourceTime.localeCompare(b.sourceTime));
    if(!rows.length)throw Error("Keine gültige Donautemperatur");
    const latest=rows[rows.length-1];
    if(rows.some(r=>r.sourceTime===latest.sourceTime&&r.value!==latest.value))throw Error("Widersprüchliche Temperaturwerte");
    return {...latest,sourceTimestamp:viennaTime(latest.sourceTime)};
  }
  function donauTemperature(data,now=Date.now()){
    if(data?.source!=="Land Niederösterreich"||data.location!=="Wildungsmauer"||data.river!=="Donau"||data.station!==207373||data.unit!=="°C"||data.sourceURL!==sources.donauTemperature.upstream||typeof data.value!=="number"||!Number.isFinite(data.value)||data.value< -5||data.value>40||typeof data.retrievedAt!=="string"||!/(?:Z|[+-]\d{2}:\d{2})$/.test(data.retrievedAt)||!Number.isFinite(Date.parse(data.retrievedAt))||Date.parse(data.retrievedAt)>now+300000)throw Error("Ungültige Donau-Temperaturdaten");
    const sourceTimestamp=viennaTime(data.sourceTime);
    if(data.sourceTimestamp!==sourceTimestamp||Date.parse(sourceTimestamp)>Date.parse(data.retrievedAt)+300000)throw Error("Ungültige Donau-Messzeit");
    return {source:data.source,location:data.location,river:data.river,station:data.station,unit:data.unit,sourceURL:data.sourceURL,value:data.value,sourceTime:data.sourceTime,sourceTimestamp,retrievedAt:data.retrievedAt};
  }
  return {sources,lake,snow,postalmHTML,postalm,pegel,discharge,abtenau,alteDonauXML,alteDonau,viennaTime,donauTemperatureCSV,donauTemperature};
})();