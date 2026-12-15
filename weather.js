/* Pure data functions, shared by the app and browser tests. No dependencies. */
"use strict";
window.Weather = (() => {
  const stations = [
    {id:11034,name:"Wien",lat:48.19833,lon:16.36694},
    {id:11008,name:"Rohrbach",lat:48.56722,lon:14.00444},
    {id:11042,name:"Kritzendorf",lat:48.349998,lon:16.316668,note:"Messwerte aus Wien-Stammersdorf (8,2 km entfernt); Prognose für Kritzendorf."},
    {id:11357,name:"St. Wolfgang",lat:47.74028,lon:13.44194},
    {id:11201,klimaId:130,name:"Sillian",lat:46.74644,lon:12.42358},
    {id:"josef-rad",name:"Rad",forecastOnly:true,commute:true,lat:48.19833,lon:16.36694}
  ];
  const base = "https://dataset.api.hub.geosphere.at/v1/";
  const finite = x => typeof x === "number" && Number.isFinite(x);
  const value = (p, key, i) => finite(p[key]?.data?.[i]) ? p[key].data[i] : null;
  const scale = (x, k) => finite(x) ? x*k : null;
  const fmt = (x, unit="", digits=0) => finite(x) ? `${x.toLocaleString("de-AT",{minimumFractionDigits:digits,maximumFractionDigits:digits})}${unit ? " " + unit : ""}` : "–";
  const date = (time, options) => new Intl.DateTimeFormat("de-AT",{timeZone:"Europe/Vienna",...options}).format(new Date(time));
  const dayKey = time => date(time,{year:"numeric",month:"2-digit",day:"2-digit"});
  function currentURL() {
    const q = new URLSearchParams({parameters:"TL,FF,FFX,SCHNEE",station_ids:stations.filter(s=>!s.forecastOnly).map(s=>s.id).join(",")});
    return base+"station/current/tawes-v1-10min?"+q;
  }
  function forecastURL(station) {
    const q = new URLSearchParams();
    ["2t","tp","sf","10u","10v","10fg","tcc","sund"].forEach(p=>q.append("parameters",p));
    q.append("lat_lon",`${station.lat},${station.lon}`);
    return base+"timeseries/forecast/nwp-v2-1h-1km?"+q;
  }
  function validate(data) {
    if (!Array.isArray(data?.timestamps) || !data.timestamps.length || !Array.isArray(data.features) || !data.features.length || data.timestamps.some(t=>!Number.isFinite(Date.parse(t)))) throw new Error("Unerwartetes GeoSphere-Datenformat");
  }
  function current(data, station) {
    validate(data);
    const feature = data.features.find(f=>String(f.properties?.station)===String(station.id));
    if (!feature?.properties?.parameters) throw new Error("Keine Messwerte für diesen Ort");
    const p = feature.properties.parameters;
    const i = data.timestamps.reduce((best,t,j)=>Date.parse(t)>Date.parse(data.timestamps[best])?j:best,0);
    return {time:data.timestamps[i],temp:value(p,"TL",i),wind:scale(value(p,"FF",i),3.6),gust:scale(value(p,"FFX",i),3.6),snow:value(p,"SCHNEE",i)};
  }
  function forecast(data) {
    validate(data);
    // Exactly one coordinate per request: no dependence on multi-location feature ordering.
    if (data.features.length !== 1 || !data.features[0]?.properties?.parameters) throw new Error("Unerwartete Prognosezuordnung");
    const p = data.features[0].properties.parameters;
    return data.timestamps.map((time,i)=>{
      const u=value(p,"10u",i),v=value(p,"10v",i);
      return {time,temp:value(p,"2t",i),tp:value(p,"tp",i),sf:value(p,"sf",i),cloud:value(p,"tcc",i),sun:scale(value(p,"sund",i),1/60),wind:finite(u)&&finite(v)?Math.hypot(u,v)*3.6:null,gust:scale(value(p,"10fg",i),3.6)};
    }).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time));
  }
  function condition(r) {
    const wet=finite(r.tp)&&r.tp>=.1, snow=finite(r.sf)&&r.sf>=.1;
    if(snow) return wet&&Math.round((r.tp-r.sf)*1e6)/1e6>=.1?["🌨️","Regen und Schnee"]:["❄️","Schnee"];
    if(wet) return finite(r.sf)?["🌧️","Regen"]:["💧","Niederschlag"];
    if(!finite(r.tp)) return ["—","Keine Wetterlage"];
    if(finite(r.sun)&&r.sun>0) return finite(r.cloud)&&r.cloud<=25?["☀️","Sonnig"]:["🌤️","Teils sonnig"];
    if(!finite(r.cloud)) return ["—","Keine Wetterlage"];
    return r.cloud<=25?["🌙","Klar"]:["☁️",r.cloud<85?"Wolkig":"Bedeckt"];
  }
  const upcoming = (rows, now=Date.now()) => rows.filter(r=>Date.parse(r.time)>=Math.floor(now/3600000)*3600000);
  function aggregate(rows, key, operation) {
    const values=rows.map(r=>r[key]).filter(finite);
    if(!values.length) return null;
    if(operation==="sum") return values.reduce((a,b)=>a+Math.max(0,b),0);
    if(operation==="min") return Math.min(...values);
    if(operation==="max") return Math.max(...values);
    return values.reduce((a,b)=>a+b,0)/values.length;
  }
  function daily(rows) {
    const groups=new Map();
    rows.forEach(r=>{const k=dayKey(r.time);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r);});
    return [...groups].map(([key,rs])=>({key,first:rs[0].time,last:rs[rs.length-1].time,count:rs.length,low:aggregate(rs,"temp","min"),high:aggregate(rs,"temp","max"),wind:aggregate(rs,"wind","mean"),gust:aggregate(rs,"gust","max"),tp:aggregate(rs,"tp","sum"),sf:aggregate(rs,"sf","sum"),cloud:aggregate(rs,"cloud","mean"),sun:aggregate(rs,"sun","sum"),missing:rs.some(r=>["temp","tp","sf","wind","gust","cloud","sun"].some(k=>!finite(r[k])))}));
  }
  function chart(rows, hours=24) {
    if(!rows.length)return {svg:"<p>Keine zukünftige Prognose verfügbar.</p>",table:""};
    const start=Date.parse(rows[0].time),duration=hours*3600000;
    const data=rows.filter(r=>Date.parse(r.time)<start+duration);
    const temps=data.map(r=>r.temp).filter(finite),rain=data.map(r=>r.tp).filter(finite);
    const low=temps.length?Math.floor(Math.min(...temps)/2)*2-2:0;
    const high=temps.length?Math.ceil(Math.max(...temps)/2)*2+2:10;
    const maxRain=Math.max(1,...rain.map(x=>Math.max(0,x)));
    const x=t=>50+(Date.parse(t)-start)/duration*500+500/hours/2;
    const y=t=>220-(t-low)/(high-low)*185;
    let svg='<svg viewBox="0 0 600 330" role="img" aria-label="Stundenprognose: Temperatur links, Niederschlag rechts, Sonnenminuten in der gelben Leiste unten"><title>Temperatur in Grad Celsius, Niederschlag in Millimeter und Sonnenschein in Minuten je Stunde</title>';
    const showZero=temps.length>0&&low<=0&&high>=0;
    for(let i=0;i<=4;i++){const yy=220-i*185/4;svg+=`<path d="M50 ${yy}H550" stroke="#e8e8e8"/>${!showZero||Math.abs(yy-y(0))>=15?`<text x="43" y="${yy+4}" text-anchor="end">${fmt(low+i*(high-low)/4,"",1)}</text>`:""}<text x="558" y="${yy+4}">${fmt(i*maxRain/4,"",1)}</text>`;}
    svg+='<text x="50" y="20">°C</text><text x="550" y="20">mm</text>';
    let previous=null;
    data.forEach(r=>{
      const xx=x(r.time);
      if(finite(r.tp)){const hh=Math.max(0,r.tp)/maxRain*185;svg+=`<rect x="${xx-500/hours*.3}" y="${220-hh}" width="${500/hours*.6}" height="${hh}" fill="#969696"><title>${date(r.time,{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}: ${fmt(r.tp,"mm",1)}</title></rect>`;}
      if(finite(r.temp)){const yy=y(r.temp);if(previous&&Date.parse(r.time)-Date.parse(previous.time)===3600000)svg+=`<path d="M${x(previous.time)} ${y(previous.temp)}L${xx} ${yy}" fill="none" stroke="#3366ff" stroke-width="3"/>`;svg+=`<circle cx="${xx}" cy="${yy}" r="3" fill="#3366ff"><title>${date(r.time,{hour:"2-digit",minute:"2-digit"})}: ${fmt(r.temp,"°C",1)}</title></circle>`;previous=r;}else previous=null;
    });
    if(showZero)svg+=`<g class="temperature-zero"><path d="M50 ${y(0)}H550" stroke="#5f5f5f" stroke-width="1.5" stroke-dasharray="5 4"><title>0 °C · Gefrierpunkt</title></path><text x="43" y="${y(0)+4}" text-anchor="end">0,0</text></g>`;
    data.forEach((r,i)=>{if(i%Math.ceil(hours/4)===0)svg+=`<text x="${x(r.time)}" y="245" text-anchor="middle">${date(r.time,{hour:"2-digit",minute:"2-digit"})}</text><text x="${x(r.time)}" y="264" text-anchor="middle">${date(r.time,{day:"2-digit",month:"2-digit"})}</text>`;});
    // GeoSphere sund describes the preceding forecast interval (seconds -> minutes
    // in forecast()). Missing/out-of-range values are not interpreted as no sun.
    const sunMinutes=r=>finite(r.sun)&&r.sun>=0&&r.sun<=60?r.sun:null;
    svg+='<g class="sunshine-strip"><text x="50" y="287">Sonne · min/h</text><text x="550" y="287" text-anchor="end">0 grau · 60 kräftig gelb · ? fehlt</text>';
    data.forEach(r=>{
      const minutes=sunMinutes(r),xx=x(r.time),width=500/hours*.92;
      const label=`Bis ${date(r.time,{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}: ${minutes===null?"Sonnenprognose fehlt":fmt(minutes,"Minuten Sonne",0)+" in der vorherigen Stunde"}`;
      svg+=`<g class="sunshine-hour"><title>${label}</title><rect x="${xx-width/2}" y="298" width="${width}" height="20" rx="1" fill="${minutes===null?"#ffffff":minutes===0?"#e8e8e8":"#f2b600"}"${minutes===null?' stroke="#969696" stroke-dasharray="2 2"':minutes>0?` fill-opacity="${.18+.82*minutes/60}"`:""}/>${minutes===null?`<text x="${xx}" y="313" text-anchor="middle">?</text>`:""}</g>`;
    });
    svg+='</g>';
    svg+='</svg>';
    const table='<table><caption>Verfügbare Stundenprognose · Niederschlag und Sonne jeweils in der vorherigen Stunde</caption><thead><tr><th>Zeit (Wien)</th><th>°C</th><th>mm</th><th>Sonne (min/h)</th></tr></thead><tbody>'+data.map(r=>`<tr><td>${date(r.time,{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}</td><td>${fmt(r.temp,"",1)}</td><td>${fmt(r.tp,"",1)}</td><td>${fmt(sunMinutes(r),"",0)}</td></tr>`).join("")+'</tbody></table>';
    return {svg,table};
  }
  return {stations,finite,fmt,date,dayKey,currentURL,forecastURL,current,forecast,condition,upcoming,daily,chart};
})();