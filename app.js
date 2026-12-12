"use strict";
(() => {
  const W=window.Weather, $=id=>document.getElementById(id);
  const cacheKey="mein-wetter-data-v1", selectionKey="mein-wetter-place";
  let cache={}, busy=false, lastAttempt=0;
  try {cache=JSON.parse(localStorage.getItem(cacheKey)||"{}");if(!cache||typeof cache!=="object")cache={};const selected=localStorage.getItem(selectionKey);if(W.stations.some(s=>String(s.id)===selected))$("place").value=selected;} catch {cache={};}
  const station=()=>W.stations.find(s=>String(s.id)===$("place").value);
  const stamp=t=>W.date(t,{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"})+" Uhr";
  const hour=t=>W.date(t,{hour:"2-digit",minute:"2-digit"});
  const metric=(label,v)=>`<div class="metric"><span>${label}</span><b>${v}</b></div>`;
  function render() {
    const s=station(),entry=cache[s.id]||{},now=Date.now(),warnings=[];
    $("current-title").textContent=s.name;
    const c=entry.current;
    if(c) {
      $("current").innerHTML=`<strong class="temperature">${W.fmt(c.temp,"°C",1)}</strong><div class="metrics">${metric("Wind",W.fmt(c.wind,"km/h"))}${metric("Böen",W.fmt(c.gust,"km/h"))}${W.finite(c.snow)?metric("Schneehöhe",W.fmt(c.snow,"cm")):""}</div><p class="note">Messung: ${stamp(c.time)}<br>Abruf: ${stamp(entry.currentFetched)}</p>${s.note?`<p class="note">${s.note}</p>`:""}`;
      if(now-Date.parse(c.time)>3600000)warnings.push("Messung älter als eine Stunde");
      if(now-entry.currentFetched>900000)warnings.push("gespeicherte Messdaten");
    } else $("current").innerHTML=`<p>Keine Messdaten verfügbar.</p>${s.note?`<p class="note">${s.note}</p>`:""}`;
    const rows=W.upcoming(entry.forecast||[],now);
    const hours=rows.length?rows.filter(r=>Date.parse(r.time)<Date.parse(rows[0].time)+8*3600000):[];
    $("hours").innerHTML=hours.length?hours.map(r=>{const [icon,text]=W.condition(r);return `<article class="hour"><time datetime="${r.time}">${hour(r.time)}</time><span class="symbol" aria-label="${text}">${icon}</span><strong>${W.fmt(r.temp,"°")}</strong><small>${W.date(r.time,{day:"2-digit",month:"2-digit"})}<br>${W.fmt(r.tp,"mm",1)}</small></article>`;}).join(""):"<p>Keine zukünftige Prognose verfügbar.</p>";
    $("days").innerHTML=W.daily(rows).map(d=>{const [icon,text]=W.condition(d),label=d.key===W.dayKey(now)?"Heute":W.date(d.first,{weekday:"long"});return `<article class="day"><div class="day-head"><h3>${label}</h3><b>${W.fmt(d.high,"°")} / ${W.fmt(d.low,"°")}</b></div><p><span class="symbol" aria-hidden="true">${icon}</span>${text}</p><p>${W.date(d.first,{day:"2-digit",month:"2-digit"})} · ${hour(d.first)}–${hour(d.last)} Uhr · ${d.count} Stundenwerte</p><div class="day-values"><span>Wind Ø ${W.fmt(d.wind,"km/h")}</span><span>Böen max. ${W.fmt(d.gust,"km/h")}</span><span>Niederschlag ${W.fmt(d.tp,"mm",1)}</span></div>${d.missing?"<p>Unvollständige Daten; Kennzahlen nur aus verfügbaren Werten.</p>":""}</article>`;}).join("");
    if(entry.forecastFetched){if(now-entry.forecastFetched>3600000)warnings.push("gespeicherte Prognose");warnings.push("Prognose abgerufen: "+stamp(entry.forecastFetched));}
    if(entry.error)warnings.unshift(entry.error);
    $("status").className=entry.error||!navigator.onLine||warnings.some(w=>w.startsWith("gespeicherte")||w.startsWith("Messung älter"))?"warning":"";
    $("status").textContent=busy?"Wetterdaten werden aktualisiert …":[!navigator.onLine?"Offline – gespeicherter Stand":"",...warnings].filter(Boolean).join(" · ")||"Noch keine Daten geladen.";
  }
  async function fetchJSON(url) {
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
    try {const response=await fetch(url,{signal:controller.signal,cache:"no-store",credentials:"omit"});if(!response.ok)throw new Error(`HTTP ${response.status}`);return await response.json();}finally{clearTimeout(timer);}
  }
  async function refresh() {
    if(busy)return;
    if(!navigator.onLine){render();return;}
    busy=true;lastAttempt=Date.now();$("refresh").disabled=true;render();
    const s=station();
    const results=await Promise.allSettled([fetchJSON(W.currentURL()).then(data=>W.current(data,s)),fetchJSON(W.forecastURL(s)).then(W.forecast)]);
    const entry=cache[s.id]||{};
    const names=["Messwerte","Prognose"],keys=["current","forecast"],errors=[];
    results.forEach((r,i)=>{if(r.status==="fulfilled"){entry[keys[i]]=r.value;entry[keys[i]+"Fetched"]=Date.now();}else{errors.push(names[i]+" nicht erreichbar – letzter gespeicherter Stand, falls vorhanden");console.warn(names[i],r.reason);}});
    entry.error=errors.join(" · ");cache[s.id]=entry;
    try{localStorage.setItem(cacheKey,JSON.stringify(cache));}catch{entry.error+=(entry.error?" · ":"")+"Lokale Speicherung nicht möglich";}
    busy=false;$("refresh").disabled=false;render();
    if(station().id!==s.id)refresh();
  }
  $("refresh").addEventListener("click",refresh);
  $("place").addEventListener("change",()=>{try{localStorage.setItem(selectionKey,$("place").value);}catch{}render();refresh();});
  window.addEventListener("offline",render);
  window.addEventListener("online",refresh);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden){render();if(Date.now()-lastAttempt>300000)refresh();}});
  if("serviceWorker" in navigator && location.protocol==="https:")navigator.serviceWorker.register("./sw.js").catch(console.warn);
  render();refresh();
})();