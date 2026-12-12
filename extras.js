/* Runs in both browsers and the optional Cloudflare Worker. */
"use strict";
globalThis.WeatherExtras = (()=>{
  const sources={
    lake:{title:"Wassertemperatur Wolfgangsee",url:"https://www.salzburgerland.com/de/seenbericht/",unit:"°C"},
    snow:{title:"Postalm · Schneebericht Tal",url:"https://postalm.ski/service/schneeinfo/",unit:"cm",dataURL:"https://abtenau-info.at/wp-json/wp/v2/pages/7434",sourceURL:"https://abtenau-info.at/postalm/winter-auf-der-postalm/postalm-schneebericht/"},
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
  return {sources,lake,snow,pegel,discharge,abtenau};
})();