"use strict";
(() => {
  const W=window.Weather, $=id=>document.getElementById(id);
  const cacheKey="mein-wetter-data-v1", selectionKey="mein-wetter-place",favoriteKey="mein-wetter-favorite";
  let favorite=null;
  let cache={}, busy=false, lastAttempt=0;
  try {cache=JSON.parse(localStorage.getItem(cacheKey)||"{}");if(!cache||typeof cache!=="object")cache={};const selected=localStorage.getItem(selectionKey);if(W.stations.some(s=>String(s.id)===selected))$("place").value=selected;} catch {cache={};}
  try{favorite=localStorage.getItem(favoriteKey);if(W.stations.some(s=>String(s.id)===favorite))$("place").value=favorite;else favorite=null;}catch{}
  const localStation={id:"local",name:"Aktueller Standort",forecastOnly:true,local:true};
  const searchStation={id:"search",name:"Gesuchter Ort",forecastOnly:true,searched:true};
  const transient=s=>Boolean(s.local||s.searched);
  let locating=false,locationMessage="Standort nur auf Knopfdruck. Gerundete Koordinaten gehen an GeoSphere und für den Ortsnamen an OpenStreetMap/Nominatim. Keine dauerhafte Speicherung.";
  const placeNames=new Map();let nameVersion=0,lastNameRequest=0,nameQueue=Promise.resolve();
  function lookupPlaceName(){
    const lat=localStation.lat,lon=localStation.lon,key=lat+","+lon,version=++nameVersion;
    localStation.name="Aktueller Standort";localStation.nameStatus="Ortsname wird ermittelt …";
    const apply=(name)=>{if(version!==nameVersion)return;localStation.name=name?"Aktueller Standort · "+name:"Aktueller Standort";localStation.nameStatus=name?"":"Ortsname nicht verfügbar.";render();};
    if(placeNames.has(key)){apply(placeNames.get(key));return;}
    nameQueue=nameQueue.catch(()=>{}).then(async()=>{
      if(version!==nameVersion)return;
      // Respect public Nominatim's maximum one request per second; session-only cache.
      await new Promise(resolve=>setTimeout(resolve,Math.max(0,1100-(Date.now()-lastNameRequest))));
      if(version!==nameVersion)return;
      try{
        lastNameRequest=Date.now();
        const q=new URLSearchParams({format:"jsonv2",lat:String(lat),lon:String(lon),zoom:"10",addressdetails:"1","accept-language":"de"});
        const data=await fetchJSON("https://nominatim.openstreetmap.org/reverse?"+q);
        const a=data?.address;
        const name=[a?.city,a?.town,a?.village,a?.municipality,a?.hamlet,data?.name].find(s=>typeof s==="string"&&s.trim().length>0&&s.length<=120)?.trim();
        if(!name)throw Error("Kein Ortsname");
        placeNames.set(key,name);apply(name);
      }catch{apply(null);}
    });
  }
  // Location and its forecast must never enter persistent app storage.
  delete cache.local;delete cache.search;
  const persistCache=()=>localStorage.setItem(cacheKey,JSON.stringify(Object.fromEntries(Object.entries(cache).filter(([id])=>id!=="local"&&id!=="search"))));
  const station=()=>$("place").value==="local"?localStation:$("place").value==="search"?searchStation:W.stations.find(s=>String(s.id)===$("place").value);
  const searchCache=new Map();let searchVersion=0;
  function choosePlace(result){
    if(!station().searched)return;
    ++searchVersion;
    Object.assign(searchStation,result);
    delete cache.search;
    const option=$("place").querySelector('[value="search"]');
    option.textContent="Gesuchter Ort · "+result.name;
    $("place").value="search";$("search-results").hidden=true;
    $("search-status").textContent=result.name+" ausgewählt. Wetterprognose wird geladen; keine örtliche Messstation. Nicht dauerhaft gespeichert.";
    $("search-submit").disabled=false;
    render();refresh();
  }
  function renderSearchResults(results){
    const list=$("search-results");list.replaceChildren();list.hidden=!results.length;
    for(const result of results){
      const item=document.createElement("li"),button=document.createElement("button"),title=document.createElement("strong"),detail=document.createElement("small");
      button.type="button";title.textContent=result.name;detail.textContent=result.detail;
      button.append(title,detail);button.addEventListener("click",()=>choosePlace(result));item.append(button);list.append(item);
    }
    $("search-status").textContent=results.length?results.length+" Treffer – Ort auswählen. © OpenStreetMap-Mitwirkende, ODbL.":"Keine österreichischen Orte gefunden. Bitte Ortsname oder Postleitzahl genauer angeben.";
  }
  $("place-search-form").addEventListener("submit",async event=>{
    event.preventDefault();
    if(!station().searched)return;
    const query=$("place-search").value.trim(),version=++searchVersion;
    $("search-results").hidden=true;
    if(query.length<2){$("search-status").textContent="Bitte mindestens zwei Zeichen eingeben.";return;}
    if(!navigator.onLine){$("search-status").textContent="Ortssuche benötigt eine Internetverbindung. Der bisherige Ort bleibt aktiv.";return;}
    const key=query.toLocaleLowerCase("de-AT");
    if(searchCache.has(key)){renderSearchResults(searchCache.get(key));return;}
    $("search-submit").disabled=true;$("search-status").textContent="Orte werden gesucht …";
    // Explicit searches only (no autocomplete), sharing reverse-geocoding's rate limit.
    nameQueue=nameQueue.catch(()=>{}).then(async()=>{
      if(version!==searchVersion)return;
      await new Promise(resolve=>setTimeout(resolve,Math.max(0,1100-(Date.now()-lastNameRequest))));
      if(version!==searchVersion)return;
      try{
        lastNameRequest=Date.now();
        const q=new URLSearchParams({q:query,format:"jsonv2",countrycodes:"at",limit:"6",addressdetails:"1","accept-language":"de"});
        const data=await fetchJSON("https://nominatim.openstreetmap.org/search?"+q);
        if(!Array.isArray(data))throw Error("Ungültige Suchantwort");
        const results=data.flatMap(row=>{
          const lat=Number(row.lat),lon=Number(row.lon),a=row.address||{};
          const name=[a.city,a.town,a.village,a.municipality,a.hamlet,row.name,row.display_name].find(value=>typeof value==="string"&&value.trim());
          if(a.country_code!=="at"||!name||!W.finite(lat)||!W.finite(lon)||Math.abs(lat)>90||Math.abs(lon)>180||row.lat==null||row.lon==null)return [];
          return [{lat:Math.round(lat*100)/100,lon:Math.round(lon*100)/100,name:name.trim().slice(0,120),detail:String(row.display_name||name).slice(0,300)}];
        }).slice(0,6);
        searchCache.set(key,results);
        if(version===searchVersion)renderSearchResults(results);
      }catch{
        if(version===searchVersion)$("search-status").textContent="Ortssuche derzeit nicht erreichbar. Bitte erneut versuchen. Der bisherige Ort bleibt aktiv.";
      }finally{if(version===searchVersion)$("search-submit").disabled=false;}
    });
    await nameQueue;
  });
  $("place-search").addEventListener("input",()=>{++searchVersion;$("search-results").hidden=true;$("search-submit").disabled=false;$("search-status").textContent="Mit Suchen oder Enter nach österreichischen Orten suchen.";});
  const stamp=t=>W.date(t,W.dayKey(t)===W.dayKey(Date.now())
    ?{hour:"2-digit",minute:"2-digit"}
    :{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"})+" Uhr";
  const hour=t=>W.date(t,{hour:"2-digit",minute:"2-digit"});
  const metric=(label,v)=>`<div class="metric"><span>${label}</span><b>${v}</b></div>`;
  const E=globalThis.WeatherExtras;
  let regional={};
  try{regional=JSON.parse(localStorage.getItem("mein-wetter-regional-v1")||"{}");if(!regional||typeof regional!=="object")regional={};}catch{}
  const escape=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  let gaugeRequest=null;
  function renderGaugeAlert(){
    const html=Gauge.alertHTML(regional.gauge,Boolean(regional.gauge?.error));
    const box=$("gauge-alert");
    if(box.innerHTML!==html)box.innerHTML=html;
    box.hidden=!html;
  }
  function refreshGauge(){
    if(gaugeRequest)return gaugeRequest;
    if(!navigator.onLine){renderGaugeAlert();return Promise.resolve();}
    gaugeRequest=(async()=>{
      try{regional.gauge={...Gauge.validate(await fetchJSON("./data/pegel.json")),fetched:Date.now(),error:false};}
      catch{regional.gauge={...(regional.gauge||{}),error:true};}
      try{localStorage.setItem("mein-wetter-regional-v1",JSON.stringify(regional));}catch{}
      renderGaugeAlert();
      if(station().id===11042)renderRegional(station());
    })().finally(()=>{gaugeRequest=null;});
    return gaugeRequest;
  }
  function renderRegional(s){
    if(s.commute){$("regional-section").hidden=true;return;}
    const keys=s.id===11042?["gauge","donauTemperature"]:s.id===11357?["lake","snow"]:[];
    $("regional-section").hidden=!keys.length;
    if(s.id===11008){
      $("regional-section").hidden=false;
      $("regional").innerHTML='<article class="day"><h3>Hochficht · Schnee</h3><a href="https://www.bergfex.at/hochficht/schneebericht/" target="_blank" rel="noopener">Schneebericht öffnen ↗</a><details><summary>Hinweis</summary><p>Nur Quellenlink, kein automatischer Abruf. Berg-/Talpistenwerte sind keine Rohrbach-Messung. Internet erforderlich.</p></details></article>';
      return;
    }
    if(s.id===11034){
      $("regional-section").hidden=false;
      let data=null;try{data=E.alteDonau(regional.alteDonau);}catch{}
      const old=data&&(!navigator.onLine||regional.alteDonau.error||Date.now()-Date.parse(data.retrievedAt)>36*3600000);
      $("regional").innerHTML=`<article class="day"><h3>Alte Donau · Wassertemperatur</h3>${data?`<strong class="regional-value">${W.fmt(data.value,"°C",1)}</strong><p class="regional-note">Quellenabruf: ${stamp(data.retrievedAt)}${old?"<br>Gespeichert / älter – unbestätigt.":""}</p>`:"<p>Noch kein Temperaturwert verfügbar.</p>"}<a href="${E.sources.alteDonau.url}" target="_blank" rel="noopener">Stadt Wien ↗</a><details><summary>Hinweis</summary><p>Täglicher Quellenabruf über GitHub. Messzeit von Wien nicht angegeben; Abrufzeit ist keine Messzeit.</p>${regional.alteDonau?.error?"<p>Datenabruf fehlgeschlagen.</p>":""}</details></article>`;
      return;
    }
    $("regional").innerHTML=keys.map(key=>{
      const source=E.sources[key],data=regional[key];
      if(key==="gauge")return Gauge.render(data,data?.error);
      if(key==="donauTemperature"){
        let value=null;try{value=E.donauTemperature(data);}catch{}
        const old=value&&(!navigator.onLine||data.error||Date.now()-Date.parse(value.retrievedAt)>36*3600000||Date.now()-Date.parse(value.sourceTimestamp)>36*3600000);
        return `<article class="day"><h3>${source.title}</h3>${value?`<strong class="regional-value">${W.fmt(value.value,"°C",1)}</strong><p class="regional-note">Wildungsmauer · Messung: ${stamp(value.sourceTimestamp)}${old?"<br>Gespeichert / älter – unbestätigt.":""}</p>`:"<p>Noch kein Temperaturwert verfügbar.</p>"}<a href="${source.url}" target="_blank" rel="noopener">Quelle: Land NÖ ↗</a><details><summary>Hinweis</summary><p>Donau bei Wildungsmauer, keine Messung in Kritzendorf. Ungeprüfte Rohdaten; täglicher Abruf über GitHub.${value?"<br>Quellenabruf: "+stamp(value.retrievedAt):""}</p>${data?.error?"<p>Datenabruf fehlgeschlagen.</p>":""}</details></article>`;
      }
      if(key==="snow"){
        let report=null;try{report=E.postalm(data);}catch{}
        const old=report&&(data.error||!navigator.onLine||Date.now()-Date.parse(report.retrievedAt)>20*3600000);
        return `<article class="day"><h3>${source.title}</h3>${report?`<div class="metrics">${metric("Schneehöhe",W.fmt(report.value,"cm"))}${metric("Neuschnee",W.fmt(report.freshSnow,"cm"))}</div><p class="regional-note">Betreiberangabe · Abruf: ${stamp(report.retrievedAt)}<br>Messzeit unbekannt${old?" · gespeichert / älter – unbestätigt":""}</p>`:"<p>Kein Betreiberbericht verfügbar.</p>"}${data?.error?"<p>Quellenabruf fehlgeschlagen.</p>":""}<a href="${source.url}" target="_blank" rel="noopener">Postalm · Details ↗</a><details><summary>Hinweis</summary><p>Keine Berg-/Talzuordnung oder Messzeit veröffentlicht. Zeitraum des Neuschnees nicht angegeben. Abruf ist keine Messzeit; Aktualität unbestätigt.</p></details></article>`;
      }
      const configured=Boolean(window.WEATHER_CONFIG.regionalWorker);
      const unavailable=!["lake","discharge"].includes(key)&&!configured?"Direktabruf vom Anbieter nicht freigegeben. Für automatische Werte muss der optionale Cloud-Dienst eingerichtet werden.":"Noch kein gültiger Quellenwert verfügbar.";
      const stored=data&&(!navigator.onLine||data.error||Date.now()-data.fetched>3600000||(data.sourceTimestamp&&Date.now()-Date.parse(data.sourceTimestamp)>3600000));
      return `<article class="day"><h3>${source.title}</h3>${data&&W.finite(data.value)?`<strong class="regional-value">${W.fmt(data.value,source.unit,1)}</strong><p class="regional-note">${data.sourceTimestamp?"Messung: "+stamp(data.sourceTimestamp):data.sourceTime?"Quelle: "+escape(data.sourceTime):"Messdatum unbekannt"}${stored?"<br>Gespeichert / älter – unbestätigt.":""}</p><details><summary>Hinweise</summary><p>${escape(data.note)}<br>Abruf: ${stamp(data.fetched)}</p></details>`:`<p>${unavailable}</p>`}${data?.error?"<p>Quellenabruf fehlgeschlagen.</p>":""}<a href="${source.url}" target="_blank" rel="noopener">${key==="discharge"?"Datenquelle: ehyd.gv.at":"Quelle öffnen ↗"}</a>${key==="discharge"?`<p><a href="${E.sources.pegel.url}" target="_blank" rel="noopener">Wasserstand in cm & Prognose ↗</a></p>`:""}</article>`;
    }).join("");
  }
  async function refreshRegional(s){
    const keys=s.id===11034?["alteDonau"]:s.id===11042?["gauge","donauTemperature"]:s.id===11357?["lake","snow"]:[];
    await Promise.allSettled(keys.map(async key=>{
      if(!["gauge","alteDonau","donauTemperature","lake","discharge","snow"].includes(key)&&!window.WEATHER_CONFIG.regionalWorker)return;
      try{
        let data;
        if(key==="gauge"){await refreshGauge();return;}
        else if(key==="alteDonau")data=E.alteDonau(await fetchJSON(E.sources.alteDonau.dataURL));
        else if(key==="donauTemperature")data=E.donauTemperature(await fetchJSON(E.sources.donauTemperature.dataURL));
        else if(key==="snow")data=E.postalm(await fetchJSON(E.sources.snow.dataURL));
        else if(key==="discharge")data=E.discharge(await fetchJSON(E.sources.discharge.dataURL));
        else if(key==="lake"){const text=await fetchResource(E.sources.lake.url,false);data=E.lake(text);}
        else {
          const url=new URL(window.WEATHER_CONFIG.regionalWorker);
          if(url.protocol!=="https:")throw Error("Cloud-Dienst muss HTTPS verwenden");
          url.searchParams.set("source",key);
          data=await fetchJSON(url.href);
          if(data.source!==key||data.unit!==E.sources[key].unit||!W.finite(data.value)||typeof data.note!=="string"||!W.finite(data.fetched)||data.fetched>Date.now()+300000||Date.now()-data.fetched>7200000)throw Error("Ungültige Regionaldaten");
          if(key==="pegel"&&(typeof data.sourceTime!=="string"||!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(data.sourceTime)))throw Error("Fehlende Pegelmesszeit");
        }
        regional[key]={...data,fetched:data.fetched||Date.now(),error:false};
      }catch(e){console.warn("Regionalquelle",key,e);regional[key]={...(regional[key]||{}),error:true};}
    }));
    try{localStorage.setItem("mein-wetter-regional-v1",JSON.stringify(regional));}catch{}
    renderRegional(station());
  }
  function render() {
    renderGaugeAlert();
    const s=station(),entry=cache[s.id]||{},now=Date.now(),warnings=[];
    $("place-search-form").hidden=!s.searched;
    $("current-title").textContent=s.name;
    $("favorite").setAttribute("aria-pressed",String(String(s.id)===favorite));
    $("favorite").textContent=String(s.id)===favorite?"★ Mein Ort":"☆ Mein Ort";
    $("favorite").title=String(s.id)===favorite?"Mein Ort entfernen":"Als meinen Ort speichern";
    $("favorite-status").textContent="";
    $("favorite").hidden=transient(s);
    $("locate").hidden=!s.local;$("locate").disabled=locating;
    $("locate").textContent=locating?"Standort wird ermittelt …":"Standort ermitteln";
    $("location-status").hidden=!s.local;$("location-status").textContent=locationMessage;
    $("commute").hidden=!s.commute;
    document.querySelectorAll('section:not(#commute)').forEach(section=>{section.hidden=Boolean(s.commute);});
    if(s.commute){
      $("commute").innerHTML=Commute.render(entry.forecast||[],entry.destination||[]);
      $("status").className=entry.error||!navigator.onLine||Date.now()-entry.fetched>3600000?"warning":"";
      $("status").textContent=busy?"Radprognose wird aktualisiert …":[entry.error,!navigator.onLine?"Offline – gespeicherter Stand":"",entry.fetched?"Abruf: "+stamp(entry.fetched):"Noch keine Daten",entry.fetched&&Date.now()-entry.fetched>3600000?"Gespeicherte Prognose – älter als 1 Stunde":""].filter(Boolean).join(" · ");
      return;
    }
    const c=s.forecastOnly?null:entry.current;
    if(c) {
      $("current").innerHTML=`<strong class="temperature">${W.fmt(c.temp,"°C",1)}</strong><div class="metrics">${metric("Wind",W.fmt(c.wind,"km/h"))}${metric("Böen",W.fmt(c.gust,"km/h"))}${W.finite(c.snow)?metric("Schneehöhe",W.fmt(c.snow,"cm")):""}</div><p class="note">${stamp(c.time)}</p>${s.note?`<p class="note">${s.note}</p>`:""}`;
      if(now-Date.parse(c.time)>3600000)warnings.push("Messung älter als eine Stunde");
      if(now-entry.currentFetched>900000)warnings.push("gespeicherte Messdaten");
    } else $("current").innerHTML=`<p>${transient(s)?"Standortprognose · keine örtlichen Messwerte. GeoSphere deckt nicht jeden Standort ab.":s.forecastOnly?"Für diesen Ort werden nur Prognosen angezeigt.":"Keine Messdaten verfügbar."}</p>${transient(s)?`<p class="note">${escape(s.nameStatus||s.detail||"")}<br>Ortsname: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap-Mitwirkende, ODbL</a> · Nominatim</p>`:""}${s.note?`<p class="note">${s.note}</p>`:""}`;
    const rows=W.upcoming(entry.forecast||[],now);
    const graph=W.chart(rows,Number($("horizon").value));
    $("chart").innerHTML=graph.svg;$("chart-table").innerHTML=graph.table;
    renderRegional(s);
    const hours=rows.length?rows.filter(r=>Date.parse(r.time)<Date.parse(rows[0].time)+8*3600000):[];
    $("hours").innerHTML=hours.length?hours.map(r=>{const [icon,text]=W.condition(r);return `<article class="hour"><time datetime="${r.time}">${hour(r.time)}</time><span class="symbol" aria-label="${text}">${icon}</span><strong>${W.fmt(r.temp,"°")}</strong><small>${W.date(r.time,{day:"2-digit",month:"2-digit"})}<br>${W.fmt(r.tp,"mm",1)}</small></article>`;}).join(""):"<p>Keine zukünftige Prognose verfügbar.</p>";
    $("days").innerHTML=W.daily(rows).map(d=>{const [icon,text]=W.condition(d),label=d.key===W.dayKey(now)?"Heute":W.date(d.first,{weekday:"long"});return `<article class="day"><div class="day-head"><h3>${label}</h3><b>${W.fmt(d.high,"°")} / ${W.fmt(d.low,"°")}</b></div><p><span class="symbol" aria-hidden="true">${icon}</span>${text}</p><p>${W.date(d.first,{day:"2-digit",month:"2-digit"})} · ${hour(d.first)}–${hour(d.last)} Uhr</p><div class="day-values"><span>Wind Ø ${W.fmt(d.wind,"km/h")}</span><span>Böen max. ${W.fmt(d.gust,"km/h")}</span><span>Niederschlag ${W.fmt(d.tp,"mm",1)}</span></div>${d.missing?"<p>Unvollständige Daten; Kennzahlen nur aus verfügbaren Werten.</p>":""}</article>`;}).join("");
    if(entry.forecastFetched){if(now-entry.forecastFetched>3600000)warnings.push("gespeicherte Prognose");warnings.push("Aktualisiert: "+hour(entry.forecastFetched));}
    if(entry.error)warnings.unshift(entry.error);
    $("status").className=entry.error||!navigator.onLine||warnings.some(w=>w.startsWith("gespeicherte")||w.startsWith("Messung älter"))?"warning":"";
    $("status").textContent=busy?"Wetterdaten werden aktualisiert …":[!navigator.onLine?"Offline – gespeicherter Stand":"",...warnings].filter(Boolean).join(" · ")||"Noch keine Daten geladen.";
  }
  async function fetchResource(url,json=true) {
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
    try {const response=await fetch(url,{signal:controller.signal,cache:"no-store",credentials:"omit"});if(!response.ok)throw new Error(`HTTP ${response.status}`);return json?await response.json():await response.text();}finally{clearTimeout(timer);}
  }
  const fetchJSON=url=>fetchResource(url);
  async function refresh() {
    refreshGauge();
    if(busy)return;
    if(!navigator.onLine){render();return;}
    busy=true;lastAttempt=Date.now();$("refresh").disabled=true;render();
    const s=station();
    if(transient(s)&&(!W.finite(s.lat)||!W.finite(s.lon))){busy=false;$("refresh").disabled=false;render();return;}
    const locationVersion=transient(s)?s.lat+","+s.lon:null;
    if(s.commute){
      const results=await Promise.allSettled([fetchJSON(W.forecastURL(s)).then(W.forecast),fetchJSON(W.forecastURL(Commute.destination)).then(W.forecast)]);
      // Atomic pair: never combine endpoints fetched in different update attempts.
      const entry=cache[s.id]||{};
      if(results.every(r=>r.status==="fulfilled")){entry.forecast=results[0].value;entry.destination=results[1].value;entry.fetched=Date.now();entry.error="";}
      else entry.error="Abruf fehlgeschlagen – gegebenenfalls gespeicherte Prognose";
      cache[s.id]=entry;
      try{persistCache();}catch{entry.error="Lokale Speicherung nicht möglich";}
      busy=false;$("refresh").disabled=false;render();if(station().id!==s.id)refresh();return;
    }
    // Regional sources are independent: they never block GeoSphere weather rendering.
    refreshRegional(s);
    const results=await Promise.allSettled([s.forecastOnly?Promise.resolve(null):fetchJSON(W.currentURL()).then(data=>W.current(data,s)),fetchJSON(W.forecastURL(s)).then(W.forecast)]);
    if(transient(s)&&locationVersion!==s.lat+","+s.lon){busy=false;$("refresh").disabled=false;render();refresh();return;}
    const entry=cache[s.id]||{};
    const names=["Messwerte","Prognose"],keys=["current","forecast"],errors=[];
    results.forEach((r,i)=>{if(r.status==="fulfilled"){entry[keys[i]]=r.value;entry[keys[i]+"Fetched"]=Date.now();}else{errors.push(names[i]+" nicht erreichbar – letzter gespeicherter Stand, falls vorhanden");console.warn(names[i],r.reason);}});
    entry.error=errors.join(" · ");cache[s.id]=entry;
    try{persistCache();}catch{entry.error+=(entry.error?" · ":"")+"Lokale Speicherung nicht möglich";}
    busy=false;$("refresh").disabled=false;render();
    if(station().id!==s.id)refresh();
  }
  $("refresh").addEventListener("click",refresh);
  $("locate").addEventListener("click",()=>{
    if(locating)return;
    if(!navigator.geolocation){locationMessage="Standortfunktion nicht verfügbar. Bitte einen Ort auswählen.";render();return;}
    locating=true;render();
    navigator.geolocation.getCurrentPosition(position=>{
      locating=false;
      const {latitude,longitude,accuracy}=position.coords;
      if(!W.finite(latitude)||!W.finite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180){locationMessage="Ungültiger Standort. Bitte erneut versuchen.";render();return;}
      localStation.lat=Math.round(latitude*100)/100;localStation.lon=Math.round(longitude*100)/100;
      delete cache.local;
      lookupPlaceName();
      locationMessage="Standort übernommen (auf 0,01° gerundet). Nicht gespeichert."+(W.finite(accuracy)&&accuracy>2000?" Ortung ungenau.":"");
      render();if(station().local)refresh();
    },error=>{
      locating=false;
      locationMessage=error.code===1?"Standortzugriff abgelehnt. Safari-Einstellungen prüfen oder einen Ort auswählen.":error.code===3?"Standortabfrage hat zu lange gedauert. Bitte erneut versuchen.":"Standort derzeit nicht verfügbar. Bitte erneut versuchen.";
      if(W.finite(localStation.lat))locationMessage+=" Bisheriger Standort bleibt aktiv.";
      render();
    },{enableHighAccuracy:false,timeout:15000,maximumAge:0});
  });
  $("horizon").addEventListener("change",render);
  $("favorite").addEventListener("click",()=>{if(transient(station()))return;const next=String(station().id)===favorite?null:String(station().id);try{if(next)localStorage.setItem(favoriteKey,next);else localStorage.removeItem(favoriteKey);favorite=next;render();}catch{$("favorite-status").textContent="Lieblingsort konnte nicht gespeichert werden.";}});
  $("place").addEventListener("change",()=>{if(!station().searched){++searchVersion;$("search-results").hidden=true;$("search-submit").disabled=false;}try{if(!transient(station()))localStorage.setItem(selectionKey,$("place").value);}catch{}render();refresh();});
  window.addEventListener("offline",render);
  window.addEventListener("online",refresh);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden){render();if(Date.now()-lastAttempt>300000)refresh();}});
  if("serviceWorker" in navigator && location.protocol==="https:"){
    const hadController=Boolean(navigator.serviceWorker.controller);
    let reloading=false;
    navigator.serviceWorker.addEventListener("controllerchange",()=>{
      if(hadController&&!reloading){reloading=true;location.reload();}
    });
    navigator.serviceWorker.register("./sw.js",{updateViaCache:"none"}).then(registration=>{
      registration.update().catch(console.warn);
      document.addEventListener("visibilitychange",()=>{if(!document.hidden&&navigator.onLine)registration.update().catch(console.warn);});
    }).catch(console.warn);
  }
  render();refresh();
})();