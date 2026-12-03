(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  let registration=null,snapshot=null,deferredInstall=null,downloading=false,updating=false,refreshRequested=false;
  const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  function note(message){$('pwa-status').textContent=message;}
  function message(worker,type,timeout=15000){
    return new Promise((resolve,reject)=>{
      if(!worker){reject(new Error('离线资源仍在准备，请稍后再试'));return;}
      const channel=new MessageChannel(),timer=setTimeout(()=>reject(new Error('准备时间较长，请保持联网后重试')),timeout);
      channel.port1.onmessage=event=>{clearTimeout(timer);channel.port1.close();resolve(event.data);};
      worker.postMessage({type},[channel.port2]);
    });
  }
  function paint(){
    const fontButton=$('pwa-fonts'),updateButton=$('pwa-update');
    if(snapshot?.ready&&!downloading){
      note(snapshot.fonts===snapshot.fontTotal?'离线资源已准备完成（含全部字体）':navigator.onLine?'基本功能已可离线使用；其他字体可另外下载':'离线中，可使用已下载的功能和字体');
      fontButton.textContent=snapshot.fonts===snapshot.fontTotal?'全部字体已可离线使用':'下载全部字体供离线使用（约 '+Math.ceil(snapshot.fontBytes/1048576)+' MB）';
      fontButton.disabled=snapshot.fonts===snapshot.fontTotal||!navigator.onLine;
    }else fontButton.disabled=true;
    updateButton.disabled=!registration||updating||!navigator.onLine;
    updateButton.textContent=registration?.waiting?'更新到新版本':'检查版本更新';
    document.querySelectorAll('[data-pwa-install]').forEach(button=>{button.textContent=standalone()?'已从桌面打开':'添加到桌面';});
    if($('pwa-banner'))$('pwa-banner').hidden=standalone();
  }
  async function refreshStatus(){
    if(!registration?.active)return;
    try{const state=await message(registration.active,'WOOLI_CACHE_STATUS');if(state.ok){snapshot=state;paint();}}catch(error){note(error.message);}
  }
  function showGuide(){
    let dialog=$('pwa-guide');
    if(!dialog){
      dialog=document.createElement('dialog');dialog.id='pwa-guide';dialog.className='pwa-guide';
      dialog.innerHTML='<h2>添加 WOOLI 到桌面</h2><p><strong>iPhone / iPad</strong><br>用 Safari 打开本页，点分享按钮，选择“添加到主屏幕”。若显示“作为网页 App 打开”，请开启。</p><p><strong>安卓</strong><br>用 Chrome 或系统浏览器打开，菜单中选择“安装应用”或“添加到主屏幕”。</p><p>首次请等“基本功能已可离线使用”后再断网。需要全部字体时，再点“下载全部字体”。</p><p class="pwa-local-note">每个人的数据保存在自己的设备上，换手机前请先备份。</p><div class="pwa-guide-actions"><button type="button" id="pwa-copy-link" class="btn-secondary">复制网页链接</button><button type="button" id="pwa-guide-close" class="btn-primary">知道了</button></div><input aria-label="网页链接" id="pwa-link" readonly hidden>';
      document.body.appendChild(dialog);
      $('pwa-guide-close').onclick=()=>dialog.close();
      $('pwa-copy-link').onclick=async()=>{
        const url=new URL('.',document.baseURI).href;
        try{await navigator.clipboard.writeText(url);$('pwa-copy-link').textContent='链接已复制';}
        catch{const input=$('pwa-link');input.value=url;input.hidden=false;input.focus();input.select();}
      };
    }
    dialog.showModal();
  }
  document.querySelectorAll('[data-pwa-install]').forEach(button=>button.onclick=async()=>{
    if(deferredInstall){const prompt=deferredInstall;deferredInstall=null;await prompt.prompt();await prompt.userChoice;paint();}
    else showGuide();
  });
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();deferredInstall=event;paint();});
  window.addEventListener('appinstalled',()=>{deferredInstall=null;paint();});
  $('pwa-fonts').onclick=async()=>{
    if(!registration?.active||downloading)return;
    downloading=true;$('pwa-fonts').disabled=true;note('正在下载字体，请保持页面打开…');
    let downloadError=false;
    try{const result=await message(registration.active,'WOOLI_DOWNLOAD_FONTS',600000);if(!result.ok)throw Error(result.error);snapshot=result;}
    catch(error){downloadError=true;}
    finally{downloading=false;await refreshStatus();if(downloadError)note('字体未全部下载，已下载部分会保留。联网后可继续。');window.dispatchEvent(new Event('wooli:fonts-ready'));}
  };
  $('pwa-update').onclick=async()=>{
    if(!registration)return;
    if(registration.waiting){
      const pending=[];
      window.dispatchEvent(new CustomEvent('wooli:before-update',{detail:{waitUntil:promise=>pending.push(Promise.resolve(promise))}}));
      try{await Promise.all(pending);}catch{note('数据尚未保存，请稍后再更新');return;}
      refreshRequested=true;registration.waiting.postMessage({type:'WOOLI_ACTIVATE_UPDATE'});return;
    }
    updating=true;paint();note('正在检查新版本…');
    try{await registration.update();if(!registration.installing&&!registration.waiting){await refreshStatus();note('当前已是可用的最新版本');}}
    catch{note('暂时无法检查更新，已下载的离线版仍可使用');}
    finally{updating=false;paint();}
  };
  function watch(worker){
    if(!worker)return;
    worker.addEventListener('statechange',()=>{
      if(worker.state==='installed'){
        if(navigator.serviceWorker.controller){note('新版本已准备好，可点“更新到新版本”');paint();}
        else navigator.serviceWorker.ready.then(refreshStatus);
      }
      if(worker.state==='redundant')note('离线资源未准备完成，请联网后重新打开');
    });
  }
  paint();
  if(!('serviceWorker' in navigator)||!window.isSecureContext){
    note('当前环境无法启用离线。请用 Safari 或 Chrome 打开 HTTPS 网页');return;
  }
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(refreshRequested)location.reload();else refreshStatus();});
  navigator.serviceWorker.addEventListener('message',event=>{
    const data=event.data;
    if(data?.type!=='WOOLI_OFFLINE_PROGRESS')return;
    if(data.phase==='core'&&!snapshot?.ready)note('正在准备离线资源 '+data.done+'/'+data.total+'，首次请保持联网');
    if(data.phase==='fonts'&&downloading)note('正在下载离线字体 '+data.done+'/'+data.total+'，请保持页面打开');
  });
  window.addEventListener('online',()=>{refreshStatus();registration?.update().catch(()=>{});});
  window.addEventListener('offline',()=>{if(snapshot?.ready)paint();else note('离线资源尚未准备完成，请恢复联网后重试');});
  window.addEventListener('wooli:view',event=>{if(event.detail==='page-me')refreshStatus();});
  navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(async reg=>{
    registration=reg;watch(reg.installing);reg.addEventListener('updatefound',()=>watch(reg.installing));
    if(reg.active)await refreshStatus();else note('首次正在准备离线资源，请保持联网…');
    paint();reg.update().catch(()=>{});
    navigator.serviceWorker.ready.then(refreshStatus);
  }).catch(()=>note('离线准备失败，请保持联网后刷新；也可换 Safari 或 Chrome 再试'));
})();
