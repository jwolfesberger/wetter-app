"use strict";
globalThis.Commute=(()=>{
  const W=Weather;
  const destination={lat:48.2486372,lon:16.3699478};
  const parts=t=>Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Vienna",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(t)).filter(p=>p.type!=="literal").map(p=>[p.type,p.value]));
  const key=t=>{const p=parts(t);return `${p.year}-${p.month}-${p.day}`;};
  const minute=t=>{const p=parts(t);return Number(p.hour)*60+Number(p.minute);};
  function assess(v){
    const reasons=[];let severity=0;
    const flag=(level,text)=>{severity=Math.max(severity,level);reasons.push(text);};
    if(v.gust>=50)flag(2,"Starke Böen");else if(v.gust>=35)flag(1,"Böiger Wind");
    if(v.wind>=30)flag(2,"Starker Wind");else if(v.wind>=20)flag(1,"Viel Wind");
    if(v.rainMax>=2)flag(2,"Kräftiger Niederschlag");else if(v.rainMax>=.2)flag(1,"Niederschlag");
    if(v.snowMax>=.1)flag(2,"Schneefall");
    if(v.low<=0)flag(2,"Frost – Glätte möglich");else if(v.low<=3)flag(1,"Kalt – Glätte nicht ausgeschlossen");else if(v.temp<8)flag(1,"Kühl");
    if(v.temp>=32)flag(2,"Große Hitze");else if(v.temp>=27)flag(1,"Warm");
    return {severity,verdict:["Radfahren angenehm","Radfahren ungemütlich","Sehr unwirtlich – Rad eher stehen lassen"][severity],reasons};
  }
  function windows(start,end,now=Date.now()){
    const a=new Map(start.map(r=>[Date.parse(r.time),r])),b=new Map(end.map(r=>[Date.parse(r.time),r]));
    const days=[...new Set([...start,...end].map(r=>key(r.time)))].sort();
    const result=[];
    for(const day of days){
      const weekday=new Date(day+"T12:00:00Z").getUTCDay();if(weekday===0||weekday===6)continue;
      for(const win of [{name:"Hinfahrt",from:450,to:510,label:"07:30–08:30"},{name:"Retour",from:1020,to:1080,label:"17:00–18:00"}]){
        if(day<key(now)||(day===key(now)&&minute(now)>=win.to))continue;
        // NWP tp/sf are amounts in the PRECEDING hour. Select all overlapping intervals.
        const times=[...new Set([...a.keys(),...b.keys()])].filter(t=>key(t)===day&&Math.min(minute(t),win.to)>Math.max(minute(t)-60,win.from)).sort((x,y)=>x-y);
        const samples=times.flatMap(t=>[a.get(t),b.get(t)]);
        const coverage=times.reduce((s,t)=>s+Math.min(minute(t),win.to)-Math.max(minute(t)-60,win.from),0);
        const complete=coverage===win.to-win.from&&samples.every(r=>r&&["temp","tp","sf","wind","gust"].every(k=>W.finite(r[k])));
        if(!complete){result.push({day,...win,complete:false});continue;}
        const weight=t=>(Math.min(minute(t),win.to)-Math.max(minute(t)-60,win.from))/(win.to-win.from)/2;
        const mean=k=>times.reduce((s,t)=>s+weight(t)*(a.get(t)[k]+b.get(t)[k]),0);
        const v={temp:mean("temp"),wind:mean("wind"),rain:mean("tp"),gust:Math.max(...samples.map(r=>r.gust)),low:Math.min(...samples.map(r=>r.temp)),rainMax:Math.max(...samples.map(r=>r.tp)),snowMax:Math.max(...samples.map(r=>r.sf))};
        result.push({day,...win,complete:true,...v,...assess(v)});
      }
    }
    return result;
  }
  function render(start,end){
    const rows=windows(start,end);
    const cards=rows.map(r=>`<article class="day bike-card ${r.complete?"bike-"+r.severity:""}"><div class="day-head"><h3>${W.date(r.day+"T12:00:00Z",{weekday:"long",day:"2-digit",month:"2-digit"})}</h3><span>${r.name}</span></div><p>${r.label} Uhr</p>${r.complete?`<strong class="bike-verdict">${["☀","◐","⚠"][r.severity]} ${r.verdict}</strong><div class="day-values"><span>${W.fmt(r.temp,"°C",1)}</span><span>Niederschlag Ø ${W.fmt(r.rain,"mm/h",1)}</span><span>Wind Ø ${W.fmt(r.wind,"km/h")}</span><span>Böen max. ${W.fmt(r.gust,"km/h")}</span></div>${r.reasons.length?`<p>${r.reasons.join(" · ")}</p>`:""}`:'<p>Prognose unvollständig – keine Bewertung.</p>'}</article>`).join("");
    return '<h2>Josef Rad</h2><p class="muted">Mo–Fr · Innere Stadt ↔ Mooslackengasse</p>'+(cards||"<p>Noch keine Werktagsprognose verfügbar.</p>")+'<details class="card"><summary>Bewertung & Grenzen</summary><p>Gemittelte Prognose an Start und Ziel, keine Routenmessung. Stündliche Werte überlappender Intervalle; Niederschlag zeitanteilig, keine minutengenaue Vorhersage. Böen, Frost und kräftiger Niederschlag werden nicht weggemittelt. Keine Fahrzeitberechnung, keine Feiertagsfilterung.</p><p>Ungemütlich ab 0,2 mm/h Niederschlag, 20 km/h Wind, 35 km/h Böen, unter 8 °C oder ab 27 °C. Sehr unwirtlich ab 2 mm/h, 30 km/h Wind, 50 km/h Böen, Schneefall, Frost oder 32 °C. Komfortregeln, keine Sicherheitsfreigabe; Glätte und Gewitter nicht zuverlässig erfasst. Amtliche Warnungen beachten.</p><p>Ziel: ungefährer Straßenpunkt ohne Hausnummer. Koordinaten: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap-Mitwirkende, ODbL</a>.</p></details>';
  }
  return {destination,windows,assess,render};
})();