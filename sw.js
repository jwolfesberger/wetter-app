"use strict";
const CACHE="mein-wetter-shell-v41";
const ASSETS=["./","./index.html","./styles.css","./weather.js","./extras.js","./config.js","./pegel-model.js","./pegel.js","./commute.js","./app.js","./icon.svg","./apple-touch-icon.png","./manifest.webmanifest"];
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS.map(path=>new Request(path,{cache:"reload"})))).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("mein-wetter-shell-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=="GET"||url.origin!==self.location.origin||!ASSETS.some(path=>new URL(path,self.registration.scope).href===url.href))return;
  // Network-first for app files; live API data are deliberately never intercepted.
  event.respondWith(fetch(new Request(event.request,{cache:"no-cache"})).then(response=>{if(response.ok){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(cache=>cache.put(event.request,copy)));}return response;}).catch(()=>caches.match(event.request)));
});