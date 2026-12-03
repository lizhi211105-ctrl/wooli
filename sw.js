/* Built by copy-assets.js. Relative URLs also work under a GitHub Pages subpath. */
const CONFIG = {"version":"2026120309","core":["index.html","style.2026120309.css","jspdf.umd.min.js","xlsx.full.min.js","wooli-theme.2026120303.js","export-tools.js","speech-input.js","app.2026120309.js","pwa-client.js","manifest.webmanifest","avatar-default.png","wooli-logo.png","icons/icon-192.png","icons/icon-512.png","icons/apple-touch-icon.png","billing/index.html","billing/style.css","billing/embedded.css","billing/app.js","billing/core.js","billing/save-image.js","billing/assets/wooli-logo.png"],"fonts":["fonts/baicha.woff2","fonts/banbao.ttf","fonts/muxie.ttf","fonts/siyuanhei.woff2","fonts/youyuan.woff2","fonts/yuanquan.woff2"],"hashes":{"index.html":"e8994d365b3c625050328d289d5805ad48eee75a62eeac1ab946a79f4481f2bd","style.2026120309.css":"3fd4f8391df9243a710d48965086f4126b2ad6a20dbac7ecf5f1b7856d395733","jspdf.umd.min.js":"98ccf17aa10c20bb1301762618fcc9b6ab3a4e7f26b6071d64d0b41154df3875","xlsx.full.min.js":"c9506197caf809a075b6dee1da0d36fb19da7158ffe8a88e7b0c96c5d8623c99","wooli-theme.2026120303.js":"aa0afe1b9ee8ae22e9c93d2501274c17b1de9e7e91d8854547e6ecb4256e64eb","export-tools.js":"98a8b763a89ccc82c82a5dcedada7275b3cdddc0acddb2ed8e45f9a9ab0d6f57","speech-input.js":"4f657dd3b822000803e22bb6ca0c079e813830f7cb5eda118835fd0572e5ee6e","app.2026120309.js":"875f6bdd157262b47e8c1029b7399caf2fc129d72b2bfc58f1293320825071d3","pwa-client.js":"0f7adcf0db72c7f6bbd1e40073c28b18bad30bd8fa4e3aa5d1fa6fd592f5378b","manifest.webmanifest":"7de31236d723c555fceb58b5b3551e03068d1217cc07b97533dda73362fb30a4","avatar-default.png":"73f20e7fdf3ea74d65f2faeb5ce4c37cd5f437f0e806820fc1bfbd101b1e8952","wooli-logo.png":"d9496daa9d1316a5e277ec6b731a3f6abf40a102bc1450323849521936f90a95","icons/icon-192.png":"49e09637891755ca19134e527df299a32e43285fabf59ede8d14613a486f0080","icons/icon-512.png":"c6c1458e0f564405dae51d23004ea8f6d53ae8300dde5ae4074fe5297d8160df","icons/apple-touch-icon.png":"721887bc0c002f665063763ac5311915189c5aa5e3eb824d9ccd9607bac8b69a","billing/index.html":"8ded184eeec00e749ad3ac1a9bcd2b2b7d296ed1eaa76c3d69b0fafe7458d4b7","billing/style.css":"3a9a786d03747812651c66bfc3c21848ddc232ed90b2475ed52f3e1bd2495d8d","billing/embedded.css":"85f093a02a6b2fec6ff00ea9b181ea9aeae4519dfba2252c23b4eb412d50ec7c","billing/app.js":"25f0654768e9abbc9c1beb18467b09e89e434074bf571c71f29995cf857da6c1","billing/core.js":"c0e00ed1ecbda757a8b188cdb57ccdb8b8760e36b14ad8f8f1195eec61d4a353","billing/save-image.js":"69a9df5f4633f3c12bc796f2d05a5c9f6d7e0ffd4c69cd7248dd055f9844e1e7","billing/assets/wooli-logo.png":"d9496daa9d1316a5e277ec6b731a3f6abf40a102bc1450323849521936f90a95","fonts/baicha.woff2":"390d33fa42425f4e6e3686206380a1e5e3a4ecde397fb9619e2327db368eb769","fonts/banbao.ttf":"8901d08f059fd24b77553518e702977a2b34b170e38df71b2abb1ff916b4cf8b","fonts/muxie.ttf":"9224ed562cf7e48e659eec037cfc1b4f137f4ced17cd45141ed20f0e5295e2da","fonts/siyuanhei.woff2":"a3672ab59aa50b8e2ed45ec95bb8b59b4e4c503c1e1661f68eb3b098a4c44d4a","fonts/youyuan.woff2":"32abf124329380df077b8af91746df1094cece434cc38576f5ac68b0c5426073","fonts/yuanquan.woff2":"d80564fdf9639b38db09a3d4702bdc1a52f1ade27a02a5646e206aea9fd38907"},"fontBytes":30444572};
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
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers:response.headers});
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
