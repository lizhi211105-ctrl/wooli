/* Built by copy-assets.js. Relative URLs also work under a GitHub Pages subpath. */
const CONFIG = {"version":"2026120801","core":["index.html","style.2026120801.css","jspdf.umd.min.js","xlsx.full.min.js","wooli-theme.2026120303.js","export-tools.js","speech-input.js","keyboard-modal.js","survey-core.js","survey-ui.js","app.2026120801.js","pwa-client.js","survey.css","manifest.webmanifest","wooli-logo.png","icons/icon-192.png","icons/icon-512.png","icons/apple-touch-icon.png","billing/index.html","billing/style.css","billing/embedded.css","billing/app.js","billing/core.js","billing/save-image.js","billing/assets/wooli-logo.png"],"fonts":["fonts/baicha.woff2","fonts/banbao.ttf","fonts/muxie.ttf","fonts/siyuanhei.woff2","fonts/youyuan.woff2","fonts/yuanquan.woff2"],"hashes":{"index.html":"a659e243b64de1948265b31fe2c219fec145571e4c7725bf69994b47dcbb2f6c","style.2026120801.css":"a604815dd59d419cffa0ec3e2a25027a31c4a503ff1c1076b6367541942df032","jspdf.umd.min.js":"98ccf17aa10c20bb1301762618fcc9b6ab3a4e7f26b6071d64d0b41154df3875","xlsx.full.min.js":"c9506197caf809a075b6dee1da0d36fb19da7158ffe8a88e7b0c96c5d8623c99","wooli-theme.2026120303.js":"aa0afe1b9ee8ae22e9c93d2501274c17b1de9e7e91d8854547e6ecb4256e64eb","export-tools.js":"98a8b763a89ccc82c82a5dcedada7275b3cdddc0acddb2ed8e45f9a9ab0d6f57","speech-input.js":"4f657dd3b822000803e22bb6ca0c079e813830f7cb5eda118835fd0572e5ee6e","keyboard-modal.js":"99e05ceb080f0987f9853ef951dfc6bab295013e46fdd46f6aeebd330a2da505","survey-core.js":"274258afc785710c6946bbfe904f94d30685238afe9635514886abfe39140b29","survey-ui.js":"7b0510ba551f01c4184938cfd2d530afbd9de757021070eb5bd6ae05cf53754b","app.2026120801.js":"0ffc1d72864ff3ede99096301bd7ff4cf6fa51f7bba10b9b98f510f904c68679","pwa-client.js":"0f7adcf0db72c7f6bbd1e40073c28b18bad30bd8fa4e3aa5d1fa6fd592f5378b","survey.css":"74e16b05db9b85a70e509cd8e25bad4606aff8b5d86a4d511214dad58bab0f1a","manifest.webmanifest":"c95e795737116b1a16f41f9928c097f31a0aff78c831ba992fd598ba961c4455","wooli-logo.png":"d9496daa9d1316a5e277ec6b731a3f6abf40a102bc1450323849521936f90a95","icons/icon-192.png":"073b5ae041ed3329cda3eaf318987c809189883664ba0cd6f5a09b7760168f3d","icons/icon-512.png":"958870d43e27945375a31f519e9149a00f4ade45b8c2cb6a860fbc9515e9c371","icons/apple-touch-icon.png":"e115252683f1dd8c8c2360cb5ce014ce25a81d3c3af227ef43713a3f8824918f","billing/index.html":"8ded184eeec00e749ad3ac1a9bcd2b2b7d296ed1eaa76c3d69b0fafe7458d4b7","billing/style.css":"376d933c0ef41f8f517eaf33264de376dd7a7402e88a0803af0f2fdb5419e496","billing/embedded.css":"5079da0422b26afbeae92a552db04092275b63f2cc64336166a924bed296e853","billing/app.js":"33bd31cc6cb9ad1a49e228aafc94e512021581562be48dd655e48e30fed08461","billing/core.js":"4c4938135ab4cad2369aa1c0bb8c85e65dd826e7e752d8b9106cf027841c5abb","billing/save-image.js":"69a9df5f4633f3c12bc796f2d05a5c9f6d7e0ffd4c69cd7248dd055f9844e1e7","billing/assets/wooli-logo.png":"d9496daa9d1316a5e277ec6b731a3f6abf40a102bc1450323849521936f90a95","fonts/baicha.woff2":"390d33fa42425f4e6e3686206380a1e5e3a4ecde397fb9619e2327db368eb769","fonts/banbao.ttf":"8901d08f059fd24b77553518e702977a2b34b170e38df71b2abb1ff916b4cf8b","fonts/muxie.ttf":"9224ed562cf7e48e659eec037cfc1b4f137f4ced17cd45141ed20f0e5295e2da","fonts/siyuanhei.woff2":"a3672ab59aa50b8e2ed45ec95bb8b59b4e4c503c1e1661f68eb3b098a4c44d4a","fonts/youyuan.woff2":"32abf124329380df077b8af91746df1094cece434cc38576f5ac68b0c5426073","fonts/yuanquan.woff2":"d80564fdf9639b38db09a3d4702bdc1a52f1ade27a02a5646e206aea9fd38907"},"fontBytes":30444572};
const BASE = self.registration.scope;
const PREFIX = 'wooli-offline:' + new URL(BASE).pathname + ':';
const CACHE = PREFIX + CONFIG.version;
const META = new URL('__wooli_cache_metadata__', BASE).href;
const assetURL = path => new URL(path, BASE).href;
const paths = new Map([...CONFIG.core,...CONFIG.fonts].map(p=>[new URL(p,BASE).pathname,p]));
let fontsJob=null;
function usable(response,path){
  if(!response||!response.ok||response.type==='opaque')return false;
  // Static hosts may return the app HTML for a missing script/font: never cache that as an asset.
  return path.endsWith('.html') || !/text\/html/i.test(response.headers.get('content-type')||'');
}
// WebKit refuses redirected cached responses for document navigations. A fresh
// Response retains the bytes/headers while removing the network redirect history.
function cacheResponse(response){
  if(!response.redirected&&response.url)return response;
  const headers=new Headers(response.headers);
  headers.delete('content-encoding');headers.delete('content-length');
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
async function previousCaches(){
  const result=[];
  for(const name of (await caches.keys()).filter(n=>n.startsWith(PREFIX)&&n!==CACHE).reverse()){
    const cache=await caches.open(name),meta=await cache.match(META);
    if(meta){try{result.push({cache,meta:await meta.json()});}catch{}}
  }
  return result;
}
async function reuse(path,cache,previous){
  for(const old of previous){
    if(old.meta.hashes?.[path]!==CONFIG.hashes[path])continue;
    const response=await old.cache.match(assetURL(path));
    if(usable(response,path)){await cache.put(assetURL(path),cacheResponse(response));return true;}
  }
  return false;
}
async function download(path,cache){
  const response=await fetch(new Request(assetURL(path),{cache:'reload',credentials:'same-origin'}));
  if(!usable(response,path))throw new Error('无法下载 '+path);
  await cache.put(assetURL(path),response);
}
async function status(){
  const cache=await caches.open(CACHE);
  const core=(await Promise.all(CONFIG.core.map(p=>cache.match(assetURL(p))))).filter(Boolean).length;
  const fonts=(await Promise.all(CONFIG.fonts.map(p=>cache.match(assetURL(p))))).filter(Boolean).length;
  return {version:CONFIG.version,ready:core===CONFIG.core.length,core,total:CONFIG.core.length,fonts,fontTotal:CONFIG.fonts.length,fontBytes:CONFIG.fontBytes};
}
async function broadcast(data){
  for(const client of await self.clients.matchAll({type:'window',includeUncontrolled:true}))
    client.postMessage({type:'WOOLI_OFFLINE_PROGRESS',version:CONFIG.version,...data});
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE),previous=await previousCaches();let done=0;
  for(const path of CONFIG.core){
    if(!await reuse(path,cache,previous))await download(path,cache);
    await broadcast({phase:'core',done:++done,total:CONFIG.core.length});
  }
  // Preserve already-downloaded fonts across updates without delaying first use with font downloads.
  for(const path of CONFIG.fonts)await reuse(path,cache,previous);
  await cache.put(META,new Response(JSON.stringify({version:CONFIG.version,hashes:CONFIG.hashes}),{headers:{'content-type':'application/json'}}));
  // Repair the two redirect-affected releases even if Safari cannot open their UI.
  // Claiming does not reload clients or alter user data. Later releases wait normally.
  if(previous.some(old=>['2026120303','2026120304'].includes(old.meta.version)))await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith(PREFIX)&&name!==CACHE)await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const request=event.request;if(request.method!=='GET')return;
  const url=new URL(request.url),base=new URL(BASE);
  if(url.origin!==base.origin||!url.pathname.startsWith(base.pathname))return;
  let path=paths.get(url.pathname);
  if(request.mode==='navigate'&&(url.pathname===base.pathname||url.pathname===new URL('index.html',BASE).pathname))path='index.html';
  if(!path)return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE),cached=await cache.match(assetURL(path));
    if(cached)return cacheResponse(cached);
    try{
      const response=await fetch(request);
      if(usable(response,path))await cache.put(assetURL(path),cacheResponse(response.clone()));
      return usable(response,path)?cacheResponse(response):response;
    }catch{
      return new Response('此资源尚未下载。请联网后在“我的”中准备离线资源。',{status:503,headers:{'content-type':'text/plain;charset=utf-8'}});
    }
  })());
});
async function downloadFonts(){
  const cache=await caches.open(CACHE),previous=await previousCaches();let done=0;
  for(const path of CONFIG.fonts){
    if(!await cache.match(assetURL(path))&&!await reuse(path,cache,previous))await download(path,cache);
    await broadcast({phase:'fonts',done:++done,total:CONFIG.fonts.length});
  }
  return status();
}
self.addEventListener('message',event=>{
  const data=event.data||{},port=event.ports?.[0];
  if(data.type==='WOOLI_ACTIVATE_UPDATE'){self.skipWaiting();return;}
  if(data.type==='WOOLI_CACHE_STATUS')event.waitUntil(status().then(s=>port?.postMessage({ok:true,...s})));
  if(data.type==='WOOLI_DOWNLOAD_FONTS'){
    if(!fontsJob)fontsJob=downloadFonts().finally(()=>{fontsJob=null;});
    event.waitUntil(fontsJob.then(s=>port?.postMessage({ok:true,...s})).catch(error=>port?.postMessage({ok:false,error:error.message})));
  }
});
