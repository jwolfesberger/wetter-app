"use strict";
globalThis.Gauge=(()=>{
  const base="https://www.noe.gv.at/wasserstand/kidata/stationdata/";
  const observedURL=base+"207241_Wasserstand_3Tage.csv",forecastURL=base+"207241_WasserstandPrognose_48Stunden.csv";
  const url="https://www.noe.gv.at/wasserstand/#/de/Messstellen/Details/207241/WasserstandPrognose/48Stunden";
  const finite=x=>typeof x==="number"&&Number.isFinite(x);
  const valid=x=>finite(x)&&x>=-200&&x<=3000;
  function parseCSV(text,forecast=false){
    if(typeof text!=="string"||text.length>3000000)throw Error("Ungültige Pegeldatei");
    text=text.replace(/^\uFEFF/,"").replace(/\r/g,"");
    const header=(name,value)=>new RegExp("^"+name+";"+value+";*\\s*$","m").test(text);
    if(!header("Stationsname","Korneuburg")||!header("Stationsnummer","207241")||!header("Parameter",forecast?"WasserstandPrognose":"Wasserstand")||!header("Einheit","cm")||!(forecast?/^Zeitreihenname;Wahrscheinlichste Prognose;/m:/^Zeitreihenname;Messwerte\s*$/m).test(text))throw Error("Falsche Pegelstation, Zeitreihe oder Einheit");
    const map=new Map();
    for(const line of text.split("\n")){
      if(!/^\d{4}-\d{2}-\d{2} /.test(line))continue;
      const cells=line.trim().split(";"),time=WeatherExtras.viennaTime(cells[0]);
      const number=s=>typeof s==="string"&&/^-?\d+(?:[,.]\d+)?$/.test(s.trim())?Number(s.trim().replace(",",".")):null;
      const value=number(cells[1]);
      const low=forecast?number(cells[2]):null,high=forecast?number(cells[3]):null;
      // Preserve missing/sentinel values as explicit gaps, not zeros or interpolations.
      const row={time,value:valid(value)?value:null};
      if(forecast){row.low=valid(low)?low:null;row.high=valid(high)?high:null;if(row.low!==null&&row.high!==null&&(row.low>row.high||(row.value!==null&&(row.value<row.low||row.value>row.high))))throw Error("Widersprüchliches Prognoseband");}
      if(map.has(time)&&JSON.stringify(map.get(time))!==JSON.stringify(row))throw Error("Widersprüchliche Pegelzeit");
      map.set(time,row);
    }
    const rows=[...map.values()].sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));
    if(!rows.some(r=>r.value!==null))throw Error("Keine gültigen Pegelwerte");
    return rows;
  }
  function validate(data,now=Date.now()){
    if(data?.station!==207241||data.location!=="Korneuburg"||data.unit!=="cm"||data.source!=="Land Niederösterreich"||data.observedURL!==observedURL||data.forecastURL!==forecastURL||!Number.isFinite(Date.parse(data.retrievedAt))||!/(Z|[+-]\d{2}:\d{2})$/.test(data.retrievedAt)||Date.parse(data.retrievedAt)>now+300000)throw Error("Ungültige Pegeldaten");
    for(const key of ["observed","forecast"]){
      const rows=data[key];let previous=-Infinity;
      if(!Array.isArray(rows)||!rows.length||rows.length>10000)throw Error("Ungültige Pegelreihe");
      for(const row of rows){const t=Date.parse(row.time);if(!Number.isFinite(t)||!/(Z|[+-]\d{2}:\d{2})$/.test(row.time)||t<=previous||(row.value!==null&&!valid(row.value)))throw Error("Ungültiger Pegelpunkt");previous=t;
        if(key==="observed"&&t>Date.parse(data.retrievedAt)+300000)throw Error("Zukünftige Messung");
        if(key==="forecast"&&["low","high"].some(k=>row[k]!==null&&!valid(row[k])))throw Error("Ungültiges Prognoseband");
        if(key==="forecast"&&row.low!==null&&row.high!==null&&(row.low>row.high||(row.value!==null&&(row.low>row.value||row.high<row.value))))throw Error("Widersprüchliches Prognoseband");
      }
      if(!rows.some(r=>r.value!==null))throw Error("Leere Pegelreihe");
    }
    return data;
  }
  function chart(data){
    const W=Weather,observed=data.observed,latest=observed.filter(r=>r.value!==null).at(-1);
    // Hide the historical portion of the forecast behind actual observations.
    const forecast=data.forecast.filter(r=>Date.parse(r.time)>Date.parse(latest.time));
    const all=[...observed,...forecast],min=Date.parse(observed[0].time),max=Math.max(Date.parse(latest.time)+3600000,...all.map(r=>Date.parse(r.time)));
    const values=all.flatMap(r=>[r.value,r.low,r.high]).filter(finite);
    const low=Math.floor((Math.min(...values)-10)/20)*20,high=Math.ceil((Math.max(...values)+10)/20)*20;
    const x=t=>52+(Date.parse(t)-min)/(max-min)*510,y=v=>225-(v-low)/(high-low)*185;
    let svg='<svg viewBox="0 0 600 285" role="img" aria-label="Donaupegel Korneuburg: gemessener Verlauf und Prognose in Zentimetern"><title>Amtlicher Pegelverlauf und Prognose Korneuburg</title>';
    for(let i=0;i<=4;i++){const value=low+(high-low)*i/4,yy=y(value);svg+=`<path d="M52 ${yy}H562" stroke="#e8e8e8"/><text x="45" y="${yy+4}" text-anchor="end">${W.fmt(value)}</text>`;}
    svg+='<text x="52" y="23">cm</text>';
    const paths=(rows,color,dashed=false)=>{let prev=null;for(const row of rows){if(row.value===null){prev=null;continue;}if(prev&&Date.parse(row.time)-Date.parse(prev.time)<=3600000)svg+=`<path d="M${x(prev.time)} ${y(prev.value)}L${x(row.time)} ${y(row.value)}" stroke="${color}" stroke-width="2.5" fill="none"${dashed?' stroke-dasharray="6 4"':''}/>`;svg+=`<circle cx="${x(row.time)}" cy="${y(row.value)}" r="1.3" fill="${color}"/>`;prev=row;}};
    let prev=null;
    for(const row of forecast){if(row.low===null||row.high===null){prev=null;continue;}if(prev&&Date.parse(row.time)-Date.parse(prev.time)<=3600000)svg+=`<path d="M${x(prev.time)} ${y(prev.low)}L${x(row.time)} ${y(row.low)}L${x(row.time)} ${y(row.high)}L${x(prev.time)} ${y(prev.high)}Z" fill="#dce4fa"/>`;prev=row;}
    paths(observed,"#3366ff");paths(forecast,"#5f5f5f",true);
    svg+=`<path d="M${x(latest.time)} 40V225" stroke="#969696" stroke-dasharray="3 4"/>`;
    for(let i=0;i<=4;i++){const t=new Date(min+(max-min)*i/4).toISOString();svg+=`<text x="${x(t)}" y="249" text-anchor="middle">${W.date(t,{day:"2-digit",month:"2-digit"})}</text><text x="${x(t)}" y="268" text-anchor="middle">${W.date(t,{hour:"2-digit",minute:"2-digit"})}</text>`;}
    svg+='</svg>';
    const table='<table><caption>Korneuburg · cm · Wiener Ortszeit</caption><thead><tr><th>Zeit</th><th>Reihe</th><th>cm</th><th>Band</th></tr></thead><tbody>'+all.map((r,i)=>`<tr><td>${W.date(r.time,{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}</td><td>${i<observed.length?"Messung":"Prognose"}</td><td>${W.fmt(r.value)}</td><td>${finite(r.low)&&finite(r.high)?W.fmt(r.low)+"–"+W.fmt(r.high):"–"}</td></tr>`).join("")+"</tbody></table>";
    return {svg,table,latest,hasForecast:forecast.some(r=>r.value!==null)};
  }
  function render(raw,failed=false,now=Date.now(),online=navigator.onLine){
    let data;try{data=validate(raw,now);}catch{return `<article class="day gauge-card"><h3>Donau · Pegel Korneuburg</h3><p>Noch keine amtlichen Pegeldaten verfügbar.</p><a href="${url}" target="_blank" rel="noopener">Quelle: Land NÖ ↗</a></article>`;}
    const W=Weather,g=chart(data),stale=failed||!online||now-Date.parse(data.retrievedAt)>20*3600000||now-Date.parse(g.latest.time)>20*3600000;
    const expired=!data.forecast.some(r=>r.value!==null&&Date.parse(r.time)>now);
    const stamp=t=>W.date(t,{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"});
    const warning=!stale&&g.latest.value>450?'<p class="level-warning">⚠ Letzter Messwert über 450 cm · persönlicher Schwellenhinweis, keine amtliche Warnung.</p>':"";
    return `<article class="day gauge-card"><h3>Donau · Pegel Korneuburg</h3><strong class="regional-value">${W.fmt(g.latest.value,"cm")}</strong><p class="regional-note">Messung: ${stamp(g.latest.time)} Uhr · Abruf: ${stamp(data.retrievedAt)} Uhr${stale?"<br>Gespeichert / älter – unbestätigt.":""}${expired?"<br>Prognose abgelaufen.":""}${failed?"<br>Datenabruf fehlgeschlagen.":""}</p>${warning}<div class="chart-wrap">${g.svg}</div><p class="muted">Blau: Messung · gestrichelt: Prognose · hell: Quellenband</p>${g.hasForecast?"":"<p>Keine Prognose nach dem letzten Messwert verfügbar.</p>"}<a href="${url}" target="_blank" rel="noopener">Quelle: Land NÖ ↗</a><details><summary>Werte & Hinweise</summary><p>Ungeprüfte Rohdaten, keine Pegelschätzung aus Durchfluss. Prognose und Band laut Quelle, keine Garantie. Abruf geplant 08:00 / 14:00 Uhr (Wien), kann verzögert sein. Keine Echtzeitwarnung. Messort Korneuburg.</p><div class="table-wrap">${g.table}</div></details></article>`;
  }
  function alertHTML(raw,failed=false,now=Date.now(),online=navigator.onLine){
    let data;try{data=validate(raw,now);}catch{return '<strong>Pegelprüfung nicht verfügbar</strong><p>Keine gültigen Pegeldaten. Keine Entwarnung.</p>';}
    const latest=data.observed.filter(r=>r.value!==null).at(-1);
    const future=data.forecast.filter(r=>r.value!==null&&Date.parse(r.time)>Math.max(now,Date.parse(latest.time)));
    const exceed=future.filter(r=>r.value>450),measured=latest.value>450;
    const stale=failed||!online||now-Date.parse(data.retrievedAt)>20*3600000||now-Date.parse(latest.time)>20*3600000;
    if(!measured&&!exceed.length)return stale||!future.length?'<strong>Pegelprüfung unbestätigt</strong><p>Stand älter, offline, Abruf fehlgeschlagen oder Prognose abgelaufen. Keine Entwarnung.</p>':"";
    const W=Weather,stamp=t=>W.date(t,{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})+" Uhr";
    const peak=exceed.reduce((best,r)=>!best||r.value>best.value?r:best,null);
    return `<strong>⚠ Donaupegel Korneuburg über 450 cm${stale?" · unbestätigter Stand":""}</strong>${measured?`<p>Letzte Messung: ${W.fmt(latest.value,"cm")} · ${stamp(latest.time)}</p>`:""}${peak?`<p>Prognose über 450 cm ab ${stamp(exceed[0].time)}.<br>Prognosespitze: ${W.fmt(peak.value,"cm")} · ${stamp(peak.time)}</p>`:""}<p>Quellenabruf: ${stamp(data.retrievedAt)}${stale?" · gespeichert / älter, offline oder Abruffehler":""}. Persönlicher Hinweis, keine amtliche Warnung.</p><a href="${url}" target="_blank" rel="noopener">Amtlichen Pegel prüfen ↗</a>`;
  }
  return {observedURL,forecastURL,url,parseCSV,validate,chart,render,alertHTML};
})();