/* Pure data functions, shared by the app and browser tests. No dependencies. */
"use strict";
window.Weather = (() => {
  const stations = [
    {id:11034,name:"Wien Innere Stadt",lat:48.19833,lon:16.36694},
    {id:11008,name:"Rohrbach",lat:48.56722,lon:14.00444},
    {id:11042,name:"Kritzendorf",lat:48.349998,lon:16.316668,note:"Messwerte aus Wien-Stammersdorf (8,2 km entfernt); Prognose für Kritzendorf."},
    {id:11357,name:"St. Wolfgang",lat:47.74028,lon:13.44194}
  ];
  const base = "https://dataset.api.hub.geosphere.at/v1/";
  const finite = x => typeof x === "number" && Number.isFinite(x);
  const value = (p, key, i) => finite(p[key]?.data?.[i]) ? p[key].data[i] : null;
  const scale = (x, k) => finite(x) ? x*k : null;
  const fmt = (x, unit="", digits=0) => finite(x) ? `${x.toLocaleString("de-AT",{minimumFractionDigits:digits,maximumFractionDigits:digits})}${unit ? " " + unit : ""}` : "–";
  const date = (time, options) => new Intl.DateTimeFormat("de-AT",{timeZone:"Europe/Vienna",...options}).format(new Date(time));
  const dayKey = time => date(time,{year:"numeric",month:"2-digit",day:"2-digit"});
  function currentURL() {
    const q = new URLSearchParams({parameters:"TL,FF,FFX,SCHNEE",station_ids:stations.map(s=>s.id).join(",")});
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
  return {stations,finite,fmt,date,dayKey,currentURL,forecastURL,current,forecast,condition,upcoming,daily};
})();