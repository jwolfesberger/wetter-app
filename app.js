"use strict";
(() => {
  const W=window.Weather, $=id=>document.getElementById(id);
  const cacheKey="mein-wetter-data-v1", selectionKey="mein-wetter-place",favoriteKey="mein-wetter-favorite";
  let favorite=null;
  let cache={}, busy=false, lastAttempt=0;
  try {cache=JSON.parse(localStorage.getItem(cacheKey)||"{}");if(!cache||typeof cache!=="object")cache={};const selected=localStorage.getItem(selectionKey);if(W.stations.some(s=>String(s.id)===selected))$("place").value=selected;} catch {cache={};}
  try{favorite=localStorage.getItem(favoriteKey);if(W.stations.some(s=>String(s.id)===favorite))$("place").value=favorite;else favorite=null;}catch{}
  const station=()=>W.stations.find(s=>String(s.id)===$("place").value);
  const stamp=t=>W.date(t,{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"})+" Uhr";
  const hour=t=>W.date(t,{hour:"2-digit",minute:"2-digit"});
  const metric=(label,v)=>`<div class="metric"><span>${label}</span><b>${v}</b></div>`;
  const E=globalThis.WeatherExtras;
  let regional={};
  try{regional=JSON.parse(localStorage.getItem("mein-wetter-regional-v1")||"{}");if(!regional||typeof regional!=="object")regional={};}catch{}
  const escape=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  function estimatedLevel(data,stored){
    if(!data||!W.finite(data.value)||data.error)return "<p>Keine Pegelschätzung: aktueller Durchfluss nicht erfolgreich bestätigt.</p>";
    const age=Date.now()-Date.parse(data.sourceTimestamp);
    if(stored||!Number.isFinite(age)||age>3600000||age< -300000)return "<p>Keine aktuelle Pegelschätzung: Durchfluss ist gespeichert oder die Messzeit zu alt/ungültig.</p>";
    const estimate=globalThis.PegelModel?.estimate(data.value);
    if(!estimate)return "<p>Keine Pegelschätzung außerhalb des Modellbereichs 792–4.210 m³/s.</p>";
    return `<div class="metric"><span>Geschätzter Pegelstand · kein Messwert</span><b>ca. ${W.fmt(estimate.value,"cm")}</b><p class="regional-note">Historischer Referenzbereich: ${W.fmt(estimate.low,"",0)}–${W.fmt(estimate.high,"cm",0)} (±5 cm; kein statistisches Konfidenzintervall und keine Garantie).${estimate.sparse?"<br>In diesem Durchflussbereich liegen nur wenige Kalibrierungsdaten vor.":""}</p></div><details><summary>Modell & Grenzen</summary><p>Monotone Kurve aus 365 NÖ-Tagesmitteln 2025. Unabhängige Prüfung 2026: 283 von 344 Tagen innerhalb des Modellbereichs, mittlerer absoluter Fehler 0,33 cm, größter Fehler 4,11 cm. Zusätzlich 1.117 von 1.165 zeitgleichen Einzelmesspaaren vom 08.–12.12.2026 geprüft: mittlerer Fehler 0,28 cm.</p><p>Der Referenzbereich ±5 cm ist aus dem größten beobachteten Tagesfehler aufgerundet. Rückstau, Änderungen der Abflusskurve und andere Zeiträume können größere Abweichungen verursachen. Keine amtliche Abflusskurve, keine Warnfunktion. Historische Rohdaten: Land Niederösterreich.</p></details>`;
  }
  function renderRegional(s){
    const keys=s.id===11042?["discharge",...(window.WEATHER_CONFIG.regionalWorker?["pegel"]:[])]:s.id===11357?["lake","snow"]:[];
    $("regional-section").hidden=!keys.length;
    if(s.id===11008){
      $("regional-section").hidden=false;
      $("regional").innerHTML='<article class="day"><h3>Hochficht · Schneehöhen</h3><p class="regional-note">Schneehöhe auf Berg- und Talpiste sowie gemeldeten Neuschnee direkt im Bergfex-Schneebericht ansehen. Kein automatischer Abruf: Bergfex erlaubt keine direkten Browserabfragen von dieser App.</p><a href="https://www.bergfex.at/hochficht/schneebericht/" target="_blank" rel="noopener">Hochficht-Schneebericht bei Bergfex öffnen ↗</a><p class="regional-note">Zum Öffnen der Quelle ist eine Internetverbindung erforderlich. Pisten-Schneehöhen sind keine Schneehöhenmessung für Rohrbach.</p></article>';
      return;
    }
    if(s.id===11034){
      $("regional-section").hidden=false;
      $("regional").innerHTML='<article class="day"><h3>Wassertemperatur Alte Donau</h3><p class="regional-note">Den aktuellen Quellenwert direkt auf der Badewetter-Seite der Stadt Wien ansehen. Kein automatischer Temperaturabruf: Die Quelle erlaubt keine direkten Browserabfragen von dieser App.</p><a href="https://www.wien.gv.at/umwelt/badewetter" target="_blank" rel="noopener">Wassertemperatur bei Stadt Wien öffnen ↗</a><p class="regional-note">Quelle: Hydrografie Wien. Zum Öffnen der Quelle ist eine Internetverbindung erforderlich.</p></article>';
      return;
    }
    $("regional").innerHTML=keys.map(key=>{
      const source=E.sources[key],data=regional[key];
      if(key==="snow"){
        const valid=data?.provider==="Abtenau"&&W.finite(data.value)&&W.finite(data.freshSnow);
        const today=W.date(Date.now(),{year:"numeric",month:"2-digit",day:"2-digit"});
        const old=valid&&(data.reportDate!==today||data.error||!navigator.onLine||Date.now()-data.fetched>3600000);
        return `<article class="day"><h3>${source.title}</h3>${valid?`<div class="metrics">${metric("Schneehöhe Tal",W.fmt(data.value,"cm"))}${metric("Neuschnee (24h)",W.fmt(data.freshSnow,"cm"))}</div><p class="regional-note">Bericht vom ${escape(data.reportDate)} · Quelle: Abtenau<br>Abruf: ${stamp(data.fetched)}<br>${escape(data.note)}${old?"<br>Gespeicherter oder nicht heutiger Bericht – Aktualität nicht bestätigt.":""}</p>`:"<p>Kein bestätigter Abtenau-Schneebericht verfügbar.</p>"}${data?.error?"<p>Quelle nicht erreichbar oder Format geändert.</p>":""}<a href="${source.url}" target="_blank" rel="noopener">Genauere Infos bei Postalm ↗</a><p><a href="${source.sourceURL}" target="_blank" rel="noopener">Datenquelle: Abtenau-Schneebericht ↗</a></p></article>`;
      }
      const configured=Boolean(window.WEATHER_CONFIG.regionalWorker);
      const unavailable=!["lake","discharge"].includes(key)&&!configured?"Direktabruf vom Anbieter nicht freigegeben. Für automatische Werte muss der optionale Cloud-Dienst eingerichtet werden.":"Noch kein gültiger Quellenwert verfügbar.";
      const stored=data&&(!navigator.onLine||data.error||Date.now()-data.fetched>3600000||(data.sourceTimestamp&&Date.now()-Date.parse(data.sourceTimestamp)>3600000));
      return `<article class="day"><h3>${source.title}</h3>${data&&W.finite(data.value)?`<strong class="regional-value">${W.fmt(data.value,source.unit,1)}</strong><p class="regional-note">${escape(data.note)}${data.sourceTimestamp?"<br>Messung: "+stamp(data.sourceTimestamp):""}${data.sourceTime?"<br>Messzeit laut Quelle: "+escape(data.sourceTime):""}<br>Abruf: ${stamp(data.fetched)}${stored?"<br>Gespeicherter oder älterer Stand – nicht aktuell bestätigt.":""}</p>`:`<p>${unavailable}</p>`}${data?.error?"<p>Quelle nicht erreichbar oder nicht eindeutig auswertbar.</p>":""}<a href="${source.url}" target="_blank" rel="noopener">${key==="discharge"?"Datenquelle: ehyd.gv.at":"Originalquelle öffnen ↗"}</a>${key==="discharge"?`<p><a href="${E.sources.pegel.url}" target="_blank" rel="noopener">Wasserstand in cm & Prognose öffnen ↗</a></p>`:""}</article>`;
    }).join("");
    if(s.id===11042){const data=regional.discharge,stored=data&&(!navigator.onLine||data.error||Date.now()-data.fetched>3600000);const article=$("regional").querySelector("article");if(article){const block=document.createElement("div");block.innerHTML=estimatedLevel(data,stored);article.append(block);}}
  }
  async function refreshRegional(s){
    const keys=s.id===11042?["discharge",...(window.WEATHER_CONFIG.regionalWorker?["pegel"]:[])]:s.id===11357?["lake","snow"]:[];
    await Promise.allSettled(keys.map(async key=>{
      if(!["lake","discharge","snow"].includes(key)&&!window.WEATHER_CONFIG.regionalWorker)return;
      try{
        let data;
        if(key==="snow")data=E.abtenau(await fetchJSON(E.sources.snow.dataURL));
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
    const s=station(),entry=cache[s.id]||{},now=Date.now(),warnings=[];
    $("current-title").textContent=s.name;
    $("favorite").setAttribute("aria-pressed",String(String(s.id)===favorite));
    $("favorite").textContent=String(s.id)===favorite?"★ Lieblingsort entfernen":"☆ Als Lieblingsort speichern";
    const fav=W.stations.find(p=>String(p.id)===favorite);
    $("favorite-status").textContent=fav?"Startort: "+fav.name:"Ohne Lieblingsort startet die App am zuletzt gewählten Ort.";
    const c=s.forecastOnly?null:entry.current;
    if(c) {
      $("current").innerHTML=`<strong class="temperature">${W.fmt(c.temp,"°C",1)}</strong><div class="metrics">${metric("Wind",W.fmt(c.wind,"km/h"))}${metric("Böen",W.fmt(c.gust,"km/h"))}${W.finite(c.snow)?metric("Schneehöhe",W.fmt(c.snow,"cm")):""}</div><p class="note">Messung: ${stamp(c.time)}<br>Abruf: ${stamp(entry.currentFetched)}</p>${s.note?`<p class="note">${s.note}</p>`:""}`;
      if(now-Date.parse(c.time)>3600000)warnings.push("Messung älter als eine Stunde");
      if(now-entry.currentFetched>900000)warnings.push("gespeicherte Messdaten");
    } else $("current").innerHTML=`<p>${s.forecastOnly?"Für diesen Ort werden nur Prognosen angezeigt.":"Keine Messdaten verfügbar."}</p>${s.note?`<p class="note">${s.note}</p>`:""}`;
    const rows=W.upcoming(entry.forecast||[],now);
    const graph=W.chart(rows,Number($("horizon").value));
    $("chart").innerHTML=graph.svg;$("chart-table").innerHTML=graph.table;
    renderRegional(s);
    const hours=rows.length?rows.filter(r=>Date.parse(r.time)<Date.parse(rows[0].time)+8*3600000):[];
    $("hours").innerHTML=hours.length?hours.map(r=>{const [icon,text]=W.condition(r);return `<article class="hour"><time datetime="${r.time}">${hour(r.time)}</time><span class="symbol" aria-label="${text}">${icon}</span><strong>${W.fmt(r.temp,"°")}</strong><small>${W.date(r.time,{day:"2-digit",month:"2-digit"})}<br>${W.fmt(r.tp,"mm",1)}</small></article>`;}).join(""):"<p>Keine zukünftige Prognose verfügbar.</p>";
    $("days").innerHTML=W.daily(rows).map(d=>{const [icon,text]=W.condition(d),label=d.key===W.dayKey(now)?"Heute":W.date(d.first,{weekday:"long"});return `<article class="day"><div class="day-head"><h3>${label}</h3><b>${W.fmt(d.high,"°")} / ${W.fmt(d.low,"°")}</b></div><p><span class="symbol" aria-hidden="true">${icon}</span>${text}</p><p>${W.date(d.first,{day:"2-digit",month:"2-digit"})} · ${hour(d.first)}–${hour(d.last)} Uhr · ${d.count} Stundenwerte</p><div class="day-values"><span>Wind Ø ${W.fmt(d.wind,"km/h")}</span><span>Böen max. ${W.fmt(d.gust,"km/h")}</span><span>Niederschlag ${W.fmt(d.tp,"mm",1)}</span></div>${d.missing?"<p>Unvollständige Daten; Kennzahlen nur aus verfügbaren Werten.</p>":""}</article>`;}).join("");
    if(entry.forecastFetched){if(now-entry.forecastFetched>3600000)warnings.push("gespeicherte Prognose");warnings.push("Prognose abgerufen: "+stamp(entry.forecastFetched));}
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
    if(busy)return;
    if(!navigator.onLine){render();return;}
    busy=true;lastAttempt=Date.now();$("refresh").disabled=true;render();
    const s=station();
    // Regional sources are independent: they never block GeoSphere weather rendering.
    refreshRegional(s);
    const results=await Promise.allSettled([s.forecastOnly?Promise.resolve(null):fetchJSON(W.currentURL()).then(data=>W.current(data,s)),fetchJSON(W.forecastURL(s)).then(W.forecast)]);
    const entry=cache[s.id]||{};
    const names=["Messwerte","Prognose"],keys=["current","forecast"],errors=[];
    results.forEach((r,i)=>{if(r.status==="fulfilled"){entry[keys[i]]=r.value;entry[keys[i]+"Fetched"]=Date.now();}else{errors.push(names[i]+" nicht erreichbar – letzter gespeicherter Stand, falls vorhanden");console.warn(names[i],r.reason);}});
    entry.error=errors.join(" · ");cache[s.id]=entry;
    try{localStorage.setItem(cacheKey,JSON.stringify(cache));}catch{entry.error+=(entry.error?" · ":"")+"Lokale Speicherung nicht möglich";}
    busy=false;$("refresh").disabled=false;render();
    if(station().id!==s.id)refresh();
  }
  $("refresh").addEventListener("click",refresh);
  $("horizon").addEventListener("change",render);
  $("favorite").addEventListener("click",()=>{const next=String(station().id)===favorite?null:String(station().id);try{if(next)localStorage.setItem(favoriteKey,next);else localStorage.removeItem(favoriteKey);favorite=next;render();}catch{$("favorite-status").textContent="Lieblingsort konnte nicht gespeichert werden.";}});
  $("place").addEventListener("change",()=>{try{localStorage.setItem(selectionKey,$("place").value);}catch{}render();refresh();});
  window.addEventListener("offline",render);
  window.addEventListener("online",refresh);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden){render();if(Date.now()-lastAttempt>300000)refresh();}});
  if("serviceWorker" in navigator && location.protocol==="https:")navigator.serviceWorker.register("./sw.js").catch(console.warn);
  render();refresh();
})();