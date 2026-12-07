/* ============================================================
   收纳师助手 - 主应用逻辑
   全部数据 localStorage 存储，无后端依赖
   ============================================================ */
(function () {
  'use strict';

  // ─── 工具 ───
  const $ = (s, p = document) => p.querySelector(s);
  const $$ = (s, p = document) => [...p.querySelectorAll(s)];
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // 手绘风格占位图标
  const HAND_ICONS = {
    ruler: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M14 54H50C53 54 55 52 54 49L22 11C20 9 17 9 16 11L10 49C9 52 11 54 14 54Z" fill="#E6D8C8" stroke="#7B3F23" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M17 46H25" stroke="#7B3F23" stroke-width="2.5" stroke-linecap="round"/><path d="M16 38H23" stroke="#7B3F23" stroke-width="2.5" stroke-linecap="round"/><path d="M15 30H22" stroke="#7B3F23" stroke-width="2.5" stroke-linecap="round"/><path d="M18 22H24" stroke="#7B3F23" stroke-width="2.5" stroke-linecap="round"/></svg>`,
    folder: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M10 50H54C57 50 58 48 58 45V23C58 20 56 18 53 18H35C32 18 31 14 28 14H14C11 14 10 16 10 19V45C10 48 11 50 14 50Z" fill="#E6D8C8" stroke="#7B3F23" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 24H52" stroke="#7B3F23" stroke-width="2.5" stroke-linecap="round"/><path d="M16 34H40" stroke="#7B3F23" stroke-width="2.5" stroke-linecap="round"/><path d="M16 42H36" stroke="#7B3F23" stroke-width="2.5" stroke-linecap="round"/></svg>`,
    camera: `<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect x="8" y="20" width="48" height="34" rx="8" fill="#E6D8C8" stroke="#7B3F23" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="32" cy="37" r="12" fill="#FAF7F2" stroke="#7B3F23" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="32" cy="37" r="6" fill="#E6D8C8" stroke="#7B3F23" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><rect x="38" y="10" width="10" height="8" rx="3" fill="#E6D8C8" stroke="#7B3F23" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="50" cy="27" r="2" fill="#7B3F23"/></svg>`
  };
  // ─── 存储层：IndexedDB（大配额、异步可靠；替代 localStorage 避免图片超限丢失）───
  const DB_NAME = 'ns_app_db', DB_STORE = 'ns_store', DB_VER = 1;
  let _idb = null;
  function idbOpen() {
    if (_idb) return Promise.resolve(_idb);
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
      };
      req.onsuccess = () => { _idb = req.result; resolve(_idb); };
      req.onerror = () => reject(req.error);
    });
  }
  async function idbGet(key) {
    try {
      const db = await idbOpen();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, 'readonly');
        const r = tx.objectStore(DB_STORE).get(key);
        r.onsuccess = () => resolve(r.result ?? null);
        r.onerror = () => reject(r.error);
      });
    } catch (e) { console.warn('idbGet fail', key, e); return null; }
  }
  async function idbSet(key, val) {
    try {
      const db = await idbOpen();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).put(val, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return true;
    } catch (e) { console.warn('idbSet fail', key, e); return false; }
  }
  // 旧 localStorage 一次性迁移
  let _migrated = false;
  async function migrateFromLS() {
    if (_migrated) return;
    _migrated = true;
    const keys = { ns_projects: 'projects', ns_clients: 'clients', ns_events: 'events', ns_settings: 'settings' };
    try {
      const flag = await idbGet('__migrated__');
      if (flag) return;
      for (const [lk, ik] of Object.entries(keys)) {
        const raw = localStorage.getItem(lk);
        if (raw) { try { await idbSet(ik, JSON.parse(raw)); } catch (e) {} }
      }
      await idbSet('__migrated__', true);
      // 迁移成功后清理旧 localStorage，避免混淆
      keys && Object.keys(keys).forEach(k => { try { localStorage.removeItem(k); } catch (e) {} });
    } catch (e) {}
  }
  // 操作结果通过界面状态体现，不显示浮动提醒。
  function toast() {}
  function fmtDate(d) { return new Date(d).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' }); }

  // 语音服务由浏览器提供；不支持或拒绝时提供系统键盘听写入口。
  const _voiceSessions = {};
  function showKeyboardVoice(opts,info){
    Object.values(_voiceSessions).forEach(session=>session.abort());
    const initial=opts.el?.value||'';
    modal('键盘语音输入', '<p style="font-size:14px;color:var(--text-2)">'+esc(info?.message||'使用手机键盘听写')+'。</p><p style="font-size:14px">点击下方输入框，再点手机键盘上的麦克风说话；也可以直接输入或粘贴。</p><textarea id="voice-fallback-text" rows="4" style="width:100%;font-size:16px" placeholder="'+esc(opts.placeholder||'在这里输入或使用键盘听写')+'">'+esc(initial)+'</textarea><p style="font-size:13px;color:var(--text-2)">应用内浏览器可能不提供网页识别服务。可尝试把网址复制到 Safari 打开，再允许语音识别。键盘没有麦克风时，请检查手机的听写设置。</p>', '<button class="btn-secondary" id="voice-fallback-cancel">取消</button><button class="btn-primary" id="voice-fallback-ok">使用这段文字</button>');
    $('#voice-fallback-cancel').onclick=closeModal;
    $('#voice-fallback-ok').onclick=()=>{
      const text=$('#voice-fallback-text').value;
      if(!text.trim()){toast('请先输入或听写内容');return;}
      opts.el.value=text;opts.el.dispatchEvent(new Event('input',{bubbles:true}));
      closeModal();opts.onFinal?.(text);
    };
    $('#voice-fallback-text').focus();
  }
  function voiceFillInto(opts) {
    const previous=_voiceSessions[opts.key];
    if(previous?.active){previous.stop();return;}
    Object.values(_voiceSessions).forEach(session=>session.abort());
    const idle=opts.statusIdle||'点击语音输入';
    const buttonIdle=opts.btn?.textContent||'🎙';
    let base=opts.el.value||'';const finals=new Set();
    const session=window.WooliSpeech.create({
      Recognition:window.SpeechRecognition||window.webkitSpeechRecognition,
      continuous:!!opts.continuous,
      onState(state,info){
        const busy=state==='starting'||state==='listening';
        if(opts.btn){opts.btn.textContent=busy?(opts.btn.classList.contains('voice-btn')?'■':'■ 停止'):buttonIdle;opts.btn.classList.toggle('recording',busy);opts.btn.setAttribute('aria-pressed',String(busy));}
        if(opts.status)opts.status.textContent=state==='starting'?'正在启动语音…':state==='listening'?'正在聆听…请说话':state==='error'?info.message+'，可使用键盘听写':idle;
      },
      onResult(event){
        let interim='';
        for(let i=0;i<event.results.length;i++){
          const result=event.results[i],text=result[0].transcript;
          if(!result.isFinal){interim+=text;continue;}
          if(finals.has(i))continue;finals.add(i);
          const value=opts.transform?opts.transform(text):text;
          const sep=opts.sep??'';
          base=opts.append?base+(base&&sep&&!base.endsWith(sep)?sep:'')+value:value;
          opts.onFinal?.(value);
        }
        opts.el.value=base+interim;opts.el.dispatchEvent(new Event('input',{bubbles:true}));
        if(opts.status)opts.status.textContent=interim?'识别中：'+interim:'已识别，正在结束…';
      },
      onError(info){
        if(info.fallback)showKeyboardVoice(opts,info);else toast(info.message);
      }
    });
    _voiceSessions[opts.key]=session;session.start();
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)Object.values(_voiceSessions).forEach(session=>session.abort());});

  // ─── 长按手势 ───
  function addLongPress(el, onLongPress) {
    let timer = null, startX = 0, startY = 0, moved = false;
    const start = (x, y) => { startX = x; startY = y; moved = false; timer = setTimeout(() => { if (!moved) { onLongPress(); } }, 500); };
    const move = (x, y) => { if (Math.abs(x - startX) > 10 || Math.abs(y - startY) > 10) { moved = true; clearTimeout(timer); } };
    const end = () => { clearTimeout(timer); };
    el.addEventListener('touchstart', e => { const t = e.touches[0]; start(t.clientX, t.clientY); }, { passive: true });
    el.addEventListener('touchmove', e => { const t = e.touches[0]; move(t.clientX, t.clientY); }, { passive: true });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    // 鼠标也支持（桌面测试用）
    el.addEventListener('mousedown', e => { start(e.clientX, e.clientY); });
    el.addEventListener('mousemove', e => { move(e.clientX, e.clientY); });
    el.addEventListener('mouseup', end);
    el.addEventListener('mouseleave', end);
  }
  // 震动反馈
  function haptic() { if (navigator.vibrate) navigator.vibrate(15); }

  // ─── 数据模型 ───
  const DB = {
    projects: [],      // { id, name, createdAt, images:[{ id, dataUrl, name, dims:[], strokes:[], labels:[], shapes:[] }] }
    clients: [],      // { id, name, createdAt, reqs:'', inventory:[{name,items:[{name,qty,note}]}], files:{dims,plans,maps,images} }
    events: [],
    settings: { lineColor: '#FFFFFF', textColor: '#5A3423', lineWidth: 1.2, fontSize: 7, fontFamily: 'system', darkMode: false, arrowStyle: 'filled', handleSize: 1, labelBgColor: '#7B3F23', labelBgOpacity: 0.85, labelTextColor: '#FFFFFF', labelScale: 0.5, labelCornerRadius: 8, labelFontSize: 7, shapeColor: '#FFFFFF', shapeFillColor: '#FFFFFF', shapeFillOpacity: 0, shapeTopRadius: 0, shapeBottomRadius: 0, dimBgOpacity: 0.98, dimLineOpacity: 1, shapeWidth: 30, shapeLineStyle: 'solid', dimUnit: 'mm', dimScale: 1 },
  };
  async function loadDB() {
    await migrateFromLS();
    DB.projects = await idbGet('projects') || [];
    DB.clients = await idbGet('clients') || [];
    DB.events = await idbGet('events') || [];
    Object.assign(DB.settings, (await idbGet('settings')) || {});
    if (window.WooliTheme.migrate(DB)) await saveDB();
    // 已在上一版把标注缩到约 50% 的用户，再整体缩小 20%（lineWidth/fontSize）
    if (DB.settings._scaledTo50 && !DB.settings._scaledTo80) {
      DB.settings.lineWidth = (DB.settings.lineWidth || 1.5) * 0.8;
      DB.settings.fontSize = (DB.settings.fontSize || 9) * 0.8;
      DB.settings._scaledTo80 = true;
      await saveDB();
    }
    if (DB.settings.labelFontSize == null) {
      DB.settings.labelFontSize = DB.settings.fontSize || 7;
      await saveDB();
    }
    if (DB.settings.shapeColor == null) {
      DB.settings.shapeColor = DB.settings.lineColor || '#FFFFFF';
      DB.settings.shapeWidth = 30;
      DB.settings.shapeLineStyle = 'solid';
      await saveDB();
    }
    // 一次性修正：早期版本默认 shapeWidth=100 存进本地导致的存量过粗问题
    if (!DB.settings._migShapeWidth30) {
      DB.settings.shapeWidth = 30;
      DB.settings._migShapeWidth30 = true;
      await saveDB();
    }
    // 二次修正：把字符串/旧缓存里的 100 再清一次，并统一为数字
    if (!DB.settings._migShapeWidth30_v2) {
      const sw = +DB.settings.shapeWidth;
      DB.settings.shapeWidth = (isNaN(sw) || sw === 100) ? 30 : sw;
      DB.settings._migShapeWidth30_v2 = true;
      await saveDB();
    }
    // 三次修正：强制重置默认粗细为30%，并把项目里旧像素width转成百分比
    if (!DB.settings._migShapeWidth30_v3) {
      DB.settings.shapeWidth = 30;
      const bw = Math.max(DB.settings.lineWidth, 0.1);
      DB.projects.forEach(p => {
        (p.images || []).forEach(img => {
          (img.shapes || []).forEach(s => {
            if (typeof s.width === 'number' && s.width > 0 && s.width <= 12) {
              s.width = Math.max(0, Math.min(100, Math.round(s.width / bw * 100 / 5) * 5));
            } else if (typeof s.width !== 'number' || s.width <= 0 || s.width > 100) {
              s.width = 30;
            }
          });
        });
      });
      DB.settings._migShapeWidth30_v3 = true;
      await saveDB();
    }
  }
  async function saveDB() {
    await Promise.allSettled([
      idbSet('projects', DB.projects),
      idbSet('clients', DB.clients),
      idbSet('events', DB.events),
      idbSet('settings', DB.settings)
    ]);
  }

  // ─── 页面切换 ───
  function showPage(id) {
    $$('.page').forEach(p => p.classList.remove('active'));
    $('#' + id).classList.add('active');
    if (id !== 'page-client-detail') Object.values(_voiceSessions).forEach(session=>session.abort());
    if (id === 'page-projects') renderProjects();
    if (id === 'page-clients') renderClients();
    if (id === 'page-calendar') renderCalendar();
    if (id === 'page-me') renderMe();
    if (id === 'page-settlement') openSettlement();
    window.dispatchEvent(new CustomEvent('wooli:view',{detail:id}));
  }
  $$('.tab-btn').forEach(b => b.onclick = () => {
    $$('.tab-btn').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    showPage(b.dataset.page);
  });
  let settlementTimer,settlementReady=false,settlementSelection=null;
  const settlementSessions=new Map();
  function loadSettlement(){
    const frame=$('#settlement-frame'),status=$('#settlement-status');settlementReady=false;
    status.hidden=false;$('#settlement-message').textContent='正在加载费用结算…';clearTimeout(settlementTimer);
    frame.onerror=()=>{$('#settlement-message').textContent='结算暂未加载，请重试';};
    frame.src='billing/index.html';
    settlementTimer=setTimeout(()=>{if(!status.hidden)$('#settlement-message').textContent='结算加载较慢，请检查联网或重新加载';},12000);
  }
  $('#settlement-retry').onclick=loadSettlement;
  function sendSettlement(){
    if(!settlementReady||!settlementSelection)return;
    const client=DB.clients.find(c=>c.id===settlementSelection.clientId);
    const payload=client?{draft:client.survey?.settlementDraft||null,prefill:window.WooliSurveyCore.billingPrefill(client)}:{};
    $('#settlement-frame').contentWindow.postMessage({type:'WOOLI_OPEN_SETTLEMENT',...settlementSelection,...payload},location.origin==='null'?'*':location.origin);
  }
  function enterSettlement(clientId){
    settlementSelection={clientId:clientId||null,sessionId:uid()};settlementSessions.set(settlementSelection.sessionId,clientId||null);
    $('#settlement-projects').hidden=true;$('#settlement-bill').hidden=false;$('#settlement-back').hidden=false;
    const c=DB.clients.find(c=>c.id===clientId);$('#settlement-title').textContent=c?.name||'费用结算';$('#settlement-reimport').hidden=!c;
    if(!$('#settlement-frame').getAttribute('src'))loadSettlement();else sendSettlement();
  }
  function openSettlement(){
    $('#settlement-projects').hidden=false;$('#settlement-bill').hidden=true;$('#settlement-status').hidden=true;$('#settlement-back').hidden=true;$('#settlement-reimport').hidden=true;$('#settlement-title').textContent='费用结算';
    const list=$('#settlement-project-list');list.innerHTML=DB.clients.map(c=>'<button type="button" class="settlement-project" data-client="'+esc(c.id)+'"><strong>'+esc(c.name)+'</strong><span>'+esc(c.survey?.type||'预采项目')+(c.survey?.settlementDraft?' · 继续结算':' · 进入结算')+'</span><b aria-hidden="true">›</b></button>').join('')||'<p class="settlement-empty">建档后，对应的结算项目会显示在这里。</p>';
    $$('[data-client]',list).forEach(b=>b.onclick=()=>enterSettlement(b.dataset.client));
  }
  $('#settlement-back').onclick=openSettlement;$('#settlement-independent').onclick=()=>enterSettlement(null);
  $('#settlement-import').onclick=()=>{
    const body=DB.clients.map(c=>'<button type="button" class="list-btn" data-import-client="'+esc(c.id)+'">'+esc(c.name)+'</button>').join('')||'<p>请先建立档案。</p>';
    modal('引入档案',body,'<button class="btn-secondary" id="settlement-import-close">取消</button>');$('#settlement-import-close').onclick=closeModal;
    $$('[data-import-client]').forEach(b=>b.onclick=()=>{closeModal();enterSettlement(b.dataset.importClient);});
  };
  $('#settlement-reimport').onclick=()=>{
    const c=DB.clients.find(c=>c.id===settlementSelection?.clientId);if(!c)return;
    modal('重新引入档案','<p>将沿用当前档案的名称、类型、人数、单价、其他费用与已付款。已填实际工时和物料保留。</p>','<button class="btn-secondary" id="reimport-cancel">取消</button><button class="btn-primary" id="reimport-ok">确认引入</button>');
    $('#reimport-cancel').onclick=closeModal;$('#reimport-ok').onclick=()=>{closeModal();$('#settlement-frame').contentWindow.postMessage({type:'WOOLI_REIMPORT_SETTLEMENT',...settlementSelection,prefill:window.WooliSurveyCore.billingPrefill(c)},location.origin==='null'?'*':location.origin);};
  };
  window.addEventListener('message',event=>{
    const frame=$('#settlement-frame');if(event.source!==frame.contentWindow||event.origin!==location.origin)return;
    const data=event.data||{};
    if(data.type==='WOOLI_SETTLEMENT_READY'){settlementReady=true;clearTimeout(settlementTimer);$('#settlement-status').hidden=true;sendSettlement();}
    if(data.type==='WOOLI_SETTLEMENT_SAVED'&&settlementSessions.get(data.sessionId)===data.clientId&&data.clientId){
      const c=DB.clients.find(c=>c.id===data.clientId);if(!c||!Array.isArray(data.draft?.labor)||!Array.isArray(data.draft?.materials)||!Array.isArray(data.draft?.extras))return;
      window.WooliSurveyCore.ensure(c).settlementDraft=data.draft;saveDB();
    }
  });
  function goBack(target) { showPage(target); }

  // ─── 弹窗 ───
  function modal(title, body, footer, options={}) {
    $('#modal-input-slot').replaceChildren();$('#modal-input-slot').classList.add('hidden');
    $('#modal-close').onclick=closeModal;
    $('#modal .modal-mask').onclick=closeModal;
    $('#modal-title').textContent = title;
    $('#modal-body').innerHTML = body || '';
    $('#modal-footer').innerHTML = footer || '';
    if(options.input){
      $('#modal-input-slot').appendChild($(options.input).parentElement);$('#modal-input-slot').classList.remove('hidden');
      const details=document.createElement('details'),summary=document.createElement('summary');
      details.className='modal-style-options';summary.textContent='样式设置';details.appendChild(summary);
      while($('#modal-body').firstChild)details.appendChild($('#modal-body').firstChild);
      $('#modal-body').appendChild(details);
    }
    initRangeInputs();
    window.WooliModalViewport.open();
    $('#modal').classList.remove('hidden');
  }
  function closeModal() { window.WooliModalViewport.close(); $('#modal').classList.add('hidden'); }
  $('#modal-close').onclick = closeModal;
  $('#modal .modal-mask').onclick = closeModal;

  function picker(title, bodyHTML) {
    $('#picker-title').textContent = title;
    $('#picker-body').innerHTML = bodyHTML;
    $('#picker').classList.remove('hidden');
  }
  function closePicker() { $('#picker').classList.add('hidden'); }
  $('#picker-close').onclick = closePicker;
  $('#picker .modal-mask').onclick = closePicker;

  // ════════════════════════════════════════
  // 【1】尺寸标注·项目
  // ════════════════════════════════════════
  let projSelectMode = false;
  let projSelected = new Set();
  let projectSearchQuery = '';

  // 通用列表卡片长按拖拽排序（占位符方案：被拖元素挂 body 跟手，占位符占格、其他元素让位，松手按 DOM 顺序重排，不重建节点）
  // reorderFn(orderIds) 用于把新顺序写回数据并 saveDB；tapFn(id) 在普通点击/双击时调用
  function bindGridDrag(el, id, { reorderFn, allowDragInSelect }) {
    let longTimer = null, dragStarted = false, moved = false, startX = 0, startY = 0, placeholder = null, rafId = null, curX = 0, curY = 0, finished = false;

    const clearListeners = () => {
      document.removeEventListener('touchmove', onMove, { passive: false });
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
      if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    };
    const resetStyles = () => {
      el.classList.remove('dragging', 'pressing');
      el.style.cssText = '';
    };

    const onMove = (ev) => {
      if (!dragStarted) return;
      ev.preventDefault();
      const t = ev.touches[0];
      curX = t.clientX; curY = t.clientY;
      if (!rafId) rafId = requestAnimationFrame(() => {
        rafId = null;
        el.style.transform = `translate3d(${curX - startX}px, ${curY - startY}px, 0)`;
        const under = document.elementFromPoint(curX, curY);
        const item = under && under.closest('.pcard, .ccard');
        if (item && item !== placeholder && item !== el) {
          const r = item.getBoundingClientRect();
          const before = (curY < r.top + r.height / 2);
          if (before) { if (placeholder.nextElementSibling !== item) placeholder.parentNode.insertBefore(placeholder, item); }
          else { if (placeholder !== item.nextElementSibling) placeholder.parentNode.insertBefore(placeholder, item.nextElementSibling); }
        }
      });
    };

    const onEnd = () => {
      if (finished) return;
      finished = true;
      clearListeners();
      if (dragStarted && placeholder) {
        placeholder.parentNode.insertBefore(el, placeholder);
        placeholder.remove();
        placeholder = null;
      }
      resetStyles();
      if (dragStarted) {
        dragStarted = false;
        const grid = el.parentNode;
        const order = Array.from(grid.children).filter(c => c.dataset && c.dataset.id).map(c => c.dataset.id);
        reorderFn(order);
      }
    };

    const startDrag = (cx, cy) => {
      if (dragStarted) return;
      dragStarted = true; finished = false;
      haptic();
      const rect = el.getBoundingClientRect();
      startX = cx; startY = cy;
      placeholder = document.createElement('div');
      placeholder.className = 'list-placeholder';
      placeholder.style.width = rect.width + 'px';
      placeholder.style.height = rect.height + 'px';
      el.parentNode.insertBefore(placeholder, el);
      el.classList.add('dragging');
      el.style.width = rect.width + 'px';
      el.style.height = rect.height + 'px';
      el.style.left = rect.left + 'px';
      el.style.top = rect.top + 'px';
      el.style.transform = 'translate3d(0,0,0)';
      document.addEventListener('touchmove', onMove, { passive: false });
      document.addEventListener('touchend', onEnd);
      document.addEventListener('touchcancel', onEnd);
    };

    el.addEventListener('touchstart', (e) => {
      // 选择模式下：若未允许拖拽，则交给原 onclick 处理选择
      if (projSelectMode && !allowDragInSelect) { return; }
      if (cliSelectMode && !allowDragInSelect) { return; }
      moved = false;
      const t = e.touches[0];
      startX = t.clientX; startY = t.clientY;
      el.classList.add('pressing');
      longTimer = setTimeout(() => { longTimer = null; if (!moved) startDrag(startX, startY); }, 220);
    }, { passive: true });

    el.addEventListener('touchmove', (e) => {
      if (dragStarted) return;
      const t = e.touches[0];
      if (Math.hypot(t.clientX - startX, t.clientY - startY) > 10) {
        moved = true;
        el.classList.remove('pressing');
        if (longTimer) { clearTimeout(longTimer); longTimer = null; }
      }
    }, { passive: true });

    el.addEventListener('touchend', () => {
      el.classList.remove('pressing');
      if (longTimer) { clearTimeout(longTimer); longTimer = null; }
      // 普通点击交由 card.onclick 处理；若已进入拖拽，onEnd 会接管收尾
    });
  }

  function renderProjects() {
    const grid = $('#project-grid');
    const empty = $('#projects-empty');
    // 防御性清理：移除任何残留的拖拽孤儿卡片
    $$('.pcard.dragging, .ccard.dragging').forEach(x => x.remove());
    grid.innerHTML = '';
    if (DB.projects.length === 0) { empty.classList.remove('hidden'); }
    else { empty.classList.add('hidden'); }

    const q = projectSearchQuery.trim().toLowerCase();
    const list = q ? DB.projects.filter(p => (p.name || '').toLowerCase().includes(q)) : DB.projects;
    if (q && list.length === 0) { empty.classList.remove('hidden'); empty.querySelector('p').textContent = '未找到匹配的项目'; }
    else { empty.querySelector('p').textContent = '点击右上角 + 新建项目'; }

    document.body.classList.toggle('proj-selecting', projSelectMode);

    list.forEach(p => {
      const card = document.createElement('div');
      card.className = 'pcard';
      card.dataset.id = p.id;
      const imgs = p.images || [];
      let thumbStyle = '', thumbClass = 'empty';
      if (imgs.length > 0) {
        thumbStyle = `background-image:url('${imgs[0].dataUrl}')`;
        thumbClass = imgs.length > 1 ? 'thumb multi' : 'thumb';
      } else { thumbClass = 'thumb empty'; }
      card.innerHTML = `
        <div class="${thumbClass}" style="${thumbStyle}">${imgs.length === 0 ? HAND_ICONS.ruler : ''}</div>
        <div class="pcard-info"><div class="t">${esc(p.name)}</div><button class="rename-ic" data-act="rename-proj" title="重命名">✎</button><div class="s">${imgs.length} 张图片</div></div>
        ${projSelectMode ? `<div class="select-ring ${projSelected.has(p.id) ? 'on' : ''}">${projSelected.has(p.id) ? '✓' : ''}</div>` : ''}
      `;
      card.onclick = () => {
        if (projSelectMode) { toggleProjSelect(p.id); }
        else openProject(p.id);
      };
      card.oncontextmenu = e => { e.preventDefault(); renameProject(p); };
      $$('.rename-ic', card).forEach(b => b.onclick = e => { e.stopPropagation(); renameProject(p); });
      // 长按拖拽排序（选择模式下也可拖拽调整顺序）；普通点击仍由 card.onclick 处理
      bindGridDrag(card, p.id, {
        allowDragInSelect: true,
        reorderFn: (order) => {
          const map = new Map(DB.projects.map(x => [x.id, x]));
          const others = DB.projects.filter(x => !order.includes(x.id));
          DB.projects = order.map(id => map.get(id)).filter(Boolean).concat(others);
          saveDB(); renderProjects();
        }
      });
      grid.appendChild(card);
    });
    updateProjSelectBar();
  }

  function newProject() {
    modal('新建项目', `
      <div class="form-group"><label>项目名称</label><input id="np-name" placeholder="如：张先生家-客厅尺寸" autofocus></div>
    `, `<button class="btn-secondary" id="np-cancel">取消</button><button class="btn-primary" id="np-ok">创建</button>`);
    setTimeout(() => $('#np-name').focus(), 100);
    $('#np-cancel').onclick = closeModal;
    $('#np-ok').onclick = () => {
      const name = $('#np-name').value.trim();
      if (!name) { toast('请输入项目名称'); return; }
      DB.projects.unshift({ id: uid(), name, createdAt: new Date().toISOString(), images: [] });
      saveDB(); closeModal(); renderProjects();
    };
  }

  function renameProject(p) {
    modal('重命名项目', `<div class="form-group"><label>项目名称</label><input id="rp-name" value="${esc(p.name)}"></div>`,
      `<button class="btn-secondary" id="rp-cancel">取消</button><button class="btn-primary" id="rp-ok">保存</button>`);
    $('#rp-cancel').onclick = closeModal;
    $('#rp-ok').onclick = () => {
      const v = $('#rp-name').value.trim();
      if (v) { p.name = v; saveDB(); renderProjects(); toast('已重命名'); }
      closeModal();
    };
  }

  // 项目选择模式
  $('#proj-new').onclick = () => newProject();
  $('#proj-search').oninput = e => {
    projectSearchQuery = e.target.value;
    $('#proj-search-clear').classList.toggle('hidden', !projectSearchQuery);
    renderProjects();
  };
  $('#proj-search-clear').onclick = () => {
    projectSearchQuery = ''; $('#proj-search').value = '';
    $('#proj-search-clear').classList.add('hidden');
    renderProjects();
  };
  $('#proj-select-toggle').onclick = () => {
    projSelectMode = !projSelectMode;
    projSelected.clear();
    $('#proj-select-toggle').classList.toggle('primary-icon', projSelectMode);
    renderProjects();
  };
  function toggleProjSelect(id) {
    if (projSelected.has(id)) projSelected.delete(id); else projSelected.add(id);
    renderProjects();
  }
  function updateProjSelectBar() {
    const bar = $('#proj-select-bar');
    bar.classList.toggle('hidden', !projSelectMode);
    document.body.classList.toggle('proj-selecting', projSelectMode);
    $('#proj-select-count').textContent = `已选 ${projSelected.size} 项`;
    $('#proj-export-pdf').disabled = projSelected.size === 0;
    $('#proj-to-client').disabled = projSelected.size === 0;
    $('#proj-delete').disabled = projSelected.size === 0;
  }
  $('#proj-delete').onclick = () => {
    if (!projSelected.size) return;
    if (!confirm(`确定删除选中的 ${projSelected.size} 个项目？不可恢复`)) return;
    DB.projects = DB.projects.filter(p => !projSelected.has(p.id));
    saveDB();
    projSelectMode = false; projSelected.clear();
    $('#proj-select-toggle').classList.remove('primary-icon');
    renderProjects(); toast('已删除');
  };
  $('#proj-export-pdf').onclick = async () => {
    const sel = DB.projects.filter(p => projSelected.has(p.id));
    if (!sel.length) return;
    const images = [];
    sel.forEach(p => (p.images || []).forEach(img => images.push(img)));
    if (!images.length) { toast('所选项目中没有图片'); return; }
    const fileName = await requestPdfName(sel.map(p=>p.name).join('+'));
    if (!fileName) return;
    toast('正在生成PDF...', 3000);
    try {
      const blob = await buildPdfBlob(images, {});
      const r = await shareOrDownloadPdf(blob, fileName);
      if (r === 'cancelled') toast('已取消'); else toast('导出成功');
    } catch (e) { toast('导出失败'); console.error(e); }
  };
  $('#proj-to-client').onclick = () => {
    if (!DB.clients.length) { toast('请先创建客户档案'); return; }
    const opts = DB.clients.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    modal('归入档案', `
      <div class="form-group"><label>选择客户档案</label><select id="tc-client">${opts}</select></div>
      <div class="form-group"><label>归入分类</label><select id="tc-cat"><option value="dims">尺寸</option><option value="maps">地图</option></select></div>
    `, `<button class="btn-secondary" id="tc-cancel">取消</button><button class="btn-primary" id="tc-ok">确认</button>`);
    $('#tc-cancel').onclick = closeModal;
    $('#tc-ok').onclick = async () => {
      const cid = $('#tc-client').value;
      const cat = $('#tc-cat').value;
      const client = DB.clients.find(c => c.id === cid);
      ensureFiles(client);
      closeModal();
      toast('正在生成带标注PDF...', 3000);
      try {
        const selProjects = DB.projects.filter(p => projSelected.has(p.id));
        const images = [];
        selProjects.forEach(p => (p.images || []).forEach(img => images.push(img)));
        const pdfDataUrl = await buildPdfBlob(images, { output: 'dataurlstring' });
        client.files[cat].push({ id: uid(), dataUrl: pdfDataUrl, name: selProjects.map(p => p.name).join('+'), isPdf: true });
        saveDB();
        projSelectMode = false; projSelected.clear();
        renderProjects(); toast(`已归入 ${client.name}（${cat === 'maps' ? '地图' : '尺寸'}）`);
      } catch (e) { toast('归入失败'); console.error(e); }
    };
  };

  // ─── 项目详情 ───
  let activeProjectId = null;
  let pdSelectMode = false;
  let pdSelected = new Set();

  function openProject(id) {
    activeProjectId = id;
    const p = DB.projects.find(x => x.id === id);
    if (!p) return;
    pdSelectMode = false; pdSelected.clear();
    // 进入类 GoodNotes 笔记本视图：直接打开第一张图片
    if (p.images && p.images.length) {
      openNotebook(0);
    } else {
      // 空项目仍进入项目详情页（方便上传）
      $('#pd-title').textContent = p.name;
      $('#pd-breadcrumb').innerHTML = `<span>全部项目</span> · <b>${esc(p.name)}</b>`;
      showPage('page-project-detail');
      renderProjectPhotos();
    }
  }
  // 打开笔记本指定页
  let eNotebookIndex = 0;
  function openNotebook(idx) {
    const p = DB.projects.find(x => x.id === activeProjectId);
    if (!p || !p.images || !p.images[idx]) return;
    eNotebookIndex = idx;
    openEditor(p.images[idx].id);
  }
  $('#pd-select-toggle').onclick = () => {
    pdSelectMode = !pdSelectMode;
    pdSelected.clear();
    $('#pd-select-toggle').classList.toggle('primary-icon', pdSelectMode);
    renderProjectPhotos();
  };
  function renderProjectPhotos() {
    const p = DB.projects.find(x => x.id === activeProjectId);
    if (!p) return;
    const grid = $('#photo-grid');
    const empty = $('#pd-empty');
    grid.innerHTML = '';
    const imgs = p.images || [];
    if (imgs.length === 0) empty.classList.remove('hidden'); else empty.classList.add('hidden');

    imgs.forEach(img => {
      const card = document.createElement('div');
      card.className = 'fcard';
      const dimCnt = (img.dims || []).length + (img.shapes || []).length + (img.labels || []).length + (img.strokes || []).length;
      card.innerHTML = `
        <div class="thumb"><img src="${img.dataUrl}" alt="${esc(img.name || '')}" loading="lazy"></div>
        <div class="fcard-info"><div class="t">${esc(img.name || '图片')}</div><button class="rename-ic" data-act="rename-img" title="重命名">✎</button><div class="s">${dimCnt} 条标注</div></div>
        ${pdSelectMode ? `<div class="select-ring ${pdSelected.has(img.id) ? 'on' : ''}">${pdSelected.has(img.id) ? '✓' : ''}</div>` : ''}
      `;
      card.onclick = () => {
        if (pdSelectMode) { togglePdSelect(img.id); }
        else openEditor(img.id);
      };
      $$('.rename-ic', card).forEach(b => b.onclick = e => { e.stopPropagation(); renameImage(img); });
      grid.appendChild(card);
      // 异步替换为带标注的缩略图
      const thumbImg = $('img', card);
      renderAnnotatedThumbAsync(img, 480).then(url => { if (url && thumbImg) thumbImg.src = url; }).catch(() => {});
    });
    updatePdSelectBar();
  }
  function togglePdSelect(id) {
    if (pdSelected.has(id)) pdSelected.delete(id); else pdSelected.add(id);
    renderProjectPhotos();
  }
  function renameImage(img) {
    modal('重命名图片', `<div class="form-group"><label>图片名称</label><input id="ri-name" value="${esc(img.name || '图片')}"></div>`,
      `<button class="btn-secondary" id="ri-cancel">取消</button><button class="btn-primary" id="ri-ok">保存</button>`);
    $('#ri-cancel').onclick = closeModal;
    $('#ri-ok').onclick = () => {
      const v = $('#ri-name').value.trim();
      if (v) { img.name = v; saveDB(); renderProjectPhotos(); toast('已重命名'); }
      closeModal();
    };
  }
  function updatePdSelectBar() {
    const bar = $('#pd-select-bar');
    bar.classList.toggle('hidden', !pdSelectMode);
    $('#pd-select-count').textContent = `已选 ${pdSelected.size} 张`;
    const none = pdSelected.size === 0;
    $('#pd-copy').disabled = none;
    $('#pd-export-pdf').disabled = none;
    $('#pd-delete').disabled = none;
  }
  // 复制选中的标注图（带尺寸/标签/形状），多张合并为一张长图
  async function copySelectedAnnotatedImages() {
    const p = DB.projects.find(x => x.id === activeProjectId);
    if (!p) return;
    const sel = p.images.filter(i => pdSelected.has(i.id));
    if (!sel.length) { toast('请先选择图片'); return; }
    if (!navigator.clipboard || !navigator.clipboard.write) { toast('当前环境不支持复制图片'); return; }
    toast('正在生成标注图...', 2000);
    try {
      // 立即发起 clipboard.write（必须在用户手势同步调用），把 Blob 的生成包装成 Promise 延迟到后面解析
      const blobPromise = copyImagesBlob(sel);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobPromise })]);
      toast('已复制图片');
    } catch (e) { toast(e.message || '复制失败'); console.error(e); }
  }
  $('#pd-add-photo').onclick = () => {
    $('#input-project-photo').click();
  };
  $('#input-project-files').onchange = e => { handleProjectPhotos([...e.target.files]); e.target.value = ''; };
  async function copyImagesBlob(images) {
    await ensureFontLoaded(DB.settings.fontFamily);
    const urls=[];
    for(const image of images)urls.push(await renderAnnotatedImageAsync(image)||image.dataUrl);
    if(urls.length===1)return dataURLToBlob(urls[0]);
    const originals=await Promise.all(urls.map(url=>new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=rej;im.src=url;})));
    const layout=window.WooliExport.stitchLayout(originals);
    const canvas=document.createElement('canvas');canvas.width=layout.width;canvas.height=layout.height;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    originals.forEach((im,i)=>{const r=layout.rows[i];ctx.drawImage(im,r.x,r.y);});
    return new Promise((res,rej)=>canvas.toBlob(blob=>blob?res(blob):rej(new Error('原尺寸图片过大，请逐张复制或导出')),'image/png'));
  }

  async function makeThumbAsync(dataUrl) {
    try { return await downscaleDataUrlAsync(dataUrl, 320); } catch (e) { return dataUrl; }
  }

  function handleProjectPhotos(files) {
    const p = DB.projects.find(x => x.id === activeProjectId);
    if (!p) return;
    let done = 0;
    files.forEach(file => {
      const r = new FileReader();
      r.onload = async ev => {
        const dataUrl = ev.target.result;
        const thumbUrl = await makeThumbAsync(dataUrl);
        p.images.push({ id: uid(), dataUrl, thumbUrl, name: file.name, dims: [], strokes: [], labels: [], shapes: [] });
        done++;
        if (done === files.length) {
          saveDB();
          toast(`已添加 ${files.length} 张`);
          // 添加完成后直接进入笔记本视图（最后一张新图）
          openNotebook(p.images.length - 1);
        }
      };
      r.readAsDataURL(file);
    });
  }
  $('#input-project-photo').onchange = e => { handleProjectPhotos([...e.target.files]); e.target.value = ''; };
  $('#input-project-camera').onchange = async e => {
    if (IS_NATIVE && window.Capacitor.Plugins && window.Capacitor.Plugins.Camera) {
      try {
        const photo = await window.Capacitor.Plugins.Camera.getPhoto({ quality: 100, allowEditing: false, resultType: 'dataUrl', source: 'CAMERA', saveToGallery: true });
        if (photo && photo.dataUrl) handleProjectPhotos([dataUrlToFile(photo.dataUrl, 'camera.jpg')]);
      } catch (err) { if (!(err && (err.message || '').includes('cancelled'))) toast('拍照失败'); }
    } else {
      handleProjectPhotos([...e.target.files]);
    }
    e.target.value = '';
  };

  $('#pd-export-pdf').onclick = async () => {
    const p = DB.projects.find(x => x.id === activeProjectId);
    if (!p) return;
    const sel = p.images.filter(i => pdSelected.has(i.id));
    if (!sel.length) return;
    const fileName = await requestPdfName(p.name);
    if (!fileName) return;
    toast('正在生成PDF...', 3000);
    try {
      const blob = await buildPdfBlob(sel, {});
      const r = await shareOrDownloadPdf(blob, fileName);
      if (r === 'cancelled') toast('已取消'); else toast('导出成功');
    } catch (e) { toast('导出失败'); console.error(e); }
  };
  $('#pd-delete').onclick = () => {
    if (!confirm(`删除选中的 ${pdSelected.size} 张图片？`)) return;
    const p = DB.projects.find(x => x.id === activeProjectId);
    p.images = p.images.filter(i => !pdSelected.has(i.id));
    pdSelected.clear(); pdSelectMode = false;
    $('#pd-select-toggle').classList.remove('primary-icon');
    saveDB(); renderProjectPhotos(); toast('已删除');
  };
  $('#pd-copy').onclick = () => copySelectedAnnotatedImages();

  function addImgToPdfPage(pdf, dataUrl, title) {
    return new Promise((res, reject) => {
      const img = new Image();
      img.onload = () => {
        const pw = pdf.internal.pageSize.getWidth();
        const ph = pdf.internal.pageSize.getHeight();
        const margin = 14;
        const maxW = pw - margin * 2;
        const maxH = ph - margin * 2;
        let w = maxW, h = maxW * (img.height / img.width);
        if (h > maxH) { h = maxH; w = maxH * (img.width / img.height); }
        const x = (pw - w) / 2, y = (ph - h) / 2;
        // 识别原始格式，不重采样；PNG 使用无损压缩。
        const fmt = dataUrl.indexOf('data:image/jpeg') === 0 ? 'JPEG' : 'PNG';
        try { pdf.addImage(dataUrl, fmt, x, y, w, h, undefined, 'FAST'); res(); } catch (e) { reject(e); }
      };
      img.onerror = () => reject(new Error('图片加载失败'));
      img.src = dataUrl;
    });
  }

  // ════════════════════════════════════════
  // 标注编辑器（长按启动 · 两态区分 · 防误触）
  // ════════════════════════════════════════
  const eCanvas = $('#editor-canvas');
  const eCtx = eCanvas.getContext('2d');
  const eWrap = $('#editor-canvas-wrapper');
  let eImage = null;
  let eScale = 1, eOffset = { x: 0, y: 0 };
  let fitScale = 1;               // 适配画布的初始缩放（= 最小缩放）
  let eTool = 'dim';           // 'dim' | 'comment' | 'shape' | 'image' | 'eraser'
  let eShapeType = 'rect';     // 'rect' | 'circle' | 'line' | 'arrow'
  let eActiveImg = null;
  // 标注状态
  let eEditDim = null;         // 当前编辑的尺寸标注（显示锚点）
  let eEditDimIsNew = false;   // true = 新建未确认, false = 编辑已有
  let eDrawingNew = false;     // 正在绘制新标注（手指未松开）
  let eActiveLabel = null;
  let eActiveShape = null;
  let eActiveOverlay = null;   // 选中的插入图片
  // 拖拽
  let eDragMode = null;        // 'drawNew'|'anchor'|'body'|'pan'|'shape'|'stroke'|'label'
  let eDragData = null;
  let eDragStartPos = null;    // 记录 pointerdown 的屏幕坐标，用于区分 tap 与 drag
  let ePinching = false;           // 双指缩放中
  let eSinglePan = false;          // 单指平移中（仅 scale > fitScale）
  let panLastX = 0, panLastY = 0;  // 单指上次位置
  // 长按
  let longPressTimer = null;
  let longPressStart = null;
  // 手绘 & 形状
  let eCurrentStroke = null;
  let eCurrentShape = null;
  // 多指
  const ePointers = new Map();
  let lastPinchDist = 0;
  // 撤销/恢复历史栈
  let editorHistory = [];
  let editorHistoryIdx = -1;
  let isRestoring = false;

  function openEditor(imgId) {
    const p = DB.projects.find(x => x.id === activeProjectId);
    eActiveImg = p.images.find(i => i.id === imgId);
    if (!eActiveImg) return;
    eEditDim = null; eEditDimIsNew = false; eDrawingNew = false;
    eActiveLabel = null; eActiveShape = null; eActiveOverlay = null;
    eDragMode = null; eDragData = null;
    eCurrentStroke = null; eCurrentShape = null;
    // 重置撤销/恢复历史
    editorHistory = []; editorHistoryIdx = -1; isRestoring = false;
    // 重置工具为尺寸标注
    eTool = 'dim';
    $$('.tool-icon').forEach(x => x.classList.remove('active'));
    const dimBtn = $('.tool-icon[data-tool="dim"]');
    if (dimBtn) dimBtn.classList.add('active');
    $('#shape-subtools').classList.add('hidden');
    $('#label-subtools').classList.add('hidden');
    showPage('page-editor');
    loadImageIntoEditor(eActiveImg.dataUrl);
    updateEditorTitle();
    $('#editor-body').classList.add('horizontal-scroll');
    updateEditorButtons();
    updateHint();
    updateNavButtons();
  }
  function updateEditorTitle() {
    const p = DB.projects.find(x => x.id === activeProjectId);
    if (!p || !eActiveImg) return;
    const idx = p.images.findIndex(i => i.id === eActiveImg.id) + 1;
    $('#editor-title').textContent = `${p.name} · ${idx}/${p.images.length}`;
  }
  function updateNavButtons() {
    const p = DB.projects.find(x => x.id === activeProjectId);
    if (!p) return;
    $('#editor-prev').classList.toggle('hidden', eNotebookIndex <= 0);
    $('#editor-next').classList.toggle('hidden', eNotebookIndex >= p.images.length - 1);
  }
  function switchNotebookPage(delta) {
    const p = DB.projects.find(x => x.id === activeProjectId);
    if (!p) return;
    const newIdx = eNotebookIndex + delta;
    if (newIdx < 0 || newIdx >= p.images.length) return;
    finishCurrentDim();
    saveEditorChanges();
    openNotebook(newIdx);
  }
  $('#editor-back').onclick = () => {
    finishCurrentDim();
    saveEditorChanges();
    showPage('page-projects');
    renderProjects();
  };
  $('#editor-prev').onclick = () => switchNotebookPage(-1);
  $('#editor-next').onclick = () => switchNotebookPage(1);

  function loadImageIntoEditor(dataUrl) {
    $('#editor-empty')?.classList.add('hidden');
    if (!dataUrl) {
      $('#editor-empty').textContent = '图片数据为空，无法显示';
      $('#editor-empty').classList.remove('hidden');
      toast('图片数据为空，无法显示');
      console.warn('loadImageIntoEditor: empty dataUrl');
      return;
    }
    const img = new Image();
    img.onload = () => {
      eImage = img;
      eActiveImg.dims = eActiveImg.dims || [];
      eActiveImg.labels = eActiveImg.labels || [];
      eActiveImg.shapes = eActiveImg.shapes || [];
      eActiveImg.strokes = eActiveImg.strokes || [];
      eActiveImg.overlays = eActiveImg.overlays || [];
      fitEditorCanvas();
      // 推送初始历史状态
      pushEditorHistory();
    };
    img.onerror = () => {
      $('#editor-empty').textContent = '图片加载失败，请返回重试';
      $('#editor-empty').classList.remove('hidden');
      toast('图片加载失败');
      console.warn('loadImageIntoEditor: image load failed', dataUrl.slice(0, 80));
    };
    img.src = dataUrl;
  }
  let _fitRetryCount = 0;
  function fitEditorCanvas() {
    if(typeof window!=='undefined'&&window.WooliModalViewport?.isOpen())return;
    const w = eWrap.clientWidth, h = eWrap.clientHeight;
    if (!w || !h) {
      // 容器尚未完成布局，延迟重试（最多 60 次约 1 秒）
      if (_fitRetryCount < 60) {
        _fitRetryCount++;
        requestAnimationFrame(fitEditorCanvas);
      } else {
        console.warn('fitEditorCanvas: wrapper has no size after retries', w, h);
      }
      return;
    }
    _fitRetryCount = 0;
    eCanvas.width = Math.max(1, Math.floor(w * devicePixelRatio));
    eCanvas.height = Math.max(1, Math.floor(h * devicePixelRatio));
    eCanvas.style.width = w + 'px';
    eCanvas.style.height = h + 'px';
    if (eCtx) eCtx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    if (eImage) {
      const r = Math.min(Math.max(1,w - 24) / eImage.width, Math.max(1,h - 40) / eImage.height);
      fitScale = r;
      eScale = r;
      eOffset.x = (w - eImage.width * r) / 2;
      eOffset.y = 12 + (Math.max(1,h - 40) - eImage.height * r) / 2;
    }
    renderEditor();
  }

  // ─── 渲染 ───
  function renderEditor() {
    if (!eCtx || !eCanvas) return;
    syncShapeFillControls();
    try {
      const cw = eCanvas.width / devicePixelRatio, ch = eCanvas.height / devicePixelRatio;
      eCtx.clearRect(0, 0, cw, ch);
      if (!eImage) return;
    // 自定义字体预加载：切换字体后首次绘制先异步加载，加载完再重绘一次
    const fk = DB.settings.fontFamily;
    if (FONT_DEFS[fk] && !_fontLoaded[fk]) {
      ensureFontLoaded(fk).then(loaded => { if(loaded)try { renderEditor(); } catch (e) {} });
    }
    eCtx.save();
    eCtx.translate(eOffset.x, eOffset.y);
    eCtx.scale(eScale, eScale);
    eCtx.drawImage(eImage, 0, 0);
    // freehand strokes
    (eActiveImg.strokes || []).forEach(s => drawStroke(s));
    // overlays (插入图片)
    (eActiveImg.overlays || []).forEach(ov => drawOverlay(ov, ov === eActiveOverlay));
    // shapes
    (eActiveImg.shapes || []).forEach(sp => drawShape(sp, false, sp === eActiveShape));
    // labels (透明背景)
    (eActiveImg.labels || []).forEach(l => drawLabel(l, l === eActiveLabel));
    // completed dims
    (eActiveImg.dims || []).forEach(d => drawDim(d, d === eEditDim));
    // dim being drawn/edited (if new, not yet in array)
    if (eEditDim && eEditDimIsNew) drawDim(eEditDim, true);
    // current freehand
    if (eCurrentStroke) drawStroke(eCurrentStroke);
    // current shape being drawn
    if (eCurrentShape) drawShape(eCurrentShape, true, false);
    eCtx.restore();
    } catch (err) { console.warn('renderEditor error', err); }
  }

  function drawStroke(s, ctx = eCtx, scale = eScale) {
    if (!s.pts || !s.pts.length) return;
    ctx.save();
    ctx.strokeStyle = s.color || DB.settings.lineColor;
    ctx.lineWidth = (s.width || 3) / scale;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(s.pts[0].x, s.pts[0].y);
    for (let i = 1; i < s.pts.length; i++) ctx.lineTo(s.pts[i].x, s.pts[i].y);
    ctx.stroke();
    ctx.restore();
  }

  // 插入图片的缓存
  const overlayImgCache = new Map();
  function getOverlayImg(dataUrl) {
    if (overlayImgCache.has(dataUrl)) return overlayImgCache.get(dataUrl);
    const img = new Image();
    img.src = dataUrl;
    overlayImgCache.set(dataUrl, img);
    return img;
  }

  function drawOverlay(ov, isActive, ctx = eCtx, scale = eScale) {
    const img = getOverlayImg(ov.dataUrl);
    if (!img || !img.width) return;
    ctx.save();
    const w = ov.w || (img.width * 0.3);
    const h = ov.h || (img.height * 0.3 * (img.height / img.width));
    const cx = ov.x + w / 2, cy = ov.y + h / 2;
    if (ov.rotation) {
      ctx.translate(cx, cy);
      ctx.rotate(ov.rotation * Math.PI / 180);
      ctx.translate(-cx, -cy);
    }
    ctx.globalAlpha = ov.opacity != null ? ov.opacity : 1;
    // 裁切
    const cL = ov.cropL || 0, cR = ov.cropR || 0, cT = ov.cropT || 0, cB = ov.cropB || 0;
    if (cL || cR || cT || cB) {
      const sx = img.width * cL, sy = img.height * cT;
      const sw = img.width * (1 - cL - cR), sh = img.height * (1 - cT - cB);
      const dw = w * (1 - cL - cR), dh = h * (1 - cT - cB);
      const dx = ov.x + w * cL, dy = ov.y + h * cT;
      ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
    } else {
      ctx.drawImage(img, ov.x, ov.y, w, h);
    }
    ctx.globalAlpha = 1;
    if (isActive) {
      ctx.strokeStyle = DB.settings.lineColor;
      ctx.lineWidth = 2 / scale;
      ctx.setLineDash([5 / scale, 3 / scale]);
      ctx.strokeRect(ov.x, ov.y, w, h);
      ctx.setLineDash([]);
      // 四边裁切手柄（白色方块，套在边框上）
      const hs = 9 / scale;
      const handles = [
        [ov.x + w / 2, ov.y], [ov.x + w / 2, ov.y + h],
        [ov.x, ov.y + h / 2], [ov.x + w, ov.y + h / 2]
      ];
      handles.forEach(([hx, hy]) => {
        ctx.fillStyle = '#fff';
        ctx.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
        ctx.strokeStyle = DB.settings.lineColor; ctx.lineWidth = 1.5 / scale;
        ctx.strokeRect(hx - hs / 2, hy - hs / 2, hs, hs);
      });
      // 复制按钮（右上角）
      const br = 11 / scale;
      ctx.beginPath(); ctx.arc(ov.x + w, ov.y, br, 0, Math.PI * 2);
      ctx.fillStyle = '#fff'; ctx.fill();
      ctx.strokeStyle = DB.settings.lineColor; ctx.lineWidth = 1.5 / scale; ctx.stroke();
      ctx.fillStyle = DB.settings.lineColor;
      ctx.font = `bold ${br * 1.2}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('\u2349', ov.x + w, ov.y + br * 0.05);
    }
    ctx.restore();
  }

  function getOverlayMetrics(ov) {
    const img = getOverlayImg(ov.dataUrl);
    const w = ov.w || (img.width * 0.3);
    const h = ov.h || (img.height * 0.3 * (img.height / img.width) || w);
    return { w, h };
  }

  // 当前选中的图片正在拖拽的裁切边
  let overlayCropEdge = null;

  function hitTestOverlay(c) {
    for (let i = (eActiveImg.overlays || []).length - 1; i >= 0; i--) {
      const ov = eActiveImg.overlays[i];
      const m = getOverlayMetrics(ov);
      if (c.x >= ov.x && c.x <= ov.x + m.w && c.y >= ov.y && c.y <= ov.y + m.h) return ov;
    }
    return null;
  }

  function getOverlayControlAt(c, ov) {
    const m = getOverlayMetrics(ov);
    const br = 16 / eScale;
    // 复制按钮（右上角）
    if (Math.hypot(c.x - (ov.x + m.w), c.y - ov.y) < br) return 'duplicate';
    // 四边裁切手柄（仅当该图已选中时）
    if (ov === eActiveOverlay) {
      const hr = 14 / eScale;
      const midR = (edge) => {
        if (edge === 't') return Math.hypot(c.x - (ov.x + m.w / 2), c.y - ov.y) < hr ? 'crop-t' : null;
        if (edge === 'b') return Math.hypot(c.x - (ov.x + m.w / 2), c.y - (ov.y + m.h)) < hr ? 'crop-b' : null;
        if (edge === 'l') return Math.hypot(c.x - ov.x, c.y - (ov.y + m.h / 2)) < hr ? 'crop-l' : null;
        if (edge === 'r') return Math.hypot(c.x - (ov.x + m.w), c.y - (ov.y + m.h / 2)) < hr ? 'crop-r' : null;
        return null;
      };
      const edge = midR('t') || midR('b') || midR('l') || midR('r');
      if (edge) return edge;
    }
    // 主体
    if (c.x >= ov.x && c.x <= ov.x + m.w && c.y >= ov.y && c.y <= ov.y + m.h) return 'body';
    return null;
  }

  function fillShapePath(ctx,sp){
    // Missing values on legacy shapes mean no fill, independent of new defaults.
    const opacity=Math.max(0,Math.min(1,Number(sp.fillOpacity)||0));
    if(!opacity)return;
    ctx.save();ctx.globalAlpha*=opacity;ctx.fillStyle=sp.fillColor||'#FFFFFF';ctx.fill();ctx.restore();
  }
  function shapeTransparency(opacity){return Math.round((1-Math.max(0,Math.min(1,Number(opacity)||0)))*100);}
  function transparencyLabel(value){return value===100?'100%（无填充）':value+'%';}
  function syncShapeFillControls(){
    $('#tool-shape-style').disabled=!eActiveShape;
  }
  $('#tool-shape-style').onclick=()=>{if(eActiveShape)editShapeStyle(eActiveShape);};
  // Corner values are percentages of the largest safe radius, so export and zoom match.
  function shapeRectPath(ctx,sp){
    const x=Math.min(sp.x,sp.x+sp.w),y=Math.min(sp.y,sp.y+sp.h),w=Math.abs(sp.w),h=Math.abs(sp.h);
    const unit=Math.min(w,h)/2;
    const top=Math.max(0,Math.min(100,Number(sp.topRadius)||0))*unit/100;
    const bottom=Math.max(0,Math.min(100,Number(sp.bottomRadius)||0))*unit/100;
    ctx.beginPath();ctx.moveTo(x+top,y);
    ctx.arcTo(x+w,y,x+w,y+h,top);ctx.arcTo(x+w,y+h,x,y+h,bottom);
    ctx.arcTo(x,y+h,x,y,bottom);ctx.arcTo(x,y,x+w,y,top);ctx.closePath();
  }
  function shapeCopyPoint(sp,scale){
    if(sp.type==='rect')return {x:Math.max(sp.x,sp.x+sp.w),y:Math.min(sp.y,sp.y+sp.h)-28/scale};
    if(sp.type==='circle')return {x:sp.cx+sp.r,y:sp.cy-sp.r-28/scale};
    return {x:(sp.x1+sp.x2)/2,y:(sp.y1+sp.y2)/2-28/scale};
  }
  function drawShapeCopy(ctx,sp,scale){
    const c=shapeCopyPoint(sp,scale);ctx.save();ctx.setLineDash([]);
    ctx.fillStyle='#FFFFFF';ctx.strokeStyle='#7B3F23';ctx.lineWidth=1.5/scale;
    ctx.beginPath();ctx.arc(c.x,c.y,11/scale,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.lineWidth=1.7/scale;ctx.strokeRect(c.x-5/scale,c.y-5/scale,7/scale,8/scale);
    ctx.fillRect(c.x-1/scale,c.y-1/scale,7/scale,8/scale);ctx.strokeRect(c.x-1/scale,c.y-1/scale,7/scale,8/scale);ctx.restore();
  }
  function drawShape(sp, isTemp, isActive = false, ctx = eCtx, scale = eScale) {
    ctx.save();
    ctx.strokeStyle = sp.color || DB.settings.lineColor;
    ctx.fillStyle = sp.color || DB.settings.lineColor;
    let w = (typeof sp.width === 'number' && !isNaN(sp.width)) ? sp.width : 30;
    w = Math.max(0, Math.min(100, w));
    ctx.lineWidth = (w / 100) * DB.settings.lineWidth * 5 / scale;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (isTemp) ctx.setLineDash([6 / scale, 4 / scale]);
    else if (sp.lineStyle === 'dashed') ctx.setLineDash([12 / scale, 6 / scale]);
    else if (sp.lineStyle === 'dotted') ctx.setLineDash([2 / scale, 5 / scale]);
    if (sp.type === 'rect') {
      shapeRectPath(ctx,sp);
      fillShapePath(ctx,sp);
      ctx.stroke();
    } else if (sp.type === 'circle') {
      ctx.beginPath();
      ctx.arc(sp.cx, sp.cy, Math.max(1, sp.r), 0, Math.PI * 2);
      fillShapePath(ctx,sp);
      ctx.stroke();
    } else if (sp.type === 'line' || sp.type === 'arrow') {
      ctx.beginPath();
      ctx.moveTo(sp.x1, sp.y1);
      ctx.lineTo(sp.x2, sp.y2);
      ctx.stroke();
      // 箭头头部
      if (sp.type === 'arrow') {
        const dx = sp.x2 - sp.x1, dy = sp.y2 - sp.y1;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len, uy = dy / len;
        const px = -uy, py = ux;
        const al = 12 / scale * (DB.settings.handleSize || 1);
        ctx.beginPath();
        ctx.moveTo(sp.x2, sp.y2);
        ctx.lineTo(sp.x2 - ux * al + px * al * 0.4, sp.y2 - uy * al + py * al * 0.4);
        ctx.lineTo(sp.x2 - ux * al - px * al * 0.4, sp.y2 - uy * al - py * al * 0.4);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.setLineDash([]);
    // 选中态手柄
    if (isActive) {
      const hr = 7 / scale;
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.strokeStyle = sp.color || DB.settings.lineColor;
      ctx.lineWidth = 1.5 / scale;
      if (sp.type === 'rect') {
        [[sp.x, sp.y], [sp.x + sp.w, sp.y], [sp.x, sp.y + sp.h], [sp.x + sp.w, sp.y + sp.h]].forEach(([hx, hy]) => {
          ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        });
      } else if (sp.type === 'circle') {
        ctx.beginPath(); ctx.arc(sp.cx, sp.cy, hr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(sp.cx + sp.r, sp.cy, hr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else if (sp.type === 'line' || sp.type === 'arrow') {
        // 两端点手柄
        [[sp.x1, sp.y1], [sp.x2, sp.y2]].forEach(([hx, hy]) => {
          ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        });
      }
      drawShapeCopy(ctx,sp,scale);
    }
    ctx.restore();
  }

  function getBoxLabelMetrics(l,ctx){
    const size=l.scale||1,w=l.boxWidth*size,h=l.boxHeight*size;
    const padX=Math.min(w*.12,h*.12),padY=h*.12;
    let fs=h*(l.boxFontRatio||.45)*(l.fontSize/(l.boxBaseFontSize||l.fontSize)||1),lines=[];
    ctx.save();
    for(let attempt=0;attempt<30;attempt++){
      ctx.font=`bold ${fs}px ${editorFontStack()}`;lines=[];
      for(const paragraph of String(l.text||'标签').split('\n')){
        let row='';for(const char of paragraph){if(row&&ctx.measureText(row+char).width>w-padX*2){lines.push(row);row=char;}else row+=char;}lines.push(row);
      }
      if(lines.length*fs*1.35<=h-padY*2&&lines.every(t=>ctx.measureText(t).width<=w-padX*2))break;
      fs*=.85;
    }
    ctx.restore();return {fs,lines,lineHeight:fs*1.35,w,h,padX,padY};
  }
  function getLabelMetrics(l, ctx, scale) {
    const st = DB.settings;
    if(l.boxWidth>0&&l.boxHeight>0)return getBoxLabelMetrics(l,ctx);
    const fs = ((l.fontSize || st.fontSize) / scale) * (l.scale || 1);
    ctx.save();
    ctx.font = `bold ${fs}px ${editorFontStack()}`;
    const lines = (l.text || '').split('\n').filter((ln, i, arr) => ln.length || arr.length === 1);
    if (!lines.length) lines.push('');
    let maxW = 0;
    lines.forEach(ln => { maxW = Math.max(maxW, ctx.measureText(ln).width); });
    ctx.restore();
    const padX = 10 / scale * (l.scale || 1);
    const padY = 6 / scale * (l.scale || 1);
    const lineHeight = fs * 1.35;
    const h = lines.length * lineHeight + padY * 2;
    const w = maxW + padX * 2;
    return { fs, lines, lineHeight, w, h, padX, padY };
  }

  function drawLabel(l, isActive, ctx = eCtx, scale = eScale) {
    const st = DB.settings;
    const m = getLabelMetrics(l, ctx, scale);
    ctx.save();
    const cx = l.x + m.w / 2, cy = l.y + m.h / 2;
    if (l.rotation) {
      ctx.translate(cx, cy);
      ctx.rotate(l.rotation * Math.PI / 180);
      ctx.translate(-cx, -cy);
    }
    const r = window.WooliTheme.labelRadius(l, st, scale);
    const bgColor = l.bgColor || st.labelBgColor || '#7B3F23';
    const bgOpacity = l.bgOpacity != null ? l.bgOpacity : (st.labelBgOpacity != null ? st.labelBgOpacity : 0.85);
    const textColor = l.color || st.labelTextColor || '#FFFFFF';
    // 背景
    ctx.fillStyle = hexToRgba(bgColor, bgOpacity);
    roundRect(ctx, l.x, l.y, m.w, m.h, r);
    ctx.fill();
    // 文字：水平垂直居中（按行块中心计算，避免不同字体 metrics 偏移）
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${m.fs}px ${editorFontStack()}`;
    const blockH = m.lines.length * m.lineHeight;
    const startY = l.y + m.h / 2 - (blockH - m.lineHeight) / 2;
    m.lines.forEach((ln, i) => {
      ctx.fillText(ln, l.x + m.w / 2, startY + i * m.lineHeight);
    });
    // 选中态控制
    if (isActive) drawLabelControls(l, ctx, scale, m);
    ctx.restore();
  }

  function drawLabelControls(l, ctx, scale, m) {
    const st = DB.settings;
    const color = st.lineColor;
    // 虚线外框
    ctx.strokeStyle = color;
    ctx.lineWidth = 2 / scale;
    ctx.setLineDash([4 / scale, 3 / scale]);
    roundRect(ctx, l.x - 4 / scale, l.y - 4 / scale, m.w + 8 / scale, m.h + 8 / scale, 10 / scale);
    ctx.stroke();
    ctx.setLineDash([]);
    // 右下角拖拽手柄；右上角保留复制。
    const sizeHandle=7/scale;
    ctx.beginPath();ctx.arc(l.x+m.w,l.y+m.h,sizeHandle,0,Math.PI*2);
    ctx.fillStyle='#fff';ctx.fill();ctx.stroke();
    // 复制按钮（右上角）
    const br = 11 / scale;
    const px = l.x + m.w, py = l.y;
    ctx.beginPath();
    ctx.arc(px, py, br, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.strokeStyle = '#7B3F23';
    ctx.lineWidth = 1.4 / scale;ctx.stroke();
    // 两张叠放纸张：使用绘制线条，避免白色主题或缺字字体把符号隐藏。
    ctx.strokeRect(px-5/scale,py-5/scale,7/scale,9/scale);
    ctx.fillStyle='#FFFFFF';ctx.fillRect(px-1/scale,py-2/scale,7/scale,9/scale);
    ctx.strokeRect(px-1/scale,py-2/scale,7/scale,9/scale);
  }

  function hexToRgba(hex, alpha) {
    const m = hex.replace('#', '').match(/^(..)(..)(..)$/);
    if (!m) return `rgba(0,0,0,${alpha})`;
    return `rgba(${parseInt(m[1],16)},${parseInt(m[2],16)},${parseInt(m[3],16)},${alpha})`;
  }

  // ─── 自定义字体（FontFace 加载，供 canvas 使用）───
  const FONT_DEFS = {
    banbao: { family: 'NS_Banbao', url: 'fonts/banbao.ttf', stack: '"NS_Banbao", "PingFang SC", sans-serif' },
    muxie: { family: 'NS_Muxie', url: 'fonts/muxie.ttf', stack: '"NS_Muxie", "PingFang SC", sans-serif' },
    baicha: { family: 'NS_Baicha', url: 'fonts/baicha.woff2', stack: '"NS_Baicha"' },
    youyuan: { family: 'NS_Youyuan', url: 'fonts/youyuan.woff2', stack: '"NS_Youyuan", "Microsoft YaHei", sans-serif' },
    yuanquan: { family: 'NS_Yuanquan', url: 'fonts/yuanquan.woff2', stack: '"NS_Yuanquan", "Microsoft YaHei", sans-serif' },
    siyuanhei: { family: 'NS_Siyuanhei', url: 'fonts/siyuanhei.woff2', stack: '"NS_Siyuanhei", "Microsoft YaHei", sans-serif' }
  };
  const _fontLoaded = {}, _fontLoading = {}, _fontFailed = {};
  async function ensureFontLoaded(key) {
    const def = FONT_DEFS[key];
    if(!def || !document.fonts)return true;
    if(_fontLoaded[key])return true;
    if(_fontLoading[key])return _fontLoading[key];
    if(_fontFailed[key] && Date.now()-_fontFailed[key]<30000)return false;
    _fontLoading[key]=(async()=>{
      try{const font=new FontFace(def.family,`url(${def.url})`);await font.load();document.fonts.add(font);_fontLoaded[key]=true;delete _fontFailed[key];return true;}
      catch(error){_fontFailed[key]=Date.now();console.warn('font load fail',key,error);return false;}
      finally{delete _fontLoading[key];}
    })();
    return _fontLoading[key];
  }
  window.addEventListener('online',()=>{for(const key of Object.keys(_fontFailed))delete _fontFailed[key];});
  window.addEventListener('wooli:fonts-ready',()=>{for(const key of Object.keys(_fontFailed))delete _fontFailed[key];if($('#page-editor').classList.contains('active'))renderEditor();});
  window.addEventListener('wooli:before-update',event=>{if(eActiveImg){finishCurrentDim();saveEditorChanges();}event.detail.waitUntil(saveDB());});

  // 标注与标签使用的字体栈（由「我的」页字体设置控制）
  function editorFontStack() {
    const map = {
      system: '-apple-system, "PingFang SC", "Helvetica Neue", sans-serif',
      hei: '"Heiti SC", "Microsoft YaHei", sans-serif',
      yahei: '"Microsoft YaHei", "PingFang SC", sans-serif',
      kai: '"Kaiti SC", STKaiti, KaiTi, serif',
      song: '"Songti SC", SimSun, serif',
      deng: '"DengXian", "Microsoft YaHei", sans-serif',
      baicha: FONT_DEFS.baicha.stack,
      youyuan: FONT_DEFS.youyuan.stack,
      yuanquan: FONT_DEFS.yuanquan.stack,
      banbao: FONT_DEFS.banbao.stack,
      muxie: FONT_DEFS.muxie.stack,
      siyuanhei: FONT_DEFS.siyuanhei.stack
    };
    return map[DB.settings.fontFamily] || map.system;
  }

  // ── 尺寸文字自动计算（根据单位与比例）──
  function formatDimText(d) {
    const unit = DB.settings.dimUnit || 'mm';
    const scale = DB.settings.dimScale || 1;
    const pixelLen = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
    if (unit === 'none') return Math.round(pixelLen) + '';
    const mmLen = pixelLen / scale;
    if (unit === 'mm') return Math.round(mmLen) + 'mm';
    if (unit === 'cm') return (mmLen / 10).toFixed(1) + 'cm';
    if (unit === 'm') return (mmLen / 1000).toFixed(2) + 'm';
    return Math.round(mmLen) + 'mm';
  }

  // 端点样式绘制：x,y 端点坐标；ux,uy 朝外方向；px,py 垂直方向；L 长度基准
  function drawEndpoint(ctx, x, y, ux, uy, px, py, L, style) {
    if (style === 'dot') {
      // 实心圆点端点
      ctx.beginPath();
      ctx.arc(x, y, Math.max(2, L * 0.4), 0, Math.PI * 2);
      ctx.fill();
    } else if (style === 'open') {
      // 斜线/V形箭头（空心）
      const bx = x - ux * L, by = y - uy * L;
      const lx = bx + px * L * 0.55, ly = by + py * L * 0.55;
      const rx = bx - px * L * 0.55, ry = by - py * L * 0.55;
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(lx, ly);
      ctx.moveTo(x, y); ctx.lineTo(rx, ry);
      ctx.stroke();
    } else if (style === 'tick') {
      // 刻度线（垂直短横线，中心落在端点）
      const tx1 = x + px * L * 0.55, ty1 = y + py * L * 0.55;
      const tx2 = x - px * L * 0.55, ty2 = y - py * L * 0.55;
      ctx.beginPath();
      ctx.moveTo(tx1, ty1); ctx.lineTo(tx2, ty2);
      ctx.stroke();
    } else {
      // 实心三角箭头（默认）
      const bx = x - ux * L, by = y - uy * L;
      const lx = bx + px * L * 0.42, ly = by + py * L * 0.42;
      const rx = bx - px * L * 0.42, ry = by - py * L * 0.42;
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(lx, ly); ctx.lineTo(rx, ry); ctx.closePath();
      ctx.fill();
    }
  }

  function dimBackgroundOpacity(d){return d.bgOpacity ?? DB.settings.dimBgOpacity ?? 0.98;}
  function drawDim(d, isEdit, ctx = eCtx, scale = eScale) {
    const st = DB.settings;
    ctx.save();
    const lw = (d.lineWidth || st.lineWidth) / scale;
    const fs = st.fontSize / scale;
    const color = d.color || st.lineColor;
    const endStyle = d.endpointStyle || st.arrowStyle || 'filled';
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.font = `bold ${fs}px ${editorFontStack()}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const mx = (d.x1 + d.x2) / 2, my = (d.y1 + d.y2) / 2;
    const dx = d.x2 - d.x1, dy = d.y2 - d.y1;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const px = -uy, py = ux;
    const handleSize = st.handleSize || 1;
    const arrowLen = 10 / scale * handleSize;

    ctx.save();ctx.globalAlpha*=Math.max(0,Math.min(1,d.lineOpacity??st.dimLineOpacity??1));
    // 主线段（略缩进，让端点装饰落在端点；圆点样式主线穿过圆心不缩进）
    const inset = endStyle === 'dot' ? 0 : arrowLen * 0.95;
    const sx1 = d.x1 + ux * inset, sy1 = d.y1 + uy * inset;
    const sx2 = d.x2 - ux * inset, sy2 = d.y2 - uy * inset;
    ctx.beginPath(); ctx.moveTo(sx1, sy1); ctx.lineTo(sx2, sy2); ctx.stroke();

    // 两端端点样式
    drawEndpoint(ctx, d.x1, d.y1, -ux, -uy, px, py, arrowLen, endStyle);
    drawEndpoint(ctx, d.x2, d.y2, ux, uy, px, py, arrowLen, endStyle);

    ctx.restore();
    // 文字位置：中点上方（或按 leaderSide）
    const labelOffset = (fs * 0.55 + 10 / scale);
    const sign = d.leaderSide === 'bottom' ? 1 : -1;
    const tx = mx + sign * px * labelOffset;
    const ty = my + sign * py * labelOffset;

    // 文字（白色圆角胶囊背景，无描边）— 空文字时显示占位符
    const text = d.text || '···';
    const tw = ctx.measureText(text).width + 18 / scale;
    const th = fs + 10 / scale;
    const corner = th / 2;
    ctx.fillStyle = `rgba(255,255,255,${Math.max(0,Math.min(1,dimBackgroundOpacity(d)))})`;
    roundRect(ctx, tx - tw / 2, ty - th / 2, tw, th, corner);
    ctx.fill();
    ctx.fillStyle = st.textColor || '#5A3423';
    ctx.fillText(text, tx, ty);

    // 编辑态：两端虚线圆环锚点
    if (isEdit) {
      const anchorR = 9 / scale;
      const drawAnchor = (ax, ay) => {
        ctx.beginPath();
        ctx.arc(ax, ay, anchorR, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2 / scale;
        ctx.setLineDash([3 / scale, 2 / scale]);
        ctx.stroke();
        ctx.setLineDash([]);
      };
      drawAnchor(d.x1, d.y1);
      drawAnchor(d.x2, d.y2);
    }
    ctx.restore();
  }

  // 圆角矩形辅助函数（防御负宽高/NaN，避免 arcTo 抛 IndexSizeError）
  function roundRect(ctx, x, y, w, h, r) {
    const absW = Math.abs(w || 0);
    const absH = Math.abs(h || 0);
    const rx = w < 0 ? x - absW : x;
    const ry = h < 0 ? y - absH : y;
    const rr = Math.max(0, Math.min(r, absW / 2, absH / 2));
    ctx.beginPath();
    ctx.moveTo(rx + rr, ry);
    ctx.arcTo(rx + absW, ry, rx + absW, ry + absH, rr);
    ctx.arcTo(rx + absW, ry + absH, rx, ry + absH, rr);
    ctx.arcTo(rx, ry + absH, rx, ry, rr);
    ctx.arcTo(rx, ry, rx + absW, ry, rr);
    ctx.closePath();
  }

  function editorCoord(clientX, clientY) {
    const rect = eCanvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - eOffset.x) / eScale,
      y: (clientY - rect.top - eOffset.y) / eScale
    };
  }

  // ── 边界钳制（硬钳制，松手回弹用）──
  function clampOffset() {
    if (!eImage) return;
    const cw = eCanvas.width / devicePixelRatio, ch = eCanvas.height / devicePixelRatio;
    const iw = eImage.width * eScale, ih = eImage.height * eScale;
    if (iw <= cw) eOffset.x = (cw - iw) / 2;
    else eOffset.x = Math.min(0, Math.max(cw - iw, eOffset.x));
    if (ih <= ch) eOffset.y = (ch - ih) / 2;
    else eOffset.y = Math.min(0, Math.max(ch - ih, eOffset.y));
  }

  // ── 橡皮筋钳制（拖动中，超出边界施加阻尼）──
  function clampOffsetRubber() {
    if (!eImage) return;
    const cw = eCanvas.width / devicePixelRatio, ch = eCanvas.height / devicePixelRatio;
    const iw = eImage.width * eScale, ih = eImage.height * eScale;
    if (iw <= cw) {
      eOffset.x = (cw - iw) / 2;
    } else {
      const minX = cw - iw, maxX = 0;
      if (eOffset.x < minX) eOffset.x = minX + (eOffset.x - minX) * 0.3;
      if (eOffset.x > maxX) eOffset.x = maxX + (eOffset.x - maxX) * 0.3;
    }
    if (ih <= ch) {
      eOffset.y = (ch - ih) / 2;
    } else {
      const minY = ch - ih, maxY = 0;
      if (eOffset.y < minY) eOffset.y = minY + (eOffset.y - minY) * 0.3;
      if (eOffset.y > maxY) eOffset.y = maxY + (eOffset.y - maxY) * 0.3;
    }
  }

  // ─── 工具切换 ───
  $$('.tool-icon').forEach(b => b.onclick = () => {
    if (b.id === 'editor-delete-page') return; // 删除当前页按钮单独处理
    $$('.tool-icon').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    eTool = b.dataset.tool;
    // 完成当前编辑态
    finishCurrentDim();
    eActiveLabel = null;
    eActiveShape = null;
    eActiveOverlay = null;
    eDragMode = null; eDragData = null;
    // 形状子工具栏
    const shapeToolbar=$('#shape-subtools'),labelToolbar=$('#label-subtools');
    const oldShapeHidden=shapeToolbar.classList.contains('hidden'),oldLabelHidden=labelToolbar.classList.contains('hidden');
    shapeToolbar.classList.toggle('hidden',eTool!=='shape');labelToolbar.classList.toggle('hidden',eTool!=='comment');
    if(oldShapeHidden!==shapeToolbar.classList.contains('hidden')||oldLabelHidden!==labelToolbar.classList.contains('hidden'))requestAnimationFrame(fitEditorCanvas);
    syncShapeFillControls();
    // 形状工具：仅选中工具，图形需在画布上按住拖拽手绘（不自动生成默认图形）
    // 插入图片工具：点击时打开文件选择
    if (eTool === 'image') {
      $('#input-overlay-image').click();
    }
    updateEditorButtons();
    updateHint();
    renderEditor();
  });

  function createNewShapeAtCenter() {
    if (!eImage || !eActiveImg) return;
    const cw = eCanvas.width / devicePixelRatio, ch = eCanvas.height / devicePixelRatio;
    const c = editorCoord(cw / 2, ch / 2);
    const sw = +(DB.settings.shapeWidth != null ? DB.settings.shapeWidth : 30);
    const sp = {
      id: uid(), type: eShapeType,
      color: DB.settings.shapeColor || DB.settings.lineColor || '#FFFFFF',
      width: isNaN(sw) || sw <= 0 ? 30 : sw,
      fillColor: DB.settings.shapeFillColor || '#FFFFFF',
      fillOpacity: DB.settings.shapeFillOpacity ?? 0,
      topRadius: DB.settings.shapeTopRadius ?? 0, bottomRadius: DB.settings.shapeBottomRadius ?? 0,
      lineStyle: DB.settings.shapeLineStyle || 'solid'
    };
    if (eShapeType === 'rect') { sp.x = c.x - 60; sp.y = c.y - 40; sp.w = 120; sp.h = 80; }
    else if (eShapeType === 'circle') { sp.cx = c.x; sp.cy = c.y; sp.r = 50; }
    else if (eShapeType === 'line' || eShapeType === 'arrow') { sp.x1 = c.x - 60; sp.y1 = c.y; sp.x2 = c.x + 60; sp.y2 = c.y; }
    eActiveImg.shapes = eActiveImg.shapes || [];
    eActiveImg.shapes.push(sp);
    eActiveShape = sp;
    saveEditorChanges();
    updateEditorButtons(); renderEditor();
  }

  // 形状子工具：仅选中图形类型，需在画布上按住拖拽手绘（可无限添加）
  $$('.shape-sub-btn').forEach(b => b.onclick = () => {
    $$('.shape-sub-btn').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    eShapeType = b.dataset.shape;
    eActiveShape=null;syncShapeFillControls();renderEditor();
    if (!eImage || !eActiveImg) { toast('请先打开一张标注图'); updateHint(); return; }
    updateHint();
    toast('在图上按住并拖拽，即可画出' + ({ rect: '矩形', circle: '圆形', line: '直线', arrow: '箭头' }[eShapeType] || '形状') + ' · 可无限添加');
  });

  function updateHint() {
    // 底部提示已取消
  }
  function updateEditorButtons() {
    const editing = !!eEditDim || !!eActiveLabel || !!eActiveShape || !!eActiveOverlay;
    // 右上角按钮：编辑态显示"完成标注"，非编辑态显示"保存"
    const saveBtn = $('#editor-save');
    if (editing) {
      saveBtn.textContent = '完成标注';
      saveBtn.classList.add('editing');
    } else {
      saveBtn.textContent = '保存';
      saveBtn.classList.remove('editing');
    }
    // 底部删除按钮
    $('#editor-delete').classList.toggle('hidden', !editing);
    $('#label-clear').disabled=!(eActiveImg?.labels||[]).length;
  }

  function hitTestShape(c) {
    for (let i = (eActiveImg.shapes || []).length - 1; i >= 0; i--) {
      const sp = eActiveImg.shapes[i];
      const tol = 14 / eScale;
      if (sp.type === 'rect') {
        if (c.x >= sp.x - tol && c.x <= sp.x + sp.w + tol && c.y >= sp.y - tol && c.y <= sp.y + sp.h + tol) return sp;
      } else if (sp.type === 'circle') {
        if (Math.hypot(c.x - sp.cx, c.y - sp.cy) <= sp.r + tol) return sp;
      } else if (sp.type === 'line' || sp.type === 'arrow') {
        // 点到线段距离
        const dx = sp.x2 - sp.x1, dy = sp.y2 - sp.y1;
        const len2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((c.x - sp.x1) * dx + (c.y - sp.y1) * dy) / len2));
        const px = sp.x1 + t * dx, py = sp.y1 + t * dy;
        if (Math.hypot(c.x - px, c.y - py) < tol) return sp;
      }
    }
    return null;
  }
  function hitTestShapeHandle(c, sp) {
    const hr = 14 / eScale;
    const copy=shapeCopyPoint(sp,eScale);
    if(Math.hypot(c.x-copy.x,c.y-copy.y)<13/eScale)return 'duplicate';
    if (sp.type === 'rect') {
      const handles = [
        { name: 'nw', x: sp.x, y: sp.y },
        { name: 'ne', x: sp.x + sp.w, y: sp.y },
        { name: 'sw', x: sp.x, y: sp.y + sp.h },
        { name: 'se', x: sp.x + sp.w, y: sp.y + sp.h }
      ];
      for (const h of handles) if (Math.hypot(c.x - h.x, c.y - h.y) < hr) return h.name;
    } else if (sp.type === 'circle') {
      if (Math.hypot(c.x - sp.cx, c.y - sp.cy) < hr) return 'center';
      if (Math.hypot(c.x - (sp.cx + sp.r), c.y - sp.cy) < hr) return 'radius';
    } else if (sp.type === 'line' || sp.type === 'arrow') {
      if (Math.hypot(c.x - sp.x1, c.y - sp.y1) < hr) return 'p1';
      if (Math.hypot(c.x - sp.x2, c.y - sp.y2) < hr) return 'p2';
    }
    return null;
  }

  // ─── 命中检测 ───
  function hitTestDimEnd(c, d) {
    const r = 18 / eScale;
    if (Math.hypot(c.x - d.x1, c.y - d.y1) < r) return 0;
    if (Math.hypot(c.x - d.x2, c.y - d.y2) < r) return 1;
    return -1;
  }
  function hitTestDimBody(c) {
    const r = 14 / eScale;
    for (let i = (eActiveImg.dims || []).length - 1; i >= 0; i--) {
      const d = eActiveImg.dims[i];
      // 线段上最近点
      const dx = d.x2 - d.x1, dy = d.y2 - d.y1;
      const len2 = dx * dx + dy * dy;
      if (len2 > 0) {
        const t = Math.max(0, Math.min(1, ((c.x - d.x1) * dx + (c.y - d.y1) * dy) / len2));
        const px = d.x1 + t * dx, py = d.y1 + t * dy;
        if (Math.hypot(c.x - px, c.y - py) < r) return d;
      }
      // 文字区域
      const mx = (d.x1 + d.x2) / 2, my = (d.y1 + d.y2) / 2;
      if (Math.hypot(c.x - mx, c.y - my) < 28 / eScale) return d;
    }
    return null;
  }
  function labelLocalPoint(c, l, m) {
    // 将画布坐标 c 转换到标签未旋转的局部坐标
    if (!l.rotation) return { x: c.x, y: c.y };
    const cx = l.x + m.w / 2, cy = l.y + m.h / 2;
    const rad = -l.rotation * Math.PI / 180;
    const dx = c.x - cx, dy = c.y - cy;
    return {
      x: cx + dx * Math.cos(rad) - dy * Math.sin(rad),
      y: cy + dx * Math.sin(rad) + dy * Math.cos(rad)
    };
  }

  function getLabelControlAt(c, l) {
    const m = getLabelMetrics(l, eCtx, eScale);
    const lc = labelLocalPoint(c, l, m);
    const br = 16 / eScale;
    if(l===eActiveLabel&&Math.hypot(lc.x-(l.x+m.w),lc.y-(l.y+m.h))<br)return 'resize';
    // 复制按钮（右上角）
    const dupX = l.x + m.w, dupY = l.y;
    if (l===eActiveLabel&&Math.hypot(lc.x - dupX, lc.y - dupY) < br) return 'duplicate';
    // 标签体
    if (lc.x >= l.x && lc.x <= l.x + m.w && lc.y >= l.y && lc.y <= l.y + m.h) return 'body';
    return null;
  }

  function hitTestLabel(c) {
    for (let i = (eActiveImg.labels || []).length - 1; i >= 0; i--) {
      const l = eActiveImg.labels[i];
      if (getLabelControlAt(c, l)) return l;
    }
    return null;
  }

  // ─── 画布交互 ───
  let lastTapTime = 0, lastTapPos = { x: 0, y: 0 };

  // 阻止 iOS 长按菜单
  eCanvas.addEventListener('contextmenu', e => e.preventDefault());

  eCanvas.addEventListener('pointerdown', e => {
    if (!eImage) return;
    e.preventDefault();
    ePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // 双指 → 缩放模式（以双指中点为原点）
    if (ePointers.size >= 2) {
      cancelLongPress();
      // 清理进行中的手绘/形状（避免状态残留）
      eCurrentStroke = null;
      eCurrentShape = null;
      eDragMode = null; eDrawingNew = false; eSinglePan = false;
      const pts = [...ePointers.values()];
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      ePinching = true;
      return;
    }

    const c = editorCoord(e.clientX, e.clientY);
    eDragStartPos = { x: e.clientX, y: e.clientY };

    // 双击检测（橡皮擦模式下跳过）
    const now = Date.now();
    const dtap = now - lastTapTime;
    const dpos = Math.hypot(e.clientX - lastTapPos.x, e.clientY - lastTapPos.y);
    lastTapTime = now; lastTapPos = { x: e.clientX, y: e.clientY };
    if (eTool !== 'eraser' && dtap < 350 && dpos < 30) {
      if(handleDoubleTap(c))return;
    }

    // 按工具分发
    if (eTool === 'dim') handleDimDown(c, e);
    else if (eTool === 'comment') handleCommentDown(c, e);
    else if (eTool === 'shape') handleShapeDown(c, e);
    else if (eTool === 'image') handleImageDown(c, e);
    else if (eTool === 'eraser') handleEraserDown(c, e);
  });

  // ── 橡皮擦工具 ──
  function handleEraserDown(c, e) {
    // 从上层往下检测，删除点中的第一个要素
    // 1. 尺寸标注
    for (let i = (eActiveImg.dims || []).length - 1; i >= 0; i--) {
      const d = eActiveImg.dims[i];
      if (hitTestDimEnd(c, d) >= 0 || hitTestDimBodyForDim(c, d)) {
        eActiveImg.dims.splice(i, 1);
        if (eEditDim === d) { eEditDim = null; eEditDimIsNew = false; }
        saveEditorChanges(); updateEditorButtons(); renderEditor();
        toast('已删除标注');
        return;
      }
    }
    // 2. 标签
    const lHit = hitTestLabel(c);
    if (lHit) {
      const idx = eActiveImg.labels.indexOf(lHit);
      if (idx >= 0) eActiveImg.labels.splice(idx, 1);
      if (eActiveLabel === lHit) eActiveLabel = null;
      saveEditorChanges(); updateEditorButtons(); renderEditor();
      toast('已删除标签');
      return;
    }
    // 3. 形状
    const sHit = hitTestShape(c);
    if (sHit) {
      const idx = eActiveImg.shapes.indexOf(sHit);
      if (idx >= 0) eActiveImg.shapes.splice(idx, 1);
      if (eActiveShape === sHit) eActiveShape = null;
      saveEditorChanges(); updateEditorButtons(); renderEditor();
      toast('已删除形状');
      return;
    }
    // 3.5 插入图片
    const ovHit = hitTestOverlay(c);
    if (ovHit) {
      const idx = eActiveImg.overlays.indexOf(ovHit);
      if (idx >= 0) eActiveImg.overlays.splice(idx, 1);
      if (eActiveOverlay === ovHit) eActiveOverlay = null;
      saveEditorChanges(); updateEditorButtons(); renderEditor();
      toast('已删除图片');
      return;
    }
    // 4. 手绘
    for (let i = (eActiveImg.strokes || []).length - 1; i >= 0; i--) {
      const s = eActiveImg.strokes[i];
      if (hitTestStroke(c, s)) {
        eActiveImg.strokes.splice(i, 1);
        saveEditorChanges(); renderEditor();
        toast('已删除笔迹');
        return;
      }
    }
    // 未点中任何要素 → 放大状态平移
    if (eScale > fitScale * 1.01) {
      eSinglePan = true;
      panLastX = e.clientX; panLastY = e.clientY;
    }
  }

  // 单条尺寸标注的命中检测
  function hitTestDimBodyForDim(c, d) {
    const dx = d.x2 - d.x1, dy = d.y2 - d.y1;
    const len2 = dx * dx + dy * dy;
    if (len2 > 0) {
      const t = Math.max(0, Math.min(1, ((c.x - d.x1) * dx + (c.y - d.y1) * dy) / len2));
      const px = d.x1 + t * dx, py = d.y1 + t * dy;
      if (Math.hypot(c.x - px, c.y - py) < 14 / eScale) return true;
    }
    const mx = (d.x1 + d.x2) / 2, my = (d.y1 + d.y2) / 2;
    return Math.hypot(c.x - mx, c.y - my) < 28 / eScale;
  }

  // 手绘笔迹命中检测
  function hitTestStroke(c, s) {
    if (!s.pts || !s.pts.length) return false;
    const tol = 12 / eScale;
    for (let i = 0; i < s.pts.length - 1; i++) {
      const p1 = s.pts[i], p2 = s.pts[i + 1];
      const dx = p2.x - p1.x, dy = p2.y - p1.y;
      const len2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((c.x - p1.x) * dx + (c.y - p1.y) * dy) / len2));
      const px = p1.x + t * dx, py = p1.y + t * dy;
      if (Math.hypot(c.x - px, c.y - py) < tol) return true;
    }
    return false;
  }

  // ── 完成当前编辑态的尺寸（保存到数组，退出编辑）──
  function finishCurrentDim() {
    if (eEditDim) {
      eActiveImg.dims = eActiveImg.dims || [];
      if (eEditDimIsNew) {
        // 过滤掉太短的
        if (Math.hypot(eEditDim.x2 - eEditDim.x1, eEditDim.y2 - eEditDim.y1) > 3 / eScale) {
          eActiveImg.dims.push(eEditDim);
          saveEditorChanges();
        }
        eEditDimIsNew = false;
      } else {
        saveEditorChanges();
      }
      eEditDim = null;
      updateEditorButtons(); updateHint();
    }
  }

  // ── 尺寸工具 ──
  function handleDimDown(c, e) {
    // 1. 检查是否点中当前编辑标注的锚点
    if (eEditDim) {
      const endIdx = hitTestDimEnd(c, eEditDim);
      if (endIdx >= 0) {
        eDragMode = 'anchor';
        eDragData = { endIdx };
        eCanvas.setPointerCapture(e.pointerId);
        return;
      }
      // 2. 检查是否点中当前编辑标注的线体
      const dx = eEditDim.x2 - eEditDim.x1, dy = eEditDim.y2 - eEditDim.y1;
      const len2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((c.x - eEditDim.x1) * dx + (c.y - eEditDim.y1) * dy) / len2));
      const px = eEditDim.x1 + t * dx, py = eEditDim.y1 + t * dy;
      if (Math.hypot(c.x - px, c.y - py) < 14 / eScale ||
          Math.hypot(c.x - (eEditDim.x1 + eEditDim.x2) / 2, c.y - (eEditDim.y1 + eEditDim.y2) / 2) < 28 / eScale) {
        eDragMode = 'body';
        eDragData = { ox: c.x - eEditDim.x1, oy: c.y - eEditDim.y1, dx, dy };
        eCanvas.setPointerCapture(e.pointerId);
        return;
      }
    }

    // 3. 检查是否点中其他已有标注 → 先完成当前编辑，再选中它
    const hitDim = hitTestDimBody(c);
    if (hitDim && hitDim !== eEditDim) {
      finishCurrentDim();
      eEditDim = hitDim; eEditDimIsNew = false;
      eDragMode = 'body';
      const dx = hitDim.x2 - hitDim.x1, dy = hitDim.y2 - hitDim.y1;
      eDragData = { ox: c.x - hitDim.x1, oy: c.y - hitDim.y1, dx, dy };
      eCanvas.setPointerCapture(e.pointerId);
      updateEditorButtons(); updateHint(); renderEditor();
      return;
    }

    // 4. 若已有选中标注 → 在空白处拖拽可整体移动该标注
    if (eEditDim) {
      eDragMode = 'body';
      const dx = eEditDim.x2 - eEditDim.x1, dy = eEditDim.y2 - eEditDim.y1;
      eDragData = { ox: c.x - eEditDim.x1, oy: c.y - eEditDim.y1, dx, dy, fromOutside: true };
      eCanvas.setPointerCapture(e.pointerId);
      return;
    }

    // 5. 空白处 → 准备长按创建新标注
    finishCurrentDim();
    renderEditor();

    // 长按创建标注（所有缩放级别都支持）
    longPressStart = { x: e.clientX, y: e.clientY, cx: c.x, cy: c.y };
    longPressTimer = setTimeout(() => {
      if (longPressStart) {
        // 长按触发 → 创建新标注，进入绘制模式
        eSinglePan = false; // 取消平移
        eEditDim = {
          id: uid(), x1: longPressStart.cx, y1: longPressStart.cy,
          x2: longPressStart.cx, y2: longPressStart.cy,
          text: '', leaderSide: 'top', note: ''
        };
        eEditDimIsNew = true;
        eDrawingNew = true;
        eDragMode = 'drawNew';
        longPressStart = null;
        updateEditorButtons(); updateHint(); renderEditor();
      }
    }, 450);

    // 放大状态同时启用单指平移（移动时取消长按，改为平移）
    if (eScale > fitScale * 1.01) {
      eSinglePan = true;
      panLastX = e.clientX; panLastY = e.clientY;
    }
  }

  // ── 注释工具 ──
  function beginLabelResize(label,e){
    const m=getLabelMetrics(label,eCtx,eScale),size=label.scale||1;
    if(!label.boxWidth){label.boxWidth=m.w/size;label.boxHeight=m.h/size;label.boxBaseFontSize=label.fontSize||DB.settings.labelFontSize||7;label.fontSize=label.boxBaseFontSize;label.boxFontRatio=m.fs/m.h;}
    eDragMode='labelResize';eDragData={label,metrics:m};eCanvas.setPointerCapture(e.pointerId);
  }
  function handleCommentDown(c,e){
    if(eActiveLabel&&getLabelControlAt(c,eActiveLabel)==='resize'){beginLabelResize(eActiveLabel,e);return;}
    const hit=hitTestLabel(c);
    if(hit){
      const ctrl=getLabelControlAt(c,hit);eActiveLabel=hit;
      if(ctrl==='duplicate'){
        const dup=JSON.parse(JSON.stringify(hit));dup.id=uid();dup.x+=20/eScale;dup.y+=20/eScale;
        eActiveImg.labels.push(dup);eActiveLabel=dup;saveEditorChanges();updateEditorButtons();renderEditor();toast('已复制标签');return;
      }
      eDragMode='label';eDragData={ox:c.x-hit.x,oy:c.y-hit.y};
      eCanvas.setPointerCapture(e.pointerId);renderEditor();return;
    }
    // 已选标签允许从旁侧空白处拖动，与尺寸线、形状的移动方式一致。
    if(eActiveLabel){
      eDragMode='label';eDragData={ox:c.x-eActiveLabel.x,oy:c.y-eActiveLabel.y,fromOutside:true};
      eCanvas.setPointerCapture(e.pointerId);return;
    }
    // 未选中时空白处不创建标签；只有上方按钮可以新建。
    eDragMode=null;eDragData=null;updateEditorButtons();renderEditor();
    if(eScale>fitScale*1.01){eSinglePan=true;panLastX=e.clientX;panLastY=e.clientY;}
  }
  function createLabelFromButton(){
    if(!eImage||!eActiveImg)return;
    finishCurrentDim();saveEditorChanges();
    const cw=eCanvas.width/devicePixelRatio,ch=eCanvas.height/devicePixelRatio;
    const rect=eCanvas.getBoundingClientRect();
    const c=editorCoord(rect.left+cw/2,rect.top+ch/2),w=Math.min(80/eScale,eImage.width*.8),h=Math.min(32/eScale,eImage.height*.5);
    const fs=DB.settings.labelFontSize||DB.settings.fontSize||7;
    const label={id:uid(),x:Math.max(0,Math.min(eImage.width-w,c.x-w/2)),y:Math.max(0,Math.min(eImage.height-h,c.y-h/2)),
      boxWidth:w,boxHeight:h,text:'标签',scale:1,rotation:0,fontSize:fs,boxBaseFontSize:fs,
      bgColor:DB.settings.labelBgColor,bgOpacity:DB.settings.labelBgOpacity,color:DB.settings.labelTextColor};
    eActiveImg.labels=eActiveImg.labels||[];eActiveImg.labels.push(label);eActiveLabel=label;
    eDragMode=null;eDragData=null;lastTapTime=0;updateEditorButtons();renderEditor();editLabelText(label,true);
  }
  $('#label-new').onclick=createLabelFromButton;
  function clearCurrentPageLabels(){
    if(!eActiveImg||(eActiveImg.labels||[]).length===0)return;
    const page=eActiveImg;
    modal('清空本页标签', '<p>确定清空当前页的所有标签？标注线、形状和图片会保留。</p>', '<button class="btn-secondary" id="labels-clear-cancel">取消</button><button class="btn-primary" id="labels-clear-confirm">清空标签</button>');
    $('#labels-clear-cancel').onclick=closeModal;
    $('#labels-clear-confirm').onclick=()=>{
      if(eActiveImg!==page){closeModal();return;}
      page.labels=[];eActiveLabel=null;eDragMode=null;eDragData=null;
      closeModal();saveEditorChanges();updateEditorButtons();renderEditor();
    };
  }
  $('#label-clear').onclick=clearCurrentPageLabels;
  // ── 形状工具 ──
  function handleShapeDown(c, e) {
    // 1. 先检查选中形状的手柄
    if (eActiveShape) {
      const handle = hitTestShapeHandle(c, eActiveShape);
      if (handle) {
        if (handle === 'duplicate') {
          // 复制形状
          const dup = JSON.parse(JSON.stringify(eActiveShape));
          dup.id = uid();
          const off = 20 / eScale;
          if (dup.type === 'rect') { dup.x += off; dup.y += off; }
          else if (dup.type === 'circle') { dup.cx += off; dup.cy += off; }
          else if (dup.type === 'line' || dup.type === 'arrow') { dup.x1 += off; dup.y1 += off; dup.x2 += off; dup.y2 += off; }
          eActiveImg.shapes.push(dup);
          eActiveShape = dup;
          saveEditorChanges(); updateEditorButtons(); renderEditor();
          toast('已复制');
          return;
        }
        eDragMode = 'shapeHandle';
        const data = { shape: eActiveShape, handle };
        if (eActiveShape.type === 'rect') {
          data.startX = eActiveShape.x; data.startY = eActiveShape.y;
          data.startW = eActiveShape.w; data.startH = eActiveShape.h;
        } else if (eActiveShape.type === 'circle' && handle === 'center') {
          data.ox = c.x - eActiveShape.cx; data.oy = c.y - eActiveShape.cy;
        }
        eDragData = data;
        eCanvas.setPointerCapture(e.pointerId);
        return;
      }
    }
    // 2. 检查是否点中已有形状 → 选中并移动
    const hit = hitTestShape(c);
    if (hit) {
      eActiveShape = hit;
      eDragMode = 'shapeMove';
      const data = { shape: hit };
      if (hit.type === 'rect') { data.ox = c.x - hit.x; data.oy = c.y - hit.y; }
      else if (hit.type === 'circle') { data.ox = c.x - hit.cx; data.oy = c.y - hit.cy; }
      else if (hit.type === 'line' || hit.type === 'arrow') {
        data.ox1 = c.x - hit.x1; data.oy1 = c.y - hit.y1;
        data.ox2 = c.x - hit.x2; data.oy2 = c.y - hit.y2;
      }
      eDragData = data;
      eCanvas.setPointerCapture(e.pointerId);
      updateEditorButtons(); updateHint(); renderEditor();
      return;
    }
    // 3. 若已有选中形状 → 空白处拖拽可整体移动
    if (eActiveShape) {
      eDragMode = 'shapeMove';
      const data = { shape: eActiveShape, fromOutside: true };
      if (eActiveShape.type === 'rect') { data.ox = c.x - eActiveShape.x; data.oy = c.y - eActiveShape.y; }
      else if (eActiveShape.type === 'circle') { data.ox = c.x - eActiveShape.cx; data.oy = c.y - eActiveShape.cy; }
      else if (eActiveShape.type === 'line' || eActiveShape.type === 'arrow') {
        data.ox1 = c.x - eActiveShape.x1; data.oy1 = c.y - eActiveShape.y1;
        data.ox2 = c.x - eActiveShape.x2; data.oy2 = c.y - eActiveShape.y2;
      }
      eDragData = data;
      eCanvas.setPointerCapture(e.pointerId);
      return;
    }

    // 4. 空白处 → 形状工具优先创建新形状；其他工具在放大状态进入单手平移
    if (eTool !== 'shape' && eScale > fitScale * 1.01) {
      eSinglePan = true;
      panLastX = e.clientX; panLastY = e.clientY;
      return;
    }
    const sw2 = +(DB.settings.shapeWidth != null ? DB.settings.shapeWidth : 30);
    eCurrentShape = {
      id: uid(), type: eShapeType,
      color: DB.settings.shapeColor || DB.settings.lineColor || '#FFFFFF',
      width: isNaN(sw2) || sw2 <= 0 ? 30 : sw2,
      fillColor: DB.settings.shapeFillColor || '#FFFFFF',
      fillOpacity: DB.settings.shapeFillOpacity ?? 0,
      topRadius: DB.settings.shapeTopRadius ?? 0, bottomRadius: DB.settings.shapeBottomRadius ?? 0,
      lineStyle: DB.settings.shapeLineStyle || 'solid',
      startX: c.x, startY: c.y
    };
    if (eShapeType === 'rect') { eCurrentShape.x = c.x; eCurrentShape.y = c.y; eCurrentShape.w = 0; eCurrentShape.h = 0; }
    else if (eShapeType === 'circle') { eCurrentShape.cx = c.x; eCurrentShape.cy = c.y; eCurrentShape.r = 0; }
    else if (eShapeType === 'line' || eShapeType === 'arrow') { eCurrentShape.x1 = c.x; eCurrentShape.y1 = c.y; eCurrentShape.x2 = c.x; eCurrentShape.y2 = c.y; }
    eDragMode = 'shape';
    eCanvas.setPointerCapture(e.pointerId);
  }

  // ── 手绘工具 ──
  function handleFreehandDown(c, e) {
    eCurrentStroke = { id: uid(), pts: [{ x: c.x, y: c.y }], color: DB.settings.lineColor, width: DB.settings.lineWidth };
    eDragMode = 'stroke';
    eCanvas.setPointerCapture(e.pointerId);
  }

  // ── 插入图片工具 ──
  function handleImageDown(c, e) {
    const ovHit = hitTestOverlay(c);
    if (ovHit) {
      eActiveOverlay = ovHit;
      const ctrl = getOverlayControlAt(c, ovHit);
      if (ctrl === 'duplicate') {
        const dup = JSON.parse(JSON.stringify(ovHit));
        dup.id = uid(); dup.x += 20 / eScale; dup.y += 20 / eScale;
        eActiveImg.overlays.push(dup);
        eActiveOverlay = dup;
        saveEditorChanges(); updateEditorButtons(); renderEditor();
        toast('已复制图片');
        return;
      }
      // 四边裁切手柄：进入裁切拖拽
      if (ctrl === 'crop-t' || ctrl === 'crop-b' || ctrl === 'crop-l' || ctrl === 'crop-r') {
        eDragMode = 'overlayCrop';
        eDragData = { edge: ctrl.replace('crop-', ''), ov: ovHit };
        eCanvas.setPointerCapture(e.pointerId);
        renderEditor();
        return;
      }
      // body：拖拽移动
      eDragMode = 'overlay';
      eDragData = { ox: c.x - ovHit.x, oy: c.y - ovHit.y };
      eCanvas.setPointerCapture(e.pointerId);
      renderEditor();
      return;
    }
    // 空白处：取消选中
    eActiveOverlay = null;
    updateEditorButtons();
    renderEditor();
    // 放大状态 → 单指平移
    if (eScale > fitScale * 1.01) {
      eSinglePan = true;
      panLastX = e.clientX; panLastY = e.clientY;
    }
  }

  // ── pointermove ──
  eCanvas.addEventListener('pointermove', e => {
    if(!ePointers.has(e.pointerId))return;
    ePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // ── 双指缩放（缩放原点 = 双指中点）──
    if (ePinching && ePointers.size >= 2) {
      const pts = [...ePointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist > 0) {
        const ds = dist / lastPinchDist;
        // 选中标签时捏合 → 改变标签大小（不缩放画布）
        if (eActiveLabel && eTool === 'comment') {
          eActiveLabel.scale = Math.max(0.3, Math.min(5, (eActiveLabel.scale || 1) * ds));
          lastPinchDist = dist;
          renderEditor();
          return;
        }
        // 选中插入图片时捏合 → 改变图片大小（不缩放画布）
        if (eActiveOverlay && eTool === 'image') {
          const img = getOverlayImg(eActiveOverlay.dataUrl);
          const baseW = img.width * 0.3, baseH = img.height * 0.3;
          const curW = eActiveOverlay.w || baseW;
          const newW = Math.max(20, Math.min(2000, curW * ds));
          const ratio = newW / curW;
          eActiveOverlay.w = newW;
          eActiveOverlay.h = (eActiveOverlay.h || baseH) * ratio;
          lastPinchDist = dist;
          renderEditor();
          return;
        }
        let ns = eScale * ds;
        // 最小缩放 = fitScale（橡皮筋阻尼）
        if (ns < fitScale) {
          ns = fitScale + (ns - fitScale) * 0.35;
          if (ns < fitScale * 0.85) ns = fitScale * 0.85;
        }
        ns = Math.min(ns, fitScale * 8); // 最大 8 倍
        // 双指中点（屏幕坐标 → 画布内坐标）
        const rect = eCanvas.getBoundingClientRect();
        const mx = (pts[0].x + pts[1].x) / 2 - rect.left;
        const my = (pts[0].y + pts[1].y) / 2 - rect.top;
        // 核心：保持中点下方的图像点不动
        const ratio = ns / eScale;
        eOffset.x = mx - (mx - eOffset.x) * ratio;
        eOffset.y = my - (my - eOffset.y) * ratio;
        eScale = ns;
      }
      lastPinchDist = dist;
      renderEditor();
      return;
    }

    // ── 单指平移（仅放大状态）──
    if (eSinglePan && ePointers.size < 2) {
      // 移动时取消长按（改为平移）
      if (longPressTimer) cancelLongPress();
      eOffset.x += e.clientX - panLastX;
      eOffset.y += e.clientY - panLastY;
      clampOffsetRubber();
      panLastX = e.clientX; panLastY = e.clientY;
      renderEditor();
      return;
    }

    // 长按未触发时移动 > 10px → 取消长按
    if (longPressTimer && longPressStart) {
      const mv = Math.hypot(e.clientX - longPressStart.x, e.clientY - longPressStart.y);
      if (mv > 10) {
        cancelLongPress();
      }
      return;
    }

    if (!eDragMode) return;
    const c = editorCoord(e.clientX, e.clientY);

    if(eDragMode==='labelResize'&&eDragData){
      const label=eDragData.label,p=labelLocalPoint(c,label,eDragData.metrics),size=label.scale||1;
      label.boxWidth=Math.max(12/eScale,p.x-label.x)/size;label.boxHeight=Math.max(8/eScale,p.y-label.y)/size;
      renderEditor();return;
    }
    if (eDragMode === 'drawNew' && eEditDim) {
      eEditDim.x2 = c.x; eEditDim.y2 = c.y;
      renderEditor(); return;
    }
    if (eDragMode === 'anchor' && eEditDim && eDragData) {
      if (eDragData.endIdx === 0) { eEditDim.x1 = c.x; eEditDim.y1 = c.y; }
      else { eEditDim.x2 = c.x; eEditDim.y2 = c.y; }
      renderEditor(); return;
    }
    if (eDragMode === 'body' && eEditDim && eDragData) {
      eEditDim.x1 = c.x - eDragData.ox;
      eEditDim.y1 = c.y - eDragData.oy;
      eEditDim.x2 = eEditDim.x1 + eDragData.dx;
      eEditDim.y2 = eEditDim.y1 + eDragData.dy;
      renderEditor(); return;
    }
    if (eDragMode === 'label' && eActiveLabel && eDragData) {
      eActiveLabel.x = c.x - eDragData.ox;
      eActiveLabel.y = c.y - eDragData.oy;
      renderEditor(); return;
    }
    if (eDragMode === 'overlay' && eActiveOverlay && eDragData) {
      eActiveOverlay.x = c.x - eDragData.ox;
      eActiveOverlay.y = c.y - eDragData.oy;
      renderEditor(); return;
    }
    if (eDragMode === 'shape' && eCurrentShape) {
      if (eCurrentShape.type === 'rect') {
        eCurrentShape.x = Math.min(eCurrentShape.startX, c.x);
        eCurrentShape.y = Math.min(eCurrentShape.startY, c.y);
        eCurrentShape.w = Math.abs(c.x - eCurrentShape.startX);
        eCurrentShape.h = Math.abs(c.y - eCurrentShape.startY);
      } else if (eCurrentShape.type === 'circle') {
        eCurrentShape.r = Math.hypot(c.x - eCurrentShape.startX, c.y - eCurrentShape.startY);
      } else if (eCurrentShape.type === 'line' || eCurrentShape.type === 'arrow') {
        eCurrentShape.x2 = c.x; eCurrentShape.y2 = c.y;
      }
      renderEditor(); return;
    }
    if (eDragMode === 'shapeMove' && eDragData) {
      const sp = eDragData.shape;
      if (sp.type === 'rect') { sp.x = c.x - eDragData.ox; sp.y = c.y - eDragData.oy; }
      else if (sp.type === 'circle') { sp.cx = c.x - eDragData.ox; sp.cy = c.y - eDragData.oy; }
      else if (sp.type === 'line' || sp.type === 'arrow') {
        sp.x1 = c.x - eDragData.ox1; sp.y1 = c.y - eDragData.oy1;
        sp.x2 = c.x - eDragData.ox2; sp.y2 = c.y - eDragData.oy2;
      }
      renderEditor(); return;
    }
    if (eDragMode === 'shapeHandle' && eDragData) {
      const sp = eDragData.shape, h = eDragData.handle;
      if (sp.type === 'rect') {
        const x2 = sp.x + sp.w, y2 = sp.y + sp.h;
        if (h === 'nw') { sp.x = c.x; sp.y = c.y; sp.w = x2 - c.x; sp.h = y2 - c.y; }
        else if (h === 'ne') { sp.y = c.y; sp.w = c.x - sp.x; sp.h = y2 - c.y; }
        else if (h === 'sw') { sp.x = c.x; sp.w = x2 - c.x; sp.h = c.y - sp.y; }
        else if (h === 'se') { sp.w = c.x - sp.x; sp.h = c.y - sp.y; }
        // 防止拖拽过界导致负宽高，绘制时 arcTo 会抛 IndexSizeError
        if (sp.w < 0) { sp.x += sp.w; sp.w = -sp.w; }
        if (sp.h < 0) { sp.y += sp.h; sp.h = -sp.h; }
      } else if (sp.type === 'circle') {
        if (h === 'center') { sp.cx = c.x - eDragData.ox; sp.cy = c.y - eDragData.oy; }
        else if (h === 'radius') { sp.r = Math.max(1, Math.hypot(c.x - sp.cx, c.y - sp.cy)); }
      } else if (sp.type === 'line' || sp.type === 'arrow') {
        if (h === 'p1') { sp.x1 = c.x; sp.y1 = c.y; }
        else if (h === 'p2') { sp.x2 = c.x; sp.y2 = c.y; }
      }
      renderEditor(); return;
    }
    if (eDragMode === 'stroke' && eCurrentStroke) {
      eCurrentStroke.pts.push({ x: c.x, y: c.y });
      renderEditor(); return;
    }
    if (eDragMode === 'overlayCrop' && eDragData) {
      const ov = eDragData.ov, edge = eDragData.edge;
      const m = getOverlayMetrics(ov);
      const MIN = 0.05;
      // 将指针位置换算成相对图片各边的比例
      if (edge === 'l') {
        let v = (c.x - ov.x) / m.w; ov.cropL = Math.max(0, Math.min(v, 1 - ov.cropR - MIN));
      } else if (edge === 'r') {
        let v = (ov.x + m.w - c.x) / m.w; ov.cropR = Math.max(0, Math.min(v, 1 - ov.cropL - MIN));
      } else if (edge === 't') {
        let v = (c.y - ov.y) / m.h; ov.cropT = Math.max(0, Math.min(v, 1 - ov.cropB - MIN));
      } else if (edge === 'b') {
        let v = (ov.y + m.h - c.y) / m.h; ov.cropB = Math.max(0, Math.min(v, 1 - ov.cropT - MIN));
      }
      renderEditor(); return;
    }
  });

  // ── pointerup ──
  eCanvas.addEventListener('pointerup', e => {
    ePointers.delete(e.pointerId);
    cancelLongPress();

    // 双指缩放结束
    if (ePinching && ePointers.size < 2) {
      ePinching = false; lastPinchDist = 0;
      // 标签/图片缩放后保存
      if (eActiveLabel || eActiveOverlay) saveEditorChanges();
      // 缩放低于 fitScale → 回弹到 fitScale
      if (eScale < fitScale * 1.01) {
        eScale = fitScale;
        const cw = eCanvas.width / devicePixelRatio, ch = eCanvas.height / devicePixelRatio;
        eOffset.x = (cw - eImage.width * fitScale) / 2;
        eOffset.y = (ch - eImage.height * fitScale) / 2;
      } else {
        clampOffset();
      }
      // 如果还剩一指且处于放大状态 → 切换为单指平移
      if (ePointers.size === 1 && eScale > fitScale * 1.01) {
        const pt = [...ePointers.values()][0];
        eSinglePan = true;
        panLastX = pt.x; panLastY = pt.y;
      }
      renderEditor();
      return;
    }

    // 单指平移结束 → 回弹到边界
    if (eSinglePan) {
      eSinglePan = false;
      clampOffset();
      renderEditor();
      return;
    }

    if(eDragMode==='labelResize'){saveEditorChanges();
    }else if (eDragMode === 'drawNew') {
      eDrawingNew = false;
      // 如果线条够长，自动弹出文字输入框让用户填写
      if (eEditDim && Math.hypot(eEditDim.x2 - eEditDim.x1, eEditDim.y2 - eEditDim.y1) > 3 / eScale) {
        // Finish the canvas before opening the keyboard; do not repaint it behind the sheet.
        eDragMode=null;eDragData=null;updateEditorButtons();renderEditor();
        editDimText(eEditDim);return;
      } else {
        eEditDim = null; eEditDimIsNew = false;
      }
    } else if (eDragMode === 'anchor' || eDragMode === 'body' || eDragMode === 'label' || eDragMode === 'overlay' || eDragMode === 'overlayCrop') {
      const isTap = eDragStartPos && Math.hypot(e.clientX - eDragStartPos.x, e.clientY - eDragStartPos.y) < 6;
      if (isTap && eDragMode === 'body' && eEditDim && eDragData && eDragData.fromOutside) {
        finishCurrentDim(); // 轻点空白处 → 取消选中
      } else if (isTap && eDragMode === 'label' && eActiveLabel && eDragData && eDragData.fromOutside) {
        eActiveLabel=null; // 轻点旁侧完成；真正拖动则走下方保存分支。
      } else {
        saveEditorChanges();
      }
    } else if (eDragMode === 'shape' && eCurrentShape) {
      const valid = (eCurrentShape.type === 'rect' && eCurrentShape.w > 5 / eScale && eCurrentShape.h > 5 / eScale) ||
          (eCurrentShape.type === 'circle' && eCurrentShape.r > 5 / eScale) ||
          ((eCurrentShape.type === 'line' || eCurrentShape.type === 'arrow') && Math.hypot(eCurrentShape.x2 - eCurrentShape.x1, eCurrentShape.y2 - eCurrentShape.y1) > 5 / eScale);
      if (valid) {
        eActiveImg.shapes = eActiveImg.shapes || [];
        eActiveImg.shapes.push(eCurrentShape);
        eActiveShape = eCurrentShape;
        saveEditorChanges();
      }
      eCurrentShape = null;
    } else if (eDragMode === 'shapeMove' && eDragData) {
      const isTap = eDragStartPos && Math.hypot(e.clientX - eDragStartPos.x, e.clientY - eDragStartPos.y) < 6;
      if (isTap && eDragData.fromOutside) {
        eActiveShape = null; // 轻点空白处 → 完成当前形状，可继续画下一个
      } else {
        saveEditorChanges();
      }
    } else if (eDragMode === 'shapeHandle' && eDragData) {
      saveEditorChanges();
    } else if (eDragMode === 'stroke' && eCurrentStroke) {
      if (eCurrentStroke.pts.length > 1) {
        eActiveImg.strokes = eActiveImg.strokes || [];
        eActiveImg.strokes.push(eCurrentStroke);
        saveEditorChanges();
      }
      eCurrentStroke = null;
    }

    eDragMode = null; eDragData = null;
    updateEditorButtons();
    renderEditor();
  });

  eCanvas.addEventListener('pointercancel', () => {
    ePointers.clear();
    cancelLongPress();
    eDragMode = null; eDragData = null;
    eCurrentStroke = null; eCurrentShape = null;
    ePinching = false; eSinglePan = false; eDrawingNew = false; lastPinchDist = 0;
    renderEditor();
  });

  function cancelLongPress() {
    if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
    longPressStart = null;
  }

  // ── 双击处理 ──
  function handleDoubleTap(c) {
    // 尺寸文字
    if (eActiveImg.dims) {
      for (const d of eActiveImg.dims) {
        const mx = (d.x1 + d.x2) / 2, my = (d.y1 + d.y2) / 2;
        if (Math.hypot(c.x - mx, c.y - my) < 30 / eScale) {
          eEditDim = d; eEditDimIsNew = false;
          updateEditorButtons(); renderEditor();
          editDimText(d);
          return true;
        }
      }
    }
    // 正在编辑的新标注文字
    if (eEditDim) {
      const mx = (eEditDim.x1 + eEditDim.x2) / 2, my = (eEditDim.y1 + eEditDim.y2) / 2;
      if (Math.hypot(c.x - mx, c.y - my) < 30 / eScale) {
        editDimText(eEditDim); return true;
      }
    }
    // 标签（仅标签工具下可双击编辑）
    const lHit = hitTestLabel(c);
    if (lHit && eTool === 'comment') { eActiveLabel = lHit; editLabelText(lHit); return true; }
    // 形状（仅形状工具下可双击编辑）
    const sHit = hitTestShape(c);
    if (sHit && eTool === 'shape') { eActiveShape = sHit; editShapeStyle(sHit); return true; }
    // 插入图片（仅插入图片工具下可双击编辑）
    const ovHit = hitTestOverlay(c);
    if (ovHit && eTool === 'image') { eActiveOverlay = ovHit; editOverlay(ovHit); return true; }
    return false;
  }

  function editShapeStyle(sp) {
    let esWidthPct = (typeof sp.width === 'number' && !isNaN(sp.width)) ? sp.width : 30;
    esWidthPct = Math.max(0, Math.min(100, esWidthPct));
    modal('编辑形状', `
      <div class="form-group"><label>线条颜色</label><input type="color" id="es-color" value="${esc(sp.color || DB.settings.lineColor)}"></div>
      ${['rect','circle'].includes(sp.type)?`<div class="form-group"><label>填充颜色</label><input type="color" id="es-fill-color" value="${esc(sp.fillColor||'#FFFFFF')}"></div><div class="form-group"><label>填充透明度 <output id="es-transparency-value">${transparencyLabel(shapeTransparency(sp.fillOpacity))}</output></label><input type="range" id="es-transparency" min="0" max="100" step="1" value="${shapeTransparency(sp.fillOpacity)}"></div>`:''}
      ${sp.type==='rect'?`<div class="form-group"><label>上方两角圆角 <output id="es-top-radius-value">${sp.topRadius??0}%</output></label><input type="range" id="es-top-radius" min="0" max="100" value="${sp.topRadius??0}"></div><div class="form-group"><label>下方两角圆角 <output id="es-bottom-radius-value">${sp.bottomRadius??0}%</output></label><input type="range" id="es-bottom-radius" min="0" max="100" value="${sp.bottomRadius??0}"></div>`:''}
      <div class="form-group"><label>线条粗细（${esWidthPct}%）</label><input type="range" id="es-width" min="0" max="100" step="5" value="${esWidthPct}"></div>
      <div class="form-group"><label>线条样式</label>
        <select id="es-line-style">
          <option value="solid" ${sp.lineStyle === 'solid' || !sp.lineStyle ? 'selected' : ''}>实线</option>
          <option value="dashed" ${sp.lineStyle === 'dashed' ? 'selected' : ''}>虚线</option>
          <option value="dotted" ${sp.lineStyle === 'dotted' ? 'selected' : ''}>点线</option>
        </select>
      </div>
    `, `<button class="btn-secondary" id="es-cancel">取消</button><button class="btn-primary" id="es-ok">保存</button>`);
    $('#es-cancel').onclick = closeModal;
    for(const side of ['top','bottom'])if($('#es-'+side+'-radius'))$('#es-'+side+'-radius').oninput=e=>{$('#es-'+side+'-radius-value').textContent=e.target.value+'%';};
    if($('#es-transparency'))$('#es-transparency').oninput=e=>{$('#es-transparency-value').textContent=transparencyLabel(+e.target.value);};
    $('#es-ok').onclick = () => {
      if(sp.type==='rect'){sp.topRadius=+$('#es-top-radius').value;sp.bottomRadius=+$('#es-bottom-radius').value;}
      sp.color = $('#es-color').value;
      sp.width = +$('#es-width').value;
      sp.lineStyle = $('#es-line-style').value;
      if($('#es-fill-color')){sp.fillColor=$('#es-fill-color').value;sp.fillOpacity=1-Number($('#es-transparency').value)/100;}
      closeModal(); renderEditor(); saveEditorChanges();
    };
  }

  // 桌面滚轮缩放
  eCanvas.addEventListener('wheel', e => {
    if (!eImage) return;
    e.preventDefault();
    const rect = eCanvas.getBoundingClientRect();
    const cx = e.clientX - rect.left, cy = e.clientY - rect.top;
    const fx = (cx - eOffset.x) / eScale, fy = (cy - eOffset.y) / eScale;
    let ns = eScale * (e.deltaY < 0 ? 1.1 : 0.9);
    ns = Math.max(fitScale, Math.min(fitScale * 8, ns));
    eScale = ns; eOffset.x = cx - fx * eScale; eOffset.y = cy - fy * eScale;
    clampOffset();
    renderEditor();
  }, { passive: false });

  // 桌面双击
  eCanvas.addEventListener('dblclick', e => {
    if (!eImage) return;
    const c = editorCoord(e.clientX, e.clientY);
    handleDoubleTap(c);
  });

  // ── 编辑弹窗 ──
  function editDimText(dim) {
    const curEp = dim.endpointStyle || DB.settings.arrowStyle || 'filled';
    const epSVG = {
      filled: '<svg viewBox="0 0 60 28" width="46" height="22" stroke="#5A3423" stroke-width="2" fill="#5A3423" stroke-linecap="round"><line x1="12" y1="14" x2="48" y2="14"/><path d="M12 14 L20 9 L20 19 Z"/><path d="M48 14 L40 9 L40 19 Z"/></svg>',
      dot: '<svg viewBox="0 0 60 28" width="46" height="22" stroke="#5A3423" stroke-width="2" fill="#5A3423" stroke-linecap="round"><line x1="12" y1="14" x2="48" y2="14"/><circle cx="12" cy="14" r="4"/><circle cx="48" cy="14" r="4"/></svg>',
      open: '<svg viewBox="0 0 60 28" width="46" height="22" stroke="#5A3423" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="14" x2="48" y2="14"/><path d="M12 14 L20 9 M12 14 L20 19"/><path d="M48 14 L40 9 M48 14 L40 19"/></svg>',
      tick: '<svg viewBox="0 0 60 28" width="46" height="22" stroke="#5A3423" stroke-width="2" fill="none" stroke-linecap="round"><line x1="12" y1="14" x2="48" y2="14"/><line x1="12" y1="7" x2="12" y2="21"/><line x1="48" y1="7" x2="48" y2="21"/></svg>'
    };
    const epBtns = ['filled', 'dot', 'open', 'tick'].map(k =>
      `<button type="button" class="ep-btn ${k === curEp ? 'active' : ''}" data-style="${k}" title="${ { filled: '实心箭头', dot: '圆点端点', open: '斜线箭头', tick: '刻度端点' }[k] }">${epSVG[k]}</button>`
    ).join('');
    modal('输入尺寸', `
      <div class="form-group"><input id="ed-text" value="${esc(dim.text)}" placeholder="输入尺寸数值，如 120cm" style="font-size:18px;text-align:center;"></div>
      <div class="form-group">
        <label>颜色</label>
        <div style="display:flex;align-items:center;gap:10px;">
          <input type="color" id="ed-color" value="${dim.color || DB.settings.lineColor}" style="width:44px;height:44px;padding:0;border:none;border-radius:50%;background:none;">
          <span style="font-size:13px;color:var(--text-2);">留空则使用全局标注颜色</span>
        </div>
      </div>
      <div class="form-group"><label>标注线透明度 <output id="ed-line-transparency-value">${Math.round((1-(dim.lineOpacity??DB.settings.dimLineOpacity??1))*100)}%</output></label><input type="range" id="ed-line-transparency" min="0" max="100" value="${Math.round((1-(dim.lineOpacity??DB.settings.dimLineOpacity??1))*100)}"></div>
      <div class="form-group"><label>数字背景透明度 <output id="ed-bg-transparency-value">${Math.round((1-dimBackgroundOpacity(dim))*100)}%</output></label><input type="range" id="ed-bg-transparency" min="0" max="100" value="${Math.round((1-dimBackgroundOpacity(dim))*100)}"></div>
      <div class="form-group">
        <label>端点样式（可选，覆盖全局设置）</label>
        <div class="ep-picker" id="ep-picker">${epBtns}</div>
      </div>
    `, `<button class="btn-secondary" id="ed-cancel">取消</button><button class="btn-primary" id="ed-ok">确定</button>`,{input:'#ed-text'});
    $('#ed-bg-transparency').oninput=e=>{$('#ed-bg-transparency-value').textContent=e.target.value+'%';};
    $('#ed-line-transparency').oninput=e=>{$('#ed-line-transparency-value').textContent=e.target.value+'%';};
    const edInp = $('#ed-text');
    window.WooliModalViewport.focus(edInp,true);
    // 端点样式选择（实时预览）
    $$('.ep-btn', $('#ep-picker')).forEach(b => {
      b.onclick = () => {
        dim.endpointStyle = b.dataset.style;
        $$('.ep-btn', $('#ep-picker')).forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        renderEditor();
      };
    });
    $('#ed-cancel').onclick = () => {
      closeModal();
      // 新标注取消输入也推入数组（空文字，可后续双击编辑）
      if (eEditDimIsNew && eEditDim === dim) {
        eActiveImg.dims = eActiveImg.dims || [];
        eActiveImg.dims.push(dim);
        eEditDimIsNew = false;
        renderEditor(); saveEditorChanges(); updateEditorButtons();
      }
    };
    $('#ed-ok').onclick = () => {
      dim.text = $('#ed-text').value || '';
      dim.lineOpacity=1-Number($('#ed-line-transparency').value)/100;
      dim.bgOpacity=1-Number($('#ed-bg-transparency').value)/100;
      const c = $('#ed-color').value;
      if (c && c !== DB.settings.lineColor) dim.color = c; else delete dim.color;
      closeModal();
      // 如果是新标注，推入数组
      if (eEditDimIsNew && eEditDim === dim) {
        eActiveImg.dims = eActiveImg.dims || [];
        eActiveImg.dims.push(dim);
        eEditDimIsNew = false;
      }
      renderEditor(); saveEditorChanges(); updateEditorButtons();
    };
    // 回车确认
    $('#ed-text').onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); $('#ed-ok').click(); } };
  }
  function editLabelText(label,isNew=false) {
    const st = DB.settings;
    const bgColor = label.bgColor || st.labelBgColor || '#7B3F23';
    const bgOpacity = Math.round((label.bgOpacity != null ? label.bgOpacity : (st.labelBgOpacity != null ? st.labelBgOpacity : 0.85)) * 100);
    const textColor = label.color || st.labelTextColor || '#FFFFFF';
    const cornerRadius = label.cornerRadius ?? st.labelCornerRadius ?? 8;
    const fontSize = label.fontSize != null ? label.fontSize : (st.labelFontSize || st.fontSize || 7);
    modal('编辑标签', `
      <div class="form-group"><textarea id="el-text" placeholder="输入标签内容（可多行）" rows="2" style="font-size:16px;">${esc(label.text)}</textarea></div>
      <div class="form-group">
        <label>字体大小 <span id="el-fs-val">${fontSize}</span></label>
        <input type="range" id="el-fs" min="4" max="48" step="2" value="${fontSize}" style="width:100%;">
      </div>
      <div class="form-group">
        <label>字体颜色</label>
        <input type="color" id="el-color" value="${textColor}">
      </div>
      <div class="form-group">
        <label>背景透明度 <span id="el-bgop-val">${bgOpacity}%</span></label>
        <input type="range" id="el-bgop" min="0" max="100" value="${bgOpacity}" style="width:100%;">
      </div>
      <div class="form-group">
        <label>背景颜色</label>
        <input type="color" id="el-bg" value="${bgColor}">
      </div>
      <div class="form-group">
        <label>圆角 <span id="el-radius-val">${cornerRadius}</span>（0 为直角）</label>
        <input type="range" id="el-radius" min="0" max="40" step="1" value="${cornerRadius}" style="width:100%;">
      </div>
    `, `<button class="btn-secondary" id="el-cancel">取消</button><button class="btn-primary" id="el-ok">保存</button>`,{input:'#el-text'});
    window.WooliModalViewport.focus($('#el-text'));
    $('#el-fs').oninput = e => { $('#el-fs-val').textContent = e.target.value; };
    $('#el-bgop').oninput = e => { $('#el-bgop-val').textContent = e.target.value + '%'; };
    $('#el-radius').oninput = e => { $('#el-radius-val').textContent = e.target.value; };
    const cancelNewLabel=()=>{
      if(isNew){eActiveImg.labels=eActiveImg.labels.filter(l=>l!==label);eActiveLabel=null;updateEditorButtons();renderEditor();saveDB();}
      closeModal();
    };
    $('#el-cancel').onclick=cancelNewLabel;
    if(isNew){$('#modal-close').onclick=cancelNewLabel;$('#modal .modal-mask').onclick=cancelNewLabel;}
    $('#el-ok').onclick = () => {
      label.text = $('#el-text').value || '标签';
      label.fontSize = +$('#el-fs').value;
      label.color = $('#el-color').value;
      label.bgOpacity = (+$('#el-bgop').value) / 100;
      label.bgColor = $('#el-bg').value;
      label.cornerRadius = +$('#el-radius').value;
      closeModal(); renderEditor(); saveEditorChanges();
    };
  }

  // 一键抠图：四角采样背景色 + 容差阈值去除背景
  function autoCutout(ov, tol) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const cw = img.width, ch = img.height;
          const c = document.createElement('canvas');
          c.width = cw; c.height = ch;
          const x = c.getContext('2d');
          x.drawImage(img, 0, 0);
          const d = x.getImageData(0, 0, cw, ch);
          const px = d.data;
          // 四角采样（每角 3x3）平均背景色
          const samples = [];
          const corners = [[0,0],[cw-1,0],[0,ch-1],[cw-1,ch-1]];
          for (const [cx, cy] of corners) {
            for (let ox=-1; ox<=1; ox++) for (let oy=-1; oy<=1; oy++) {
              const idx = ((cy+oy)*cw + (cx+ox)) * 4;
              if (idx>=0 && idx+3<px.length) samples.push([px[idx],px[idx+1],px[idx+2]]);
            }
          }
          let br=0,bg=0,bb=0;
          samples.forEach(s => { br+=s[0]; bg+=s[1]; bb+=s[2]; });
          br/=samples.length; bg/=samples.length; bb/=samples.length;
          const thr = (tol/100) * 441; // 0~255 三通道距离平方和上限
          for (let i=0; i<px.length; i+=4) {
            const dr = px[i]-br, dg = px[i+1]-bg, db = px[i+2]-bb;
            const dist = dr*dr + dg*dg + db*db;
            if (dist <= thr) { px[i+3] = 0; }
          }
          x.putImageData(d, 0, 0);
          ov.dataUrl = c.toDataURL('image/png');
          ov.cropL = 0; ov.cropR = 0; ov.cropT = 0; ov.cropB = 0;
          resolve(true);
        } catch (e) { console.warn('cutout fail', e); resolve(false); }
      };
      img.onerror = () => resolve(false);
      img.src = ov.dataUrl;
    });
  }

  function editOverlay(ov) {
    const initRot = Math.round(ov.rotation || 0);
    modal('编辑图片', `
      <p style="font-size:12px;color:var(--text-2);margin:0 0 8px;text-align:center;">拖动图片四边的圆形手柄即可裁切</p>
      <div style="text-align:center;margin-bottom:12px;">
        <div class="eo-crop-stage" id="eo-crop">
          <img id="eo-crop-img" class="eo-crop-img" src="${ov.dataUrl}" alt="">
          <div class="eo-crop-win" id="eo-crop-win">
            <span class="crop-h crop-h-t" data-edge="t"></span>
            <span class="crop-h crop-h-b" data-edge="b"></span>
            <span class="crop-h crop-h-l" data-edge="l"></span>
            <span class="crop-h crop-h-r" data-edge="r"></span>
          </div>
        </div>
      </div>
      <div class="form-group">
        <label>旋转角度 <span id="eo-rot-val" style="font-weight:700;color:var(--primary-dark);">${initRot}°</span></label>
        <input type="range" id="eo-rotation" min="-180" max="180" value="${initRot}" style="width:100%;">
        <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-2);margin-top:4px;"><span>-180°</span><span>0°</span><span>180°</span></div>
      </div>
      <div class="form-group"><label>透明度 <span id="eo-op-val">${Math.round((ov.opacity != null ? ov.opacity : 1) * 100)}%</span></label><input type="range" id="eo-opacity" min="20" max="100" value="${Math.round((ov.opacity != null ? ov.opacity : 1) * 100)}" style="width:100%;"></div>
    `, `<button class="btn-danger" id="eo-del">删除图片</button><button class="btn-secondary" id="eo-cancel">取消</button><button class="btn-primary" id="eo-ok">保存</button>`);
    $('#eo-cancel').onclick = closeModal;
    const rotInp = $('#eo-rotation'), rotVal = $('#eo-rot-val'), cropImg = $('#eo-crop-img');
    const SNAP_DEG = 6;
    const SNAP_TARGETS = [-180, -90, 0, 90, 180];
    function updateRotation(v) {
      let val = +v;
      for (const t of SNAP_TARGETS) { if (Math.abs(val - t) <= SNAP_DEG) { val = t; break; } }
      rotInp.value = val; rotVal.textContent = val + '°';
      if (cropImg) cropImg.style.transform = `rotate(${val}deg)`;
      return val;
    }
    rotInp.oninput = () => updateRotation(rotInp.value);
    $('#eo-opacity').oninput = e => { $('#eo-op-val').textContent = e.target.value + '%'; };

    // ── 弹窗内裁切 ──
    const crop = { l: ov.cropL || 0, r: ov.cropR || 0, t: ov.cropT || 0, b: ov.cropB || 0 };
    const stage = $('#eo-crop'), win = $('#eo-crop-win');
    const MIN = 0.06;
    function applyCrop() {
      win.style.left = (crop.l * 100) + '%';
      win.style.top = (crop.t * 100) + '%';
      win.style.right = (crop.r * 100) + '%';
      win.style.bottom = (crop.b * 100) + '%';
    }
    requestAnimationFrame(applyCrop);
    $$('.crop-h', win).forEach(h => {
      h.addEventListener('pointerdown', e => {
        e.preventDefault(); e.stopPropagation();
        const edge = h.dataset.edge;
        const move = ev => {
          const r = stage.getBoundingClientRect();
          const x = (ev.clientX - r.left) / r.width;
          const y = (ev.clientY - r.top) / r.height;
          if (edge === 'l') crop.l = Math.max(0, Math.min(x, 1 - crop.r - MIN));
          else if (edge === 'r') crop.r = Math.max(0, Math.min(1 - x, 1 - crop.l - MIN));
          else if (edge === 't') crop.t = Math.max(0, Math.min(y, 1 - crop.b - MIN));
          else if (edge === 'b') crop.b = Math.max(0, Math.min(1 - y, 1 - crop.t - MIN));
          applyCrop();
        };
        const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); };
        document.addEventListener('pointermove', move);
        document.addEventListener('pointerup', up);
      });
    });

    $('#eo-del').onclick = () => {
      if (!confirm('确定删除这张插入的图片？')) return;
      const idx = eActiveImg.overlays.indexOf(ov);
      if (idx >= 0) eActiveImg.overlays.splice(idx, 1);
      eActiveOverlay = null;
      closeModal(); updateEditorButtons(); updateHint(); renderEditor(); saveEditorChanges();
      toast('已删除图片');
    };
    $('#eo-ok').onclick = () => {
      ov.cropL = +crop.l.toFixed(3); ov.cropR = +crop.r.toFixed(3);
      ov.cropT = +crop.t.toFixed(3); ov.cropB = +crop.b.toFixed(3);
      ov.rotation = updateRotation(rotInp.value);
      ov.opacity = +$('#eo-opacity').value / 100;
      closeModal(); renderEditor(); saveEditorChanges();
    };
  }

  // 插入图片文件选择
  $('#input-overlay-image').onchange = e => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = ev => {
      const dataUrl = ev.target.result;
      const img = new Image();
      img.onload = () => {
        // 在画布中心插入
        const cw = eCanvas.width / devicePixelRatio, ch = eCanvas.height / devicePixelRatio;
        const center = editorCoord(cw / 2, ch / 2);
        const baseW = Math.min(img.width * 0.3, 200 / (fitScale || 1));
        const baseH = baseW * (img.height / img.width);
        const ov = {
          id: uid(),
          dataUrl,
          x: center.x - baseW / 2,
          y: center.y - baseH / 2,
          w: baseW, h: baseH,
          rotation: 0,
          opacity: 1,
          cropL: 0, cropR: 0, cropT: 0, cropB: 0
        };
        eActiveImg.overlays = eActiveImg.overlays || [];
        eActiveImg.overlays.push(ov);
        eActiveOverlay = ov;
        saveEditorChanges(); updateEditorButtons(); renderEditor();
        toast('图片已插入');
      };
      img.src = dataUrl;
    };
    r.readAsDataURL(f);
    e.target.value = '';
  };

  // ── 完成标注（右上角动态按钮）──
  $('#editor-save').onclick = async () => {
    if (eEditDim || eActiveLabel || eActiveShape || eActiveOverlay) {
      // 编辑态 → 完成标注
      finishCurrentDim();
      eActiveLabel = null; eActiveShape = null; eActiveOverlay = null;
      updateEditorButtons(); updateHint(); renderEditor();
      toast('标注已完成');
    } else {
      // 非编辑态 → 保存图片到本地/相册
      if (!eImage) return;
      toast('正在保存...', 2000);
      await ensureFontLoaded(DB.settings.fontFamily);
    const dataUrl = exportEditorImage();
      const r = await saveImageToGallery(dataUrl, `${eActiveImg.name || '标注'}.png`);
      toast(r === 'download' ? '已保存到下载' : (r === 'shared' ? '已分享' : '已取消'));
    }
  };

  $('#editor-delete').onclick = () => {
    // 删除当前选中的要素
    if (eEditDim) {
      if (!eEditDimIsNew) {
        const idx = eActiveImg.dims.indexOf(eEditDim);
        if (idx >= 0) eActiveImg.dims.splice(idx, 1);
      }
      eEditDim = null; eEditDimIsNew = false;
      updateEditorButtons(); updateHint(); renderEditor();
      toast('已删除');
      return;
    }
    if (eActiveLabel) {
      const idx = eActiveImg.labels.indexOf(eActiveLabel);
      if (idx >= 0) eActiveImg.labels.splice(idx, 1);
      eActiveLabel = null;
      updateEditorButtons(); renderEditor();
      toast('已删除');
      return;
    }
    if (eActiveShape) {
      const idx = eActiveImg.shapes.indexOf(eActiveShape);
      if (idx >= 0) eActiveImg.shapes.splice(idx, 1);
      eActiveShape = null;
      updateEditorButtons(); renderEditor();
      toast('已删除');
      return;
    }
    if (eActiveOverlay) {
      const idx = eActiveImg.overlays.indexOf(eActiveOverlay);
      if (idx >= 0) eActiveImg.overlays.splice(idx, 1);
      eActiveOverlay = null;
      updateEditorButtons(); renderEditor();
      toast('已删除');
      return;
    }
    toast('请先选中要删除的要素');
  };

  // ── 撤销/恢复历史栈 ──
  function snapshotEditor() {
    return {
      dims: JSON.parse(JSON.stringify(eActiveImg.dims || [])),
      labels: JSON.parse(JSON.stringify(eActiveImg.labels || [])),
      shapes: JSON.parse(JSON.stringify(eActiveImg.shapes || [])),
      strokes: JSON.parse(JSON.stringify(eActiveImg.strokes || [])),
      overlays: JSON.parse(JSON.stringify(eActiveImg.overlays || []))
    };
  }
  function pushEditorHistory() {
    if (!eActiveImg) return;
    const snap = snapshotEditor();
    // 截断redo部分
    editorHistory = editorHistory.slice(0, editorHistoryIdx + 1);
    // 避免连续推入相同状态
    if (editorHistoryIdx >= 0 && JSON.stringify(editorHistory[editorHistoryIdx]) === JSON.stringify(snap)) return;
    editorHistory.push(snap);
    editorHistoryIdx = editorHistory.length - 1;
    if (editorHistory.length > 50) { editorHistory.shift(); editorHistoryIdx--; }
    updateUndoRedoButtons();
  }
  function restoreSnapshot(snap) {
    isRestoring = true;
    eActiveImg.dims = JSON.parse(JSON.stringify(snap.dims));
    eActiveImg.labels = JSON.parse(JSON.stringify(snap.labels));
    eActiveImg.shapes = JSON.parse(JSON.stringify(snap.shapes));
    eActiveImg.strokes = JSON.parse(JSON.stringify(snap.strokes));
    eActiveImg.overlays = JSON.parse(JSON.stringify(snap.overlays || []));
    eEditDim = null; eEditDimIsNew = false;
    eActiveLabel = null; eActiveShape = null; eActiveOverlay = null;
    eCurrentShape = null; eCurrentStroke = null;
    saveEditorChanges();
    isRestoring = false;
    updateEditorButtons(); updateHint();
    renderEditor();
  }
  function undoEditor() {
    if (editorHistoryIdx > 0) {
      editorHistoryIdx--;
      restoreSnapshot(editorHistory[editorHistoryIdx]);
      updateUndoRedoButtons();
      toast('已撤销');
    }
  }
  function redoEditor() {
    if (editorHistoryIdx < editorHistory.length - 1) {
      editorHistoryIdx++;
      restoreSnapshot(editorHistory[editorHistoryIdx]);
      updateUndoRedoButtons();
      toast('已恢复');
    }
  }
  function updateUndoRedoButtons() {
    const undoBtn = $('#editor-undo'), redoBtn = $('#editor-redo');
    if (!undoBtn || !redoBtn) return;
    undoBtn.disabled = editorHistoryIdx <= 0;
    redoBtn.disabled = editorHistoryIdx >= editorHistory.length - 1;
  }

  // ── 撤销 / 清空 / 导出 ──
  $('#editor-undo').onclick = () => { undoEditor(); };
  $('#editor-redo').onclick = () => { redoEditor(); };
  $('#editor-delete-page').onclick = () => {
    const project=DB.projects.find(p=>p.id===activeProjectId),page=eActiveImg;
    if(!project||!page||!project.images.some(i=>i.id===page.id))return;
    modal('当前页操作', '<div class="page-action-options"><button type="button" class="page-action-option" id="dp-clear"><strong>清除当前页标注</strong><small>保留图片，清除全部标注；可撤销恢复</small></button><button type="button" class="page-action-option danger" id="dp-delete"><strong>删除当前页及标注</strong><small>移除这页图片和全部标注；无法撤销</small></button></div>', '<button class="btn-secondary" id="dp-cancel">取消</button>');
    $('#dp-cancel').onclick=closeModal;
    $('#dp-clear').onclick=()=>{closeModal();clearPageAnnotations(page);};
    $('#dp-delete').onclick=()=>{closeModal();deleteEditorPage(project,page);};
  };
  function deleteEditorPage(project,page){
    const currentIndex=project.images.findIndex(i=>i.id===page.id);
    if(currentIndex<0||eActiveImg!==page)return;
    project.images.splice(currentIndex,1);
    eActiveImg=null;eImage=null;
    eEditDim=null;eEditDimIsNew=false;eDrawingNew=false;
    eActiveLabel=null;eActiveShape=null;eActiveOverlay=null;
    eCurrentStroke=null;eCurrentShape=null;eDragMode=null;eDragData=null;
    ePointers.clear();editorHistory=[];editorHistoryIdx=-1;
    overviewSelected.delete(page.id);pdSelected.delete(page.id);
    $('#more-menu').classList.add('hidden');
    saveDB();
    if(project.images.length){openNotebook(Math.min(currentIndex,project.images.length-1));}
    else{eNotebookIndex=0;showPage('page-projects');}
    toast('已删除当前页及标注');
  }
  function clearPageAnnotations(page){
    if(eActiveImg!==page)return;
    saveEditorChanges();
    page.dims=[];page.strokes=[];page.labels=[];page.shapes=[];page.overlays=[];
    eEditDim=null;eEditDimIsNew=false;eDrawingNew=false;
    eActiveLabel=null;eActiveShape=null;eActiveOverlay=null;
    eCurrentShape=null;eCurrentStroke=null;eDragMode=null;eDragData=null;ePointers.clear();
    updateEditorButtons();updateHint();renderEditor();saveEditorChanges();
    toast('已清除当前页所有标注，可撤销');
  }
  $('#more-clear-annotations').onclick = () => {
    $('#more-menu').classList.add('hidden');
    const page=eActiveImg;
    if(!page)return;
    modal('清除所有标注', '<p>确定清除当前页的所有标注吗？</p><p style="font-size:14px;color:var(--text-2)">会清除尺寸线、标签、形状、手绘及插入图片，底图和其他页面保留。清除后可点撤销恢复。</p>', '<button class="btn-secondary" id="ec-cancel">取消</button><button class="btn-primary" id="ec-ok" style="background:var(--danger);border-color:var(--danger)">确认清除</button>');
    $('#ec-cancel').onclick=closeModal;
    $('#ec-ok').onclick=()=>{closeModal();clearPageAnnotations(page);};
  };
  $('#editor-export').onclick = async () => {
    if (!eImage) return;
    toast('正在导出...', 2000);
    const dataUrl = exportEditorImage();
    const r = await saveImageToGallery(dataUrl, `${eActiveImg.name || '标注'}.png`);
    toast(r === 'download' ? '已导出图片' : (r === 'shared' ? '已分享' : '已取消'));
  };

  function exportEditorImage() {
    const c = document.createElement('canvas');
    c.width = eImage.width; c.height = eImage.height;
    const x = c.getContext('2d');
    x.drawImage(eImage, 0, 0);
    const es = fitScale || 1;
    (eActiveImg.strokes || []).forEach(s => drawStroke(s, x, es));
    (eActiveImg.overlays || []).forEach(ov => drawOverlay(ov, false, x, es));
    (eActiveImg.shapes || []).forEach(sp => drawShape(sp, false, false, x, es));
    (eActiveImg.labels || []).forEach(l => drawLabel(l, false, x, es));
    (eActiveImg.dims || []).forEach(d => drawDim(d, false, x, es));
    return c.toDataURL('image/png');
  }

  // 把 dataURL 转 Blob（用于分享/下载）
  function dataURLToBlob(dataUrl) {
    const [head, body] = dataUrl.split(',');
    const mime = (head.match(/:(.*?);/) || [, 'image/png'])[1];
    const bin = atob(body);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  // 是否为原生壳（Capacitor，含 WKWebView / Android WebView）
  const IS_NATIVE = typeof window !== 'undefined' && !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

  // 统一分享入口：
  //  - 原生环境（App）：先把文件写入缓存目录，再用 Capacitor Share 调起系统分享面板（支持存储到照片/文件/AirDrop/微信等）。
  //  - 网页环境：优先 navigator.share，失败时回退下载（Safari 可存图库）。
  // 返回 'shared' | 'cancelled' | 'downloaded'。
  async function nativeShare(blob, fileName, mime) {
    mime = mime || blob.type || 'application/octet-stream';
    if (IS_NATIVE && window.Capacitor.Plugins && window.Capacitor.Plugins.Share) {
      try {
        const Fs = window.Capacitor.Plugins.Filesystem;
        const b64 = await blobToBase64(blob);
        const cacheFile = `share_${Date.now()}_${fileName}`;
        await Fs.writeFile({ path: cacheFile, data: b64, directory: 'CACHE', recursive: true });
        await window.Capacitor.Plugins.Share.share({ title: fileName, files: [cacheFile] });
        return 'shared';
      } catch (e) {
        // 用户取消分享（原生 UI 取消）或失败
        if (e && (e.message || '').includes('cancelled')) return 'cancelled';
        console.warn('native share fail', e);
        // 极端情况下回退：写入临时文件后无法分享则不抛错，避免误报
        return 'cancelled';
      }
    }
    // 网页环境
    const file = new File([blob], fileName, { type: mime });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: fileName });
        return 'shared';
      } catch (e) {
        if (e && e.name === 'AbortError') return 'cancelled';
        // 其它失败回退下载
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = fileName;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 6000);
    return 'downloaded';
  }

  function blobToBase64(blob) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res((r.result || '').split(',')[1]);
      r.onerror = rej;
      r.readAsDataURL(blob);
    });
  }

  // 保存图片到本地相册：优先系统分享面板（iOS 可"存储到照片"、安卓可存图库），否则回退下载
  async function saveImageToGallery(dataUrl, filename) {
    filename = filename || `收纳师标注_${Date.now()}.png`;
    try {
      const blob = dataURLToBlob(dataUrl);
      return await nativeShare(blob, filename, blob.type);
    } catch (e) { console.warn('share fail', e); return 'error'; }
  }

  // 离线渲染：将图片+标注渲染到离线canvas，返回dataUrl（用于PDF导出/归档）
  async function renderAnnotatedImageAsync(imgObj) {
    if(!imgObj.dataUrl)return null;
    await ensureFontLoaded(DB.settings.fontFamily);
    const load=url=>new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(new Error('图片加载失败，请重试'));image.src=url;});
    const base=await load(imgObj.dataUrl);
    for(const overlay of imgObj.overlays||[]){if(overlay.dataUrl&&!overlayImgCache.has(overlay.dataUrl))overlayImgCache.set(overlay.dataUrl,await load(overlay.dataUrl));}
    const canvas=document.createElement('canvas');canvas.width=base.naturalWidth;canvas.height=base.naturalHeight;
    const ctx=canvas.getContext('2d'),scale=imgObj.editorScale||1;
    ctx.drawImage(base,0,0);
    (imgObj.strokes||[]).forEach(s=>drawStroke(s,ctx,scale));
    (imgObj.overlays||[]).forEach(o=>drawOverlay(o,false,ctx,scale));
    (imgObj.shapes||[]).forEach(s=>drawShape(s,false,false,ctx,scale));
    (imgObj.labels||[]).forEach(l=>drawLabel(l,false,ctx,scale));
    (imgObj.dims||[]).forEach(d=>drawDim(d,false,ctx,scale));
    const result=canvas.toDataURL('image/png');
    if(result==='data:,')throw new Error('原图超出当前设备画布限制');
    return result;
  }

  // 生成带标注的缩略图（用于列表预览），最大边不超过 maxSize
  function renderAnnotatedThumbAsync(imgObj, maxSize = 480) {
    return new Promise((res, rej) => {
      renderAnnotatedImageAsync(imgObj).then(url => {
        if (!url) { res(null); return; }
        downscaleDataUrlAsync(url, maxSize).then(res).catch(rej);
      }).catch(rej);
    });
  }

  // 将 dataURL 图片按最大边缩放（降低内存/PDF体积）；可指定输出格式与质量（JPEG 体积更小）
  function downscaleDataUrlAsync(url, maxSize, type = 'image/png', quality = 0.9) {
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => {
        const ratio = Math.min(1, maxSize / Math.max(im.width, im.height));
        // PNG 且无需缩放时直接复用原图；JPEG 即便 ratio>=1 也转格式以减小体积
        if (ratio >= 1 && type === 'image/png') { res(url); return; }
        const w = Math.max(1, Math.round(im.width * ratio));
        const h = Math.max(1, Math.round(im.height * ratio));
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const x = c.getContext('2d');
        x.drawImage(im, 0, 0, w, h);
        try { res(c.toDataURL(type, quality)); }
        catch (e) { res(c.toDataURL('image/png')); }
      };
      im.onerror = rej;
      im.src = url;
    });
  }

  // 保留原始像素；带标注图片用无损 PNG，未标注图片直接嵌入原图。
  async function buildPdfBlob(images, opts = {}) {
    await ensureFontLoaded(DB.settings.fontFamily);
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({orientation:'p', unit:'mm', format:'a4', compress:true});
    for (let i=0; i<images.length; i++) {
      const img=images[i];
      const hasAnno=['dims','shapes','labels','strokes','overlays'].some(k=>img[k]?.length);
      const dataUrl=hasAnno ? await renderAnnotatedImageAsync(img) : img.dataUrl;
      if(!dataUrl)throw new Error('图片加载失败');
      if(i>0)pdf.addPage();
      await addImgToPdfPage(pdf,dataUrl);
    }
    return pdf.output(opts.output || 'blob');
  }

  function requestPdfName(projectName) {
    const initial=(projectName || '项目')+'-';
    return new Promise(resolve=>{
      modal('导出 PDF', '<div class="form-group"><label>文件名称</label><input id="pdf-file-name" style="font-size:16px" value="'+esc(initial)+'" placeholder="填写文件名称"><p style="font-size:13px;color:var(--text-2)">自动添加 .pdf；按原图尺寸导出，文件会更大。</p></div>', '<button class="btn-secondary" id="pdf-name-cancel">取消</button><button class="btn-primary" id="pdf-name-ok">导出 PDF</button>');
      let settled=false;
      const finish=value=>{if(settled)return;settled=true;observer.disconnect();closeModal();resolve(value);};
      const observer=new MutationObserver(()=>{if($('#modal').classList.contains('hidden'))finish(null);});
      observer.observe($('#modal'),{attributes:true,attributeFilter:['class']});
      $('#pdf-name-cancel').onclick=()=>finish(null);
      $('#pdf-name-ok').onclick=()=>finish(window.WooliExport.pdfName($('#pdf-file-name').value,initial));
      $('#pdf-file-name').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#pdf-name-ok').click();}};
      $('#pdf-file-name').focus();$('#pdf-file-name').setSelectionRange(initial.length,initial.length);
    });
  }

  // 通用：分享或下载 PDF；区分「用户取消(AbortError)」与「真实失败」，避免误报导出失败
  async function shareOrDownloadPdf(blob, fileName) {
    return await nativeShare(blob, fileName, 'application/pdf');
  }

  function saveEditorChanges() {
    if (!eActiveImg) return;
    const p = DB.projects.find(x => x.id === activeProjectId);
    if (!p) return;
    const idx = p.images.findIndex(i => i.id === eActiveImg.id);
    if (idx >= 0) {
      p.images[idx].dims = eActiveImg.dims || [];
      p.images[idx].strokes = eActiveImg.strokes || [];
      p.images[idx].labels = eActiveImg.labels || [];
      p.images[idx].shapes = eActiveImg.shapes || [];
      p.images[idx].overlays = eActiveImg.overlays || [];
      p.images[idx].editorScale = fitScale || 1;
    }
    saveDB();
    if (!isRestoring) pushEditorHistory();
  }

  window.addEventListener('resize', () => { if ($('#page-editor').classList.contains('active')&&!window.WooliModalViewport.isOpen()) fitEditorCanvas(); });

  // ════════════════════════════════════════
  // 笔记本功能：页面概览 / 多选 / 录音 / 更多菜单 / 添加照片
  // ════════════════════════════════════════
  let overviewSelectMode = false;
  let overviewSelected = new Set();

  function openOverview() {
    const p = DB.projects.find(x => x.id === activeProjectId);
    if (!p) return;
    overviewSelectMode = false; overviewSelected.clear();
    renderOverview();
    updateOverviewToolbar();
    showPage('page-overview');
  }
  function closeOverview() { showPage('page-editor'); }
  function renderOverview() {
    const p = DB.projects.find(x => x.id === activeProjectId);
    if (!p) return;
    const grid = $('#overview-grid');
    grid.innerHTML = '';
    grid.classList.toggle('overview-select-mode', overviewSelectMode);
    p.images.forEach((img, i) => {
      const hasAnnotations = (img.dims && img.dims.length) || (img.strokes && img.strokes.length) || (img.labels && img.labels.length) || (img.shapes && img.shapes.length) || (img.overlays && img.overlays.length);
      const el = document.createElement('div');
      el.className = `overview-item ${overviewSelected.has(img.id) ? 'selected' : ''}`;
      el.dataset.idx = i;
      el.dataset.id = img.id;
      const thumbSrc = img.thumbUrl || img.dataUrl || '';
      el.innerHTML = `
        <div class="overview-thumb">
          <img src="${thumbSrc}" alt="" decoding="async">
          ${hasAnnotations ? '<span class="annotated-badge" title="已标注">●</span>' : ''}
          <div class="overview-check">✓</div>
        </div>
        <div class="overview-num">${i + 1}</div>
      `;
      bindOverviewItemEvents(el, img, i);
      grid.appendChild(el);
      // 兜底：无缩略图时异步生成并替换（不阻塞渲染）
      if (!img.thumbUrl && img.dataUrl) {
        makeThumbAsync(img.dataUrl).then(t => {
          img.thumbUrl = t;
          const tEl = $('img', el);
          if (tEl && t !== img.dataUrl) tEl.src = t;
        }).catch(() => {});
      }
    });
  }
  // 概览项事件：非选择模式单击进入编辑器/长按进入多选 · 选择模式单击多选 · 选择模式下长按拖拽排序
  function bindOverviewItemEvents(el, img, i) {
    let longTimer = null, dragStarted = false, moved = false, startX = 0, startY = 0, lastTap = 0, longTriggered = false;
    let placeholder = null;

    const cleanup = () => {
      if (longTimer) { clearTimeout(longTimer); longTimer = null; }
      dragStarted = false; moved = false; longTriggered = false;
    };

    const startDrag = (cx, cy) => {
      if (!overviewSelectMode || dragStarted) return;
      dragStarted = true;
      haptic();
      const p = DB.projects.find(x => x.id === activeProjectId);
      if (!p) return;

      const rect = el.getBoundingClientRect();
      // 占位符：占住原格子，其他元素实时让位（不移动真实大图，避免重叠/卡顿）
      placeholder = document.createElement('div');
      placeholder.className = 'overview-placeholder';
      placeholder.style.width = rect.width + 'px';
      placeholder.style.height = rect.height + 'px';
      el.parentNode.insertBefore(placeholder, el);
      // 原元素脱离 grid，挂到 body 跟随手指
      el.classList.remove('pressing');
      el.classList.add('dragging');
      el.style.width = rect.width + 'px';
      el.style.height = rect.height + 'px';
      el.style.left = rect.left + 'px';
      el.style.top = rect.top + 'px';
      el.style.transform = `translate3d(${cx - rect.left - rect.width / 2}px, ${cy - rect.top - rect.height / 2}px, 0)`;
      document.body.appendChild(el);

      let rafId = null, curX = cx, curY = cy;
      const doMove = () => {
        rafId = null;
        el.style.transform = `translate3d(${curX - rect.left - rect.width / 2}px, ${curY - rect.top - rect.height / 2}px, 0)`;
        const under = document.elementFromPoint(curX, curY);
        const item = under && under.closest('.overview-item');
        if (item && item !== placeholder && item !== el) {
          const r = item.getBoundingClientRect();
          const before = curY < r.top + r.height / 2;
          if (before) { if (placeholder.nextElementSibling !== item) placeholder.parentNode.insertBefore(placeholder, item); }
          else { if (placeholder !== item.nextElementSibling) placeholder.parentNode.insertBefore(placeholder, item.nextElementSibling); }
        }
      };
      const move = (ev) => {
        ev.preventDefault();
        const t = ev.touches[0];
        curX = t.clientX; curY = t.clientY;
        if (!rafId) rafId = requestAnimationFrame(doMove);
      };
      const end = () => {
        if (rafId) cancelAnimationFrame(rafId);
        document.removeEventListener('touchmove', move, { passive: false });
        document.removeEventListener('touchend', end);
        document.removeEventListener('touchcancel', end);
        // 把原元素放回占位符位置，移除占位符
        placeholder.parentNode.insertBefore(el, placeholder);
        placeholder.remove();
        placeholder = null;
        el.classList.remove('dragging');
        el.style.cssText = '';
        // 按 DOM 顺序重排数据（不重建节点、不重载图片）
        const grid = $('#overview-grid');
        const order = Array.from(grid.children).map(c => c.dataset.id);
        const map = new Map(p.images.map(im => [im.id, im]));
        const curId = p.images[eNotebookIndex] && p.images[eNotebookIndex].id;
        p.images = order.map(id => map.get(id)).filter(Boolean);
        if (curId != null) { const ni = p.images.findIndex(im => im.id === curId); if (ni >= 0) eNotebookIndex = ni; }
        Array.from(grid.children).forEach((c, idx) => {
          c.dataset.idx = idx;
          const numEl = c.querySelector('.overview-num');
          if (numEl) numEl.textContent = (idx + 1);
        });
        saveDB();
        cleanup();
      };
      document.addEventListener('touchmove', move, { passive: false });
      document.addEventListener('touchend', end);
      document.addEventListener('touchcancel', end);
    };

    el.addEventListener('touchstart', (e) => {
      moved = false; dragStarted = false; longTriggered = false;
      const t = e.touches[0];
      startX = t.clientX; startY = t.clientY;
      el.classList.add('pressing');
      // 选择模式下短长按启动拖拽排序；非选择模式下稍长长按进入多选
      const delay = overviewSelectMode ? 180 : 500;
      longTimer = setTimeout(() => {
        longTimer = null;
        if (moved || dragStarted) return;
        longTriggered = true;
        if (overviewSelectMode) {
          startDrag(startX, startY);
        } else {
          // 非选择模式：长按进入多选并自动选中当前项
          overviewSelectMode = true;
          overviewSelected.clear();
          overviewSelected.add(img.id);
          haptic();
          renderOverview();
          updateOverviewToolbar();
        }
      }, delay);
    }, { passive: true });

    el.addEventListener('touchmove', (e) => {
      if (dragStarted || longTriggered) return;
      const t = e.touches[0];
      if (Math.hypot(t.clientX - startX, t.clientY - startY) > 10) {
        moved = true;
        el.classList.remove('pressing');
        if (longTimer) { clearTimeout(longTimer); longTimer = null; }
      }
    }, { passive: true });

    el.addEventListener('touchend', (e) => {
      el.classList.remove('pressing');
      if (longTimer) { clearTimeout(longTimer); longTimer = null; }
      if (dragStarted) { e.preventDefault(); cleanup(); return; }
      if (longTriggered) { e.preventDefault(); cleanup(); return; }

      const now = Date.now();
      const isDoubleTap = now - lastTap < 320;
      lastTap = now;

      if (overviewSelectMode) {
        if (overviewSelected.has(img.id)) overviewSelected.delete(img.id); else overviewSelected.add(img.id);
        renderOverview();
        updateOverviewToolbar();
      } else {
        e.preventDefault();
        const idx = +el.dataset.idx;
        finishCurrentDim();
        saveEditorChanges();
        openNotebook(idx);
        showPage('page-editor');
      }
    });

    el.addEventListener('touchcancel', () => {
      el.classList.remove('pressing');
      if (longTimer) { clearTimeout(longTimer); longTimer = null; }
      if (dragStarted && placeholder) {
        placeholder.parentNode.insertBefore(el, placeholder);
        placeholder.remove();
        placeholder = null;
        el.classList.remove('dragging');
        el.style.cssText = '';
        cleanup();
      }
    });
  }
  function updateOverviewToolbar() {
    const p = DB.projects.find(x => x.id === activeProjectId);
    const total = p ? p.images.length : 0;
    $('#overview-title').textContent = overviewSelectMode ? '选择页面' : '页面概览';
    $('#overview-back').classList.toggle('hidden', overviewSelectMode);
    $('#overview-select-all').classList.toggle('hidden', !overviewSelectMode);
    $('#overview-select').textContent = overviewSelectMode ? '完成' : '多选';
    const allSelected = total > 0 && overviewSelected.size === total;
    $('#overview-select-all').textContent = allSelected ? '取消全选' : '全选';
    // 普通模式：拷贝/导出作用于全部页面；删除需进入选择模式
    const canExportCopy = total > 0;
    const canDelete = overviewSelectMode && overviewSelected.size > 0;
    $('#ot-copy').disabled = !canExportCopy;
    $('#ot-export').disabled = !canExportCopy;
    $('#ot-delete').disabled = !canDelete;
  }

  $('#editor-overview').onclick = openOverview;
  $('#overview-back').onclick = closeOverview;
  $('#overview-select').onclick = () => {
    overviewSelectMode = !overviewSelectMode;
    overviewSelected.clear();
    renderOverview();
    updateOverviewToolbar();
  };
  $('#overview-select-all').onclick = () => {
    const p = DB.projects.find(x => x.id === activeProjectId);
    if (!p) return;
    const allSelected = p.images.length > 0 && overviewSelected.size === p.images.length;
    if (allSelected) overviewSelected.clear();
    else p.images.forEach(img => overviewSelected.add(img.id));
    renderOverview();
    updateOverviewToolbar();
  };
  $('#ot-delete').onclick = () => {
    if (!overviewSelected.size) return;
    if (!confirm(`删除选中的 ${overviewSelected.size} 页？`)) return;
    const p = DB.projects.find(x => x.id === activeProjectId);
    if (!p) return;
    p.images = p.images.filter(i => !overviewSelected.has(i.id));
    if (eNotebookIndex >= p.images.length) eNotebookIndex = Math.max(0, p.images.length - 1);
    saveDB();
    overviewSelected.clear();
    renderOverview();
    updateOverviewToolbar();
    if (p.images.length) { openNotebook(eNotebookIndex); showPage('page-editor'); } else { showPage('page-projects'); renderProjects(); }
  };
  $('#ot-export').onclick = async () => {
    const p = DB.projects.find(x => x.id === activeProjectId);
    if (!p) return;
    const sel = (overviewSelectMode && overviewSelected.size) ? p.images.filter(i => overviewSelected.has(i.id)) : p.images;
    if (!sel.length) return;
    const fileName = await requestPdfName(p.name);
    if (!fileName) return;
    toast('正在生成PDF...', 3000);
    try {
      const blob = await buildPdfBlob(sel, {});
      const r = await shareOrDownloadPdf(blob, fileName);
      if (r === 'cancelled') toast('已取消'); else toast('导出成功');
    } catch (e) { toast('导出失败'); console.error(e); }
  };
  $('#ot-copy').onclick = async () => {
    const p=DB.projects.find(x=>x.id===activeProjectId);
    if(!p)return;
    const sel=(overviewSelectMode&&overviewSelected.size)?p.images.filter(i=>overviewSelected.has(i.id)):p.images;
    if(!sel.length)return;
    if(!navigator.clipboard?.write){toast('当前环境不支持复制');return;}
    try{
      const blobPromise=copyImagesBlob(sel);
      await navigator.clipboard.write([new ClipboardItem({'image/png':blobPromise})]);
      toast('已复制原尺寸图片');
    }catch(e){toast(e.message||'复制失败');console.error(e);}
  };

  // 更多菜单：点击右上角 ⋮ 直接导出整本 PDF 并调起系统分享面板
  let notebookScrollDir = 'horizontal';
  async function exportAllPagesPdf() {
    const p = DB.projects.find(x => x.id === activeProjectId);
    if (!p || !p.images.length) { toast('没有可导出的页面'); return; }
    const fileName = await requestPdfName(p.name);
    if (!fileName) return;
    toast('正在生成PDF...', 3000);
    try {
      const blob = await buildPdfBlob(p.images, {});
      const r = await shareOrDownloadPdf(blob, fileName);
      if (r === 'cancelled') toast('已取消'); else toast('导出成功');
    } catch (e) { toast('导出失败'); console.error(e); }
  }
  $('#editor-more').onclick = () => {
    $('#more-menu').classList.toggle('hidden');
  };
  $('#more-export-pdf').onclick = async () => {
    const p = DB.projects.find(x => x.id === activeProjectId);
    if (!p || !p.images.length) { toast('没有可导出的页面'); $('#more-menu').classList.add('hidden'); return; }
    const fileName = await requestPdfName(p.name);
    if (!fileName) return;
    toast('正在生成PDF...', 3000);
    try {
      const blob = await buildPdfBlob(p.images, {});
      const r = await shareOrDownloadPdf(blob, fileName);
      if (r === 'cancelled') toast('已取消'); else toast('导出成功');
    } catch (e) { toast('导出失败'); console.error(e); }
    $('#more-menu').classList.add('hidden');
  };
  $('#more-export-img').onclick = async () => {
    if (!eActiveImg) return;
    toast('正在生成...', 2000);
    try {
      const url = await renderAnnotatedImageAsync(eActiveImg) || eActiveImg.dataUrl;
      const a = document.createElement('a'); a.href = url; a.download = `${eActiveImg.name || '标注图'}.png`; a.click();
      toast('已导出图片');
    } catch (e) { toast('导出失败'); }
    $('#more-menu').classList.add('hidden');
  };
  document.addEventListener('click', e => {
    if (!$('#more-menu').classList.contains('hidden') && !e.target.closest('#editor-more') && !e.target.closest('#more-menu')) {
      $('#more-menu').classList.add('hidden');
    }
  });

  // 添加照片到笔记本（底部操作表）
  function showAddPageSheet(insertAfterCurrent = false) {
    addPageMode = insertAfterCurrent;
    $('#add-page-sheet').classList.remove('hidden');
  }
  function closeAddPageSheet() { $('#add-page-sheet').classList.add('hidden'); }
  let addPageMode = false;
  $('#add-page-close').onclick = closeAddPageSheet;
  $('#add-page-sheet .modal-mask').onclick = closeAddPageSheet;
  $('#ap-import-photo').onclick = () => { closeAddPageSheet(); $('#input-notebook-photo').click(); };
  $('#ap-take-photo').onclick = () => { closeAddPageSheet(); nativeTakePhoto(); };
  $('#ap-pick-files').onclick = () => { closeAddPageSheet(); $('#input-notebook-files').click(); };
  $('#editor-add-photo').onclick = () => showAddPageSheet(false);
  // 右上角「新建页面」直接打开照片图库，不再弹出底部选择面板
  $('#editor-new-page').onclick = () => { addPageMode = true; $('#input-notebook-photo').click(); };
  $('#input-notebook-photo').onchange = e => { handleNotebookPhotos([...e.target.files], addPageMode); e.target.value = ''; addPageMode = false; };
  $('#input-notebook-camera').onchange = e => { handleNotebookPhotos([...e.target.files], addPageMode); e.target.value = ''; addPageMode = false; };
  $('#input-notebook-files').onchange = e => { handleNotebookPhotos([...e.target.files], addPageMode); e.target.value = ''; addPageMode = false; };

  // 原生相机：App 内用 Capacitor Camera 更可靠（WKWebView 的 <input capture> 相机常打不开）；网页则回退到 input。
  async function nativeTakePhoto() {
    if (IS_NATIVE && window.Capacitor.Plugins && window.Capacitor.Plugins.Camera) {
      try {
        const photo = await window.Capacitor.Plugins.Camera.getPhoto({
          quality: 85, allowEditing: false, resultType: 'dataUrl', source: 'CAMERA', saveToGallery: true
        });
        if (photo && photo.dataUrl) { addPageMode = true; handleNotebookPhotos([dataUrlToFile(photo.dataUrl, 'camera.jpg')], addPageMode); addPageMode = false; }
      } catch (e) { if (!(e && (e.message || '').includes('cancelled'))) toast('拍照失败'); }
    } else {
      $('#input-notebook-camera').click();
    }
  }
  function dataUrlToFile(dataUrl, name) {
    const [head, body] = dataUrl.split(',');
    const mime = (head.match(/:(.*?);/) || [, 'image/jpeg'])[1];
    const bin = atob(body); const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new File([arr], name, { type: mime });
  }
  function handleNotebookPhotos(files, insertAfterCurrent = false) {
    const p = DB.projects.find(x => x.id === activeProjectId);
    if (!p) return;
    let done = 0;
    const insertIdx = insertAfterCurrent ? eNotebookIndex + 1 : p.images.length;
    files.forEach((file, fi) => {
      const r = new FileReader();
      r.onload = async ev => {
        const dataUrl = ev.target.result;
        const thumbUrl = await makeThumbAsync(dataUrl);
        const img = { id: uid(), dataUrl, thumbUrl, name: file.name || `照片${p.images.length + 1}`, dims: [], labels: [], shapes: [], strokes: [], overlays: [] };
        p.images.splice(insertIdx + fi, 0, img);
        done++;
        if (done === files.length) {
          saveDB();
          openNotebook(insertIdx + files.length - 1);
        }
      };
      r.readAsDataURL(file);
    });
  }

  // 录音功能
  let audioRecorder = null;
  let audioChunks = [];
  let audioStream = null;
  let voiceRecordingStart = 0;
  let voiceTimerInterval = null;
  let voiceSelected = new Set();
  let voiceCurrentAudio = null;
  let voiceCurrentPlayId = null;

  function formatVoiceDuration(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    const m = Math.floor(s / 60), ss = s % 60;
    return `${m}:${ss.toString().padStart(2, '0')}`;
  }
  function updateVoiceTimer() {
    const elapsed = Date.now() - voiceRecordingStart;
    $('#voice-timer').textContent = formatVoiceDuration(elapsed);
  }
  function openVoiceModal() {
    if (!eActiveImg) return;
    voiceSelected.clear();
    $('#voice-modal').classList.remove('hidden');
    renderVoiceRecords();
    updateVoiceSelectActions();
  }
  function closeVoiceModal() {
    $('#voice-modal').classList.add('hidden');
    if (!audioRecorder || audioRecorder.state !== 'recording') {
      $('#editor-voice').classList.remove('recording');
    }
  }
  function renderVoiceRecords() {
    const list = $('#voice-records');
    const notes = (eActiveImg && eActiveImg.audioNotes) || [];
    if (!notes.length) {
      list.innerHTML = '<div class="voice-empty">暂无录音记录</div>';
      return;
    }
    list.innerHTML = notes.map((n, idx) => `
      <div class="voice-item" data-id="${n.id}">
        <input type="checkbox" class="voice-check" data-id="${n.id}" ${voiceSelected.has(n.id) ? 'checked' : ''}>
        <button class="voice-play" data-id="${n.id}" title="播放">
          ${voiceCurrentPlayId === n.id ? '❚❚' : '▶'}
        </button>
        <div class="voice-info">
          <div class="time">${new Date(n.createdAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
          <div class="duration">${formatVoiceDuration((n.duration || 0))}</div>
        </div>
        <button class="voice-delete" data-id="${n.id}" title="删除">🗑</button>
      </div>
    `).join('');
    $$('.voice-check', list).forEach(cb => {
      cb.onchange = () => {
        if (cb.checked) voiceSelected.add(cb.dataset.id); else voiceSelected.delete(cb.dataset.id);
        updateVoiceSelectActions();
      };
    });
    $$('.voice-play', list).forEach(btn => {
      btn.onclick = () => playVoiceRecord(btn.dataset.id);
    });
    $$('.voice-delete', list).forEach(btn => {
      btn.onclick = () => deleteVoiceRecord(btn.dataset.id);
    });
  }
  function updateVoiceSelectActions() {
    const all = (eActiveImg && eActiveImg.audioNotes || []).map(n => n.id);
    $('#voice-select-all').textContent = voiceSelected.size === all.length && all.length ? '取消全选' : '全选';
    $('#voice-export-sel').disabled = voiceSelected.size === 0;
  }
  async function toggleVoiceRecord() {
    const btn = $('#voice-record-btn');
    const tip = $('#voice-record-tip');
    const timer = $('#voice-timer');
    if (audioRecorder && audioRecorder.state === 'recording') {
      // 停止录音
      const duration = Date.now() - voiceRecordingStart;
      clearInterval(voiceTimerInterval); voiceTimerInterval = null;
      audioRecorder.stop();
      if (audioStream) audioStream.getTracks().forEach(t => t.stop());
      btn.classList.remove('recording');
      $('#editor-voice').classList.remove('recording');
      tip.textContent = '点击开始录音';
      timer.classList.add('hidden');
      audioRecorder.onstop = () => {
        const blob = new Blob(audioChunks, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onload = ev => {
          eActiveImg.audioNotes = eActiveImg.audioNotes || [];
          eActiveImg.audioNotes.unshift({ id: uid(), dataUrl: ev.target.result, createdAt: Date.now(), duration });
          saveEditorChanges();
          renderVoiceRecords();
          updateVoiceSelectActions();
          toast('录音已保存');
        };
        reader.readAsDataURL(blob);
        if (audioStream) audioStream.getTracks().forEach(t => t.stop());
      };
      return;
    }
    try {
      audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioRecorder = new MediaRecorder(audioStream);
      audioChunks = [];
      audioRecorder.ondataavailable = e => { if (e.data.size) audioChunks.push(e.data); };
      audioRecorder.start();
      voiceRecordingStart = Date.now();
      voiceTimerInterval = setInterval(updateVoiceTimer, 500);
      btn.classList.add('recording');
      $('#editor-voice').classList.add('recording');
      tip.textContent = '点击结束录音';
      timer.classList.remove('hidden');
      updateVoiceTimer();
    } catch (err) { toast('无法启动录音：' + err.message); }
  }
  function playVoiceRecord(id) {
    const notes = (eActiveImg && eActiveImg.audioNotes) || [];
    const n = notes.find(x => x.id === id);
    if (!n) return;
    // 点击当前播放项 → 暂停
    if (voiceCurrentPlayId === id && voiceCurrentAudio) {
      voiceCurrentAudio.pause();
      voiceCurrentAudio = null;
      voiceCurrentPlayId = null;
      renderVoiceRecords();
      return;
    }
    // 切换/开始播放
    if (voiceCurrentAudio) { voiceCurrentAudio.pause(); }
    const audio = new Audio(n.dataUrl);
    voiceCurrentAudio = audio; voiceCurrentPlayId = id;
    audio.onended = () => { voiceCurrentAudio = null; voiceCurrentPlayId = null; renderVoiceRecords(); };
    audio.play().catch(() => { toast('播放失败'); voiceCurrentAudio = null; voiceCurrentPlayId = null; renderVoiceRecords(); });
    renderVoiceRecords();
  }
  function deleteVoiceRecord(id) {
    if (!confirm('确定删除这条录音？')) return;
    eActiveImg.audioNotes = (eActiveImg.audioNotes || []).filter(n => n.id !== id);
    if (voiceCurrentPlayId === id) { if (voiceCurrentAudio) voiceCurrentAudio.pause(); voiceCurrentAudio = null; voiceCurrentPlayId = null; }
    voiceSelected.delete(id);
    saveEditorChanges();
    renderVoiceRecords();
    updateVoiceSelectActions();
  }
  async function exportSelectedVoice() {
    const notes = (eActiveImg && eActiveImg.audioNotes) || [];
    const selected = notes.filter(n => voiceSelected.has(n.id));
    if (!selected.length) { toast('请先选中要导出的录音'); return; }
    if (selected.length > 1) { toast('一次只能导出一个录音文件，请只选中一个'); return; }
    const n = selected[0];
    const blob = await (await fetch(n.dataUrl)).blob();
    const file = new File([blob], `录音_${new Date(n.createdAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(/[\/\s:]/g, '')}.webm`, { type: blob.type || 'audio/webm' });
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: '导出录音' }); toast('已打开分享'); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = file.name; a.click();
    URL.revokeObjectURL(url);
    toast('已开始下载');
  }
  $('#editor-voice').onclick = openVoiceModal;
  $('#voice-back').onclick = closeVoiceModal;
  $('#voice-done').onclick = closeVoiceModal;
  $('#voice-modal .modal-mask').onclick = closeVoiceModal;
  $('#voice-record-btn').onclick = toggleVoiceRecord;
  $('#voice-select-all').onclick = () => {
    const all = (eActiveImg && eActiveImg.audioNotes || []).map(n => n.id);
    if (voiceSelected.size === all.length && all.length) voiceSelected.clear(); else all.forEach(id => voiceSelected.add(id));
    renderVoiceRecords();
    updateVoiceSelectActions();
  };
  $('#voice-export-sel').onclick = exportSelectedVoice;

  // ════════════════════════════════════════
  // 【2】客户档案
  // ════════════════════════════════════════
  const FILE_CATS = ['dims', 'plans', 'maps', 'images'];
  const CAT_LABELS = { dims: '尺寸', plans: '方案', maps: '地图', images: '图片' };

  // ─── 客户档案 ───
  let cliSelectMode = false;
  let cliSelected = new Set();
  function toggleCliSelect(id) {
    if (cliSelected.has(id)) cliSelected.delete(id); else cliSelected.add(id);
    renderClients();
  }
  function updateCliSelectBar() {
    const bar = $('#cli-select-bar');
    bar.classList.toggle('hidden', !cliSelectMode);
    document.body.classList.toggle('cli-selecting', cliSelectMode);
    $('#cli-select-count').textContent = `已选 ${cliSelected.size} 个`;
    $('#cli-delete').disabled = cliSelected.size === 0;
    $('#cli-select-toggle').classList.toggle('primary-icon', cliSelectMode);
  }
  $('#cli-delete').onclick = () => {
    if (!cliSelected.size) return;
    if (!confirm(`确定删除选中的 ${cliSelected.size} 个档案？不可恢复`)) return;
    DB.clients = DB.clients.filter(c => !cliSelected.has(c.id));
    saveDB();
    cliSelectMode = false; cliSelected.clear();
    $('#cli-select-toggle').classList.remove('primary-icon');
    renderClients(); toast('已删除');
  };
  $('#cli-select-toggle').onclick = () => {
    cliSelectMode = !cliSelectMode;
    cliSelected.clear();
    $('#cli-select-toggle').classList.toggle('primary-icon', cliSelectMode);
    renderClients();
  };
  // 点击空白处退出选择模式
  $('#cli-search').oninput = () => { if (cliSelectMode) { cliSelectMode = false; cliSelected.clear(); $('#cli-select-toggle').classList.remove('primary-icon'); } renderClients(); };

  function renderClients() {
    let changed=false;for(const c of DB.clients){const before=c.survey?.dimensionProjectId,old=DB.projects.find(p=>p.id===before),name=old?.name;const p=ensureSurveyProject(c);if(before!==p.id||name!==p.name)changed=true;}if(changed)saveDB();
    const grid = $('#client-grid');
    const empty = $('#clients-empty');
    const kw = $('#cli-search').value.trim().toLowerCase();
    let list = DB.clients;
    if (kw) list = list.filter(c => (c.name || '').toLowerCase().includes(kw));
    // 防御性清理：移除任何残留的拖拽孤儿卡片
    $$('.pcard.dragging, .ccard.dragging').forEach(x => x.remove());
    grid.innerHTML = '';
    if (list.length === 0) { empty.classList.remove('hidden'); }
    else { empty.classList.add('hidden'); }

    list.forEach(c => {
      ensureFiles(c);
      const card = document.createElement('div');
      card.className = 'ccard';
      card.dataset.id = c.id;
      const fileCnt = FILE_CATS.reduce((s, cat) => s + (c.files[cat] || []).length, 0);
      const itemCnt = (c.inventory || []).reduce((s, r) => s + (r.items || []).length, 0);
      card.innerHTML = `
        <div class="thumb empty">${HAND_ICONS.folder}</div>
        <div class="ccard-info"><div class="t">${esc(c.name)}</div><button class="rename-ic" data-act="rename-cli" title="重命名">✎</button><div class="s">${fileCnt} 文件 · ${itemCnt} 物品</div></div>
        ${cliSelectMode ? `<div class="select-ring ${cliSelected.has(c.id) ? 'on' : ''}">${cliSelected.has(c.id) ? '✓' : ''}</div>` : ''}
      `;
      card.onclick = () => {
        if (cliSelectMode) { toggleCliSelect(c.id); }
        else openClient(c.id);
      };
      $$('.rename-ic', card).forEach(b => b.onclick = e => { e.stopPropagation(); renameClient(c); });
      // 长按拖拽排序（选择模式下也可拖拽调整顺序）；普通点击仍由 card.onclick 处理
      bindGridDrag(card, c.id, {
        allowDragInSelect: true,
        reorderFn: (order) => {
          const map = new Map(DB.clients.map(x => [x.id, x]));
          const others = DB.clients.filter(x => !order.includes(x.id));
          DB.clients = order.map(id => map.get(id)).filter(Boolean).concat(others);
          saveDB(); renderClients();
        }
      });
      grid.appendChild(card);
    });
    document.body.classList.toggle('cli-selecting', cliSelectMode);
    updateCliSelectBar();
  }
  // cli-search oninput 已在上方定义

  $('#cli-new').onclick = () => {
    modal('新建档案', `<div class="form-group"><label>档案名称</label><input id="nc-name" placeholder="如：张先生家" autofocus></div>`,
      `<button class="btn-secondary" id="nc-cancel">取消</button><button class="btn-primary" id="nc-ok">创建</button>`);
    setTimeout(() => $('#nc-name').focus(), 100);
    $('#nc-cancel').onclick = closeModal;
    $('#nc-ok').onclick = () => {
      const name = $('#nc-name').value.trim();
      if (!name) { toast('请输入名称'); return; }
      DB.clients.unshift({
        id: uid(), name, createdAt: new Date().toISOString(),
        reqs: '',
        inventory: [
          { name: '玄关', items: [] }, { name: '客厅', items: [] }, { name: '餐厅', items: [] },
          { name: '厨房', items: [] }, { name: '阳台', items: [] }, { name: '主卧', items: [] },
          { name: '次卧', items: [] }, { name: '卫生间', items: [] }
        ],
        files: { dims: [], plans: [], maps: [], images: [] }
      });
      ensureSurveyProject(DB.clients[0]);saveDB();closeModal();renderClients();openClient(DB.clients[0].id);
    };
  };

  // 档案详情
  let activeClientId = null, activeTab = 'reqs';
  function ensureFiles(c) {
    if (!c.files) {
      c.files = { dims: [], plans: [], maps: [], images: [] };
      if (c.dims && c.dims.length) { c.files.dims = c.dims; delete c.dims; }
    }
    if (!c.files.dims) c.files.dims = [];
    if (!c.files.plans) c.files.plans = [];
    if (!c.files.maps) c.files.maps = [];
    if (!c.files.images) c.files.images = [];
    return c.files;
  }
  function openClient(id) {
    activeClientId = id;
    activeTab = 'reqs';
    const c = DB.clients.find(x => x.id === id);
    ensureFiles(c);
    $('#cd-title').textContent = '预采需求单';
    showPage('page-client-detail');
    $$('.detail-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === 'reqs'));
    $$('.detail-section').forEach(s => s.classList.toggle('active', s.id === 'tab-reqs'));
    window.WooliSurvey.open({client:c,save:saveDB,onName:name=>{const label=document.querySelector('#survey-form .survey-dim-link>span');if(label)label.textContent=name;},startDimensions:startSurveyDimensions,syncDimensions:syncSurveyDimensions,previewFile,downloadFile});
  }
  // Archive-owned integration: existing annotation UI and export commands are unchanged.
  const surveyPdfJobs=new Map();
  function ensureSurveyProject(c){
    const survey=window.WooliSurveyCore.ensure(c);
    let project=DB.projects.find(p=>p.id===survey.dimensionProjectId);
    if(!project){project={id:uid(),name:c.name,createdAt:new Date().toISOString(),images:[],surveyClientId:c.id};DB.projects.unshift(project);survey.dimensionProjectId=project.id;}
    if(project.surveyClientId===c.id)project.name=c.name;return project;
  }
  function startSurveyDimensions(c){const project=ensureSurveyProject(c);saveDB();openProject(project.id);}
  async function syncSurveyDimensions(c){
    const survey=window.WooliSurveyCore.ensure(c),project=DB.projects.find(p=>p.id===survey.dimensionProjectId);
    if(!project?.images?.length)return;
    const raw=JSON.stringify(project.images);let hash=2166136261;for(let i=0;i<raw.length;i++)hash=Math.imul(hash^raw.charCodeAt(i),16777619);const signature=raw.length+':'+(hash>>>0);
    const files=ensureFiles(c).dims;
    const existing=files.find(f=>f.surveyProjectId===project.id);
    if(existing?.surveySignature===signature){const name=(c.name||project.name)+'-尺寸.pdf';if(existing.name!==name){existing.name=name;await saveDB();}return;}
    if(surveyPdfJobs.has(c.id)){await surveyPdfJobs.get(c.id);return syncSurveyDimensions(c);}
    const job=(async()=>{
      const dataUrl=await buildPdfBlob(project.images,{output:'dataurlstring'});
      const file={id:existing?.id||uid(),name:(c.name||project.name)+'-尺寸.pdf',isPdf:true,dataUrl,surveyProjectId:project.id,surveySignature:signature};
      const idx=files.findIndex(f=>f.surveyProjectId===project.id);if(idx>=0)files[idx]=file;else files.push(file);
      await saveDB();
    })();surveyPdfJobs.set(c.id,job);try{await job;}finally{surveyPdfJobs.delete(c.id);}
  }
  $$('.detail-tab').forEach(t => t.onclick = () => {
    activeTab = t.dataset.tab;
    $$('.detail-tab').forEach(x => x.classList.remove('active'));
    t.classList.add('active');
    $$('.detail-section').forEach(s => s.classList.remove('active'));
    $('#tab-' + activeTab).classList.add('active');
    const c = DB.clients.find(x => x.id === activeClientId);
    if (activeTab === 'items') renderItems(c);
    if (activeTab === 'files') renderFiles(c);
  });

  // ── 要求记录（多行文本）──
  // 阿拉伯数字 → 中文（用于「第一条/第二条…」）
  const CN_NUM = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  function cnNum(n) {
    if (n <= 10) return n === 10 ? '十' : CN_NUM[n];
    if (n < 20) return '十' + CN_NUM[n - 10];
    if (n < 100) return CN_NUM[Math.floor(n / 10)] + '十' + (n % 10 ? CN_NUM[n % 10] : '');
    return '' + n;
  }
  function renderReqs(c) {
    // 统一为「条目数组」：每条可含多行，按 1. 2. 3. 排列
    if (!Array.isArray(c.reqs)) {
      if (typeof c.reqs === 'string') c.reqs = c.reqs.split('\n').map(s => s.trim()).filter(Boolean);
      else c.reqs = [];
    }
    const ta = $('#req-textarea');
    const prev = $('#req-preview');
    function renderReqPreview() {
      if (!c.reqs.length) { prev.classList.add('hidden'); prev.innerHTML = ''; return; }
      prev.classList.remove('hidden');
      prev.innerHTML = c.reqs.map((r, i) => `<div class="req-line"><span class="rn">${i + 1}</span><span class="rt" data-i="${i}">${esc(r).replace(/\n/g, '<br>')}</span><button class="req-del" data-i="${i}" title="删除">×</button></div>`).join('');
      $$('.req-del', prev).forEach(b => b.onclick = () => { c.reqs.splice(+b.dataset.i, 1); saveDB(); renderReqPreview(); });
      $$('.rt', prev).forEach(span => {
        span.ondblclick = () => {
          const idx = +span.dataset.i;
          modal('编辑要求', `<div class="form-group"><textarea id="req-edit-ta" rows="5">${esc(c.reqs[idx])}</textarea></div>`, `<button class="btn-primary" id="req-edit-save">保存</button><button class="btn-secondary" id="req-edit-cancel">取消</button>`);
          $('#req-edit-save').onclick = () => {
            const v = $('#req-edit-ta').value.trim();
            if (!v) { toast('要求内容不能为空'); return; }
            c.reqs[idx] = v;
            saveDB(); renderReqPreview(); closeModal(); toast('已更新');
          };
          $('#req-edit-cancel').onclick = closeModal;
        };
      });
    }
    if (ta) {
      ta.value = '';                 // 文本框作为草稿区，每次打开清空
      ta.oninput = () => {};
    }
    // 确认按钮：把草稿作为「一条要求」添加
    $('#req-add').onclick = () => {
      if (!ta) return;
      const v = ta.value.trim();
      if (!v) { toast('请先在文本框写好要求'); return; }
      c.reqs.push(v);
      saveDB(); ta.value = ''; renderReqPreview(); toast('已添加一条要求');
    };
    // 复制全部（小按钮，放在语音旁）
    $('#req-copy').onclick = () => {
      if (!c.reqs.length) { toast('暂无要求'); return; }
      copyToClipboard(c.reqs.map((r, i) => `${i + 1}. ${r}`).join('\n'));
    };
    renderReqPreview();
  }

  // 要求记录语音：填入草稿文本框，说完后点「添加为一条要求」确认
  $('#cd-reqs-voice').onclick = () => {
    const ta = $('#req-textarea');
    if (!ta) return;
    voiceFillInto({
      key: 'cd-reqs',
      el: ta,
      btn: $('#cd-reqs-voice'),
      status: $('#cd-reqs-status'),
      append: true, sep: '',
      continuous: false,
      statusIdle: '点击语音输入（说完后点“添加为一条要求”）',
      onFinal: txt => toast('已填入，点“添加为一条要求”生成一条')
    });
  };

  // ── 物品记录 ──
  function renderItems(c) {
    const wrap = $('#items-rooms');
    wrap.innerHTML = (c.inventory || []).map((room, ri) => `
      <div class="room-block" data-ri="${ri}">
        <div class="room-head">
          <div><span class="rn">${esc(room.name)}</span><span class="cnt">${(room.items || []).length} 件</span></div>
          <button class="room-add-item" data-ri="${ri}">＋</button>
        </div>
        <div class="room-body">${(room.items || []).map((it, ii) => itemRow(it, ri, ii)).join('') || '<div style="padding:12px;color:var(--text-3);font-size:13px;">暂无物品</div>'}</div>
      </div>
    `).join('');
    $$('.room-add-item', wrap).forEach(b => b.onclick = () => {
      const ri = +b.dataset.ri;
      c.inventory[ri].items.push({ name: '', qty: 1, note: '' });
      saveDB(); renderItems(c);
      setTimeout(() => { const rows = $$('.irow', wrap); const r = rows[rows.length - 1]; r && r.querySelector('input').focus(); }, 50);
    });
    $$('.irow', wrap).forEach(row => {
      const ri = +row.dataset.ri, ii = +row.dataset.ii;
      const inp = $$('.irow input', row);
      inp[0].oninput = e => { c.inventory[ri].items[ii].name = e.target.value; saveDB(); };
      inp[1].oninput = e => { c.inventory[ri].items[ii].qty = e.target.value; saveDB(); };
      inp[2].oninput = e => { c.inventory[ri].items[ii].note = e.target.value; saveDB(); };
      $('.vi', row).onclick = () => voiceItem(ri, ii);
      $('.di', row).onclick = () => {
        if (!confirm('确定删除该物品？')) return;
        c.inventory[ri].items.splice(ii, 1); saveDB(); renderItems(c);
      };
      // 长按删除（替代左滑）
      addLongPress(row, () => {
        haptic();
        if (confirm('确定删除该物品？')) { c.inventory[ri].items.splice(ii, 1); saveDB(); renderItems(c); }
      });
    });
  }
  function itemRow(it, ri, ii) {
    return `<div class="irow" data-ri="${ri}" data-ii="${ii}">
      <input placeholder="物品名称" value="${esc(it.name || '')}">
      <input type="number" placeholder="数量" value="${esc(it.qty ?? 1)}">
      <input placeholder="备注" value="${esc(it.note || '')}">
      <button class="vi">🎤</button>
      <button class="di">×</button>
    </div>`;
  }
  $('#add-room').onclick = () => {
    const c = DB.clients.find(x => x.id === activeClientId);
    modal('自定义空间', `<div class="form-group"><label>空间名称</label><input id="ar-name" placeholder="如：书房" autofocus></div>`,
      `<button class="btn-secondary" id="ar-cancel">取消</button><button class="btn-primary" id="ar-ok">添加</button>`);
    setTimeout(() => $('#ar-name').focus(), 100);
    $('#ar-cancel').onclick = closeModal;
    $('#ar-ok').onclick = () => {
      const n = $('#ar-name').value.trim();
      if (n) { c.inventory.push({ name: n, items: [] }); saveDB(); }
      closeModal(); renderItems(c);
    };
  };
  function itemVoiceOptions(ri,ii){
    const client=DB.clients.find(c=>c.id===activeClientId);
    const item=client?.inventory[ri]?.items[ii];if(!item)return null;
    const el=document.createElement('textarea');el.value=item.name||'';
    return {key:'item-'+ri+'-'+ii,el,append:false,placeholder:'例如：衣架 20个',onFinal(text){
      const match=text.match(/(\d+)\s*[个件双瓶箱包柜套层格盒袋]?/);
      item.name=match?text.replace(match[0],'').replace(/[，。、]/g,'').trim():text;
      if(match)item.qty=parseInt(match[1]);saveDB();renderItems(client);toast('已填入物品');
    }};
  }
  function voiceItem(ri,ii){const opts=itemVoiceOptions(ri,ii);if(opts)voiceFillInto(opts);}
  function quickItemVoiceOptions(){
    const client=DB.clients.find(c=>c.id===activeClientId);if(!client)return null;
    return {key:'items-quick',el:document.createElement('textarea'),btn:$('#items-voice-add'),status:$('#items-voice-status'),append:false,continuous:false,statusIdle:'说“玄关 鞋柜 2个”自动识别',placeholder:'例如：玄关 鞋柜 2个；客厅 收纳盒 3个',onFinal:text=>parseVoiceItems(client,text)};
  }
  $('#items-voice-add').onclick=()=>{const opts=quickItemVoiceOptions();if(opts)voiceFillInto(opts);};
  $('#items-keyboard-voice').onclick=()=>{const opts=quickItemVoiceOptions();if(opts)showKeyboardVoice(opts);};
  $('#reqs-keyboard-voice').onclick=()=>showKeyboardVoice({el:$('#req-textarea'),onFinal:()=>toast('已填入，点“添加为一条要求”保存')});

  function parseVoiceItems(c, text) {
    const rooms = c.inventory || [];
    const roomNames = rooms.map(r => r.name);
    let currentRoom = null;
    const parts = text.split(/[，,。；\n]/).map(s => s.trim()).filter(Boolean);
    let added = 0;
    parts.forEach(part => {
      let matchedRoom = null;
      for (const rn of roomNames) {
        if (part.includes(rn)) { matchedRoom = rooms.find(r => r.name === rn); break; }
      }
      if (matchedRoom) { currentRoom = matchedRoom; part = part.replace(matchedRoom.name, '').trim(); }
      if (!currentRoom && rooms.length) currentRoom = rooms[0];
      if (!currentRoom || !part) return;
      const m = part.match(/(\d+)\s*[个件双瓶箱包柜套层格盒袋]?/);
      let name = part, qty = 1;
      if (m) { qty = parseInt(m[1]); name = part.replace(m[0], '').replace(/[，。、\s]/g, '').trim(); }
      if (name) { currentRoom.items.push({ name, qty, note: '' }); added++; }
    });
    if (added) { saveDB(); renderItems(c); toast(`已添加 ${added} 项`); }
  }

  // 物品记录导出
  function getInventoryRows(c) {
    const rows = [];
    (c.inventory || []).forEach(room => {
      (room.items || []).forEach(it => {
        rows.push({ 空间: room.name, 物品名称: it.name, 数量: it.qty, 备注: it.note });
      });
    });
    return rows;
  }
  $('#items-export-excel').onclick = () => {
    const c = DB.clients.find(x => x.id === activeClientId);
    if (!c) return;
    const rows = getInventoryRows(c);
    if (!rows.length) { toast('暂无物品可导出'); return; }
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '物品记录');
    const blob = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([blob], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    a.download = `${c.name || '客户'}_物品记录.xlsx`;
    a.click();
    toast('已导出 Excel');
  };
  $('#items-export-pdf').onclick = async () => {
    const c = DB.clients.find(x => x.id === activeClientId);
    if (!c) return;
    const rows = getInventoryRows(c);
    if (!rows.length) { toast('暂无物品可导出'); return; }
    const fileName = await requestPdfName(c.name || '客户');
    if (!fileName) return;
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    doc.setFontSize(16); doc.text(`${c.name || '客户'} 物品记录`, 14, 18);
    let y = 28;
    doc.setFontSize(10); doc.setTextColor(100);
    doc.text('空间', 14, y); doc.text('物品', 50, y); doc.text('数量', 120, y); doc.text('备注', 140, y);
    doc.setDrawColor(220); doc.line(14, y + 2, 196, y + 2);
    y += 10;
    doc.setTextColor(0);
    rows.forEach(r => {
      if (y > 280) { doc.addPage(); y = 18; }
      doc.text(String(r.空间), 14, y);
      doc.text(String(r.物品名称), 50, y);
      doc.text(String(r.数量), 120, y);
      doc.text(String(r.备注 || ''), 140, y);
      y += 7;
    });
    doc.save(fileName);
    toast('已导出 PDF');
  };

  // ── 相关文件(4模块: 尺寸/方案/地图/图片) ──
  let fileUploadCat = 'dims';

  function renderFiles(c) {
    const files = ensureFiles(c);
    FILE_CATS.forEach(cat => {
      const grid = $('#files-grid-' + cat);
      if (!grid) return;
      const items = files[cat] || [];
      if (!items.length) { grid.innerHTML = ''; return; }
      grid.innerHTML = items.map((f, i) => {
        const isPdf = f.isPdf || (f.dataUrl && f.dataUrl.startsWith('data:application/pdf'));
        return `<div class="file-thumb" data-cat="${cat}" data-idx="${i}">
          ${isPdf ? '<div class="pdf-cover"><span class="pdf-badge">PDF</span><span class="pdf-sub">双击可预览 / 保存</span></div>' : `<img src="${f.dataUrl}" alt="${esc(f.name||'')}">`}
          <div class="fn">${esc(f.name || CAT_LABELS[cat] + (i+1))}</div>
          <button class="fdel" data-cat="${cat}" data-idx="${i}">×</button>
        </div>`;
      }).join('');
    });
    $$('.fdel', $('#tab-files')).forEach(b => b.onclick = e => {
      e.stopPropagation();
      const cat = b.dataset.cat, idx = +b.dataset.idx;
      files[cat].splice(idx, 1); saveDB(); renderFiles(c);
    });
    $$('.file-thumb', $('#tab-files')).forEach(t => {
      const cat = t.dataset.cat, idx = +t.dataset.idx;
      const f = files[cat][idx];
      // 双击预览（移动端双指轻点两次 / 桌面双击）
      t.ondblclick = () => previewFile(f);
    });
  }
  function previewFile(f) {
    const isPdf = f.isPdf || (f.dataUrl && f.dataUrl.startsWith('data:application/pdf'));
    if (isPdf) {
      // 转成 Blob URL 再用 iframe 预览，比 data: 直挂更稳定（移动端/微信内置浏览器常拦截 data: PDF）
      dataUrlToBlobUrl(f.dataUrl).then(url => {
        modal('预览 PDF', `<iframe src="${url}" style="width:100%;height:72vh;border:0;border-radius:10px;background:#fff;"></iframe>`,
          `<button class="btn-secondary" id="pv-dl">下载</button><button class="btn-primary" id="pv-close">关闭</button>`);
        $('#pv-close').onclick = () => { closeModal(); URL.revokeObjectURL(url); };
        $('#pv-dl').onclick = () => { closeModal(); downloadFile(f); URL.revokeObjectURL(url); };
      }).catch(() => {
        // 兜底：直接给下载/分享
        modal('预览 PDF', `<p style="padding:16px 0;text-align:center;color:var(--text-2)">当前环境无法直接预览此 PDF，可点击下方按钮下载或分享。</p>`,
          `<button class="btn-secondary" id="pv-dl">下载</button><button class="btn-primary" id="pv-close">关闭</button>`);
        $('#pv-close').onclick = closeModal;
        $('#pv-dl').onclick = () => { closeModal(); downloadFile(f); };
      });
    } else {
      modal('预览', `<img src="${f.dataUrl}" style="width:100%;border-radius:12px;">`,
        `<button class="btn-secondary" id="pv-copy">复制图片</button><button class="btn-secondary" id="pv-dl">下载</button><button class="btn-primary" id="pv-close">关闭</button>`);
      $('#pv-close').onclick = closeModal;
      $('#pv-dl').onclick = () => { closeModal(); downloadFile(f); };
      $('#pv-copy').onclick = () => copyImageToClipboard(f.dataUrl);
    }
  }
  function dataUrlToBlobUrl(dataUrl) {
    return new Promise((res, rej) => {
      try {
        if (dataUrl.indexOf('data:') !== 0) { res(dataUrl); return; }
        const [head, b64] = dataUrl.split(',');
        const mime = (head.match(/:(.*?);/) || [, 'application/octet-stream'])[1];
        const bin = atob(b64);
        const len = bin.length;
        const arr = new Uint8Array(len);
        for (let i = 0; i < len; i++) arr[i] = bin.charCodeAt(i);
        const blob = new Blob([arr], { type: mime });
        res(URL.createObjectURL(blob));
      } catch (e) { rej(e); }
    });
  }
  function copyImageToClipboard(dataUrl) {
    const done = () => toast('已复制图片');
    const fail = () => toast('复制图片失败，请长按图片手动保存');
    if (navigator.clipboard && navigator.clipboard.write && window.isSecureContext) {
      try {
        const blob = dataURLToBlob(dataUrl);
        navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })]).then(done).catch(fail);
      } catch (e) { fail(); }
    } else { fail(); }
  }
  function downloadFile(f) {
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    if (isIOS) { shareFile(f); return; }   // iOS 锚点下载会被忽略，改用系统分享保存
    dataUrlToBlobUrl(f.dataUrl).then(url => {
      const a = document.createElement('a');
      a.href = url; a.download = f.name || '下载文件';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 6000);
      toast('已开始下载');
    }).catch(() => {
      const a = document.createElement('a'); a.href = f.dataUrl; a.download = f.name || '下载文件'; a.click(); toast('已开始下载');
    });
  }
  // 系统分享：调起系统面板（iOS「存储到照片 / 保存到文件」、安卓存图库、AirDrop 等）；
  // 原生 App 用 Capacitor Share，网页用 navigator.share，失败回退下载。
  async function shareFile(f) {
    const blob = dataURLToBlob(f.dataUrl);
    const ext = f.isPdf ? 'pdf' : ((f.name && f.name.split('.').pop()) || 'png');
    const filename = (f.name && f.name.indexOf('.') > 0) ? f.name : ((f.name || '收纳师文件') + '.' + ext);
    const r = await nativeShare(blob, filename, blob.type);
    if (r === 'cancelled') return;
    if (r === 'downloaded') toast('已开始下载');
  }

  $$('.files-upload-btn').forEach(b => b.onclick = () => {
    fileUploadCat = b.dataset.cat;
    $('#cd-file-upload').click();
  });
  $('#cd-file-upload').onchange = e => {
    const c = DB.clients.find(x => x.id === activeClientId);
    const files = ensureFiles(c);
    const fileList = [...e.target.files];
    let done = 0;
    fileList.forEach(f => {
      const isPdf = f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');
      const r = new FileReader();
      r.onload = ev => {
        files[fileUploadCat].push({ id: uid(), dataUrl: ev.target.result, name: f.name, isPdf });
        done++;
        if (done === fileList.length) { saveDB(); renderFiles(c); toast(`已上传 ${fileList.length} 个文件`); e.target.value = ''; }
      };
      r.readAsDataURL(f);
    });
  };

  $('#cd-import-from-project').onclick = () => {
    if (!DB.projects.length) { toast('请先在尺寸标注页创建项目'); return; }
    const items = [];
    DB.projects.forEach(p => {
      (p.images || []).forEach(img => {
        items.push({ pid: p.id, imgId: img.id, dataUrl: img.dataUrl, projName: p.name, imgName: img.name });
      });
    });
    if (!items.length) { picker('选择图片', '<div class="picker-empty">项目中还没有图片</div>'); return; }
    const body = items.map(it => `
      <div class="picker-item" data-pid="${it.pid}" data-iid="${it.imgId}">
        <div class="pi-thumb" style="background-image:url('${it.dataUrl}')"></div>
        <div><div style="font-weight:600;">${esc(it.imgName || '图片')}</div><div style="font-size:12px;color:var(--text-2);">${esc(it.projName)}</div></div>
      </div>
    `).join('');
    picker('导入到「尺寸」模块', body);
    $$('.picker-item').forEach(el => el.onclick = () => {
      const pid = el.dataset.pid, iid = el.dataset.iid;
      const p = DB.projects.find(x => x.id === pid);
      const img = p.images.find(i => i.id === iid);
      const c = DB.clients.find(x => x.id === activeClientId);
      const files = ensureFiles(c);
      toast('正在生成带标注图片...', 2000);
      renderAnnotatedImageAsync(img).then(annotated => {
        files.dims.push({ id: uid(), dataUrl: annotated || img.dataUrl, name: p.name, isPdf: false });
        saveDB(); closePicker(); renderFiles(c); toast('已导入尺寸（含标注）');
      });
    });
  };

  // 导出档案PDF
  $('#cd-menu').onclick = async () => {
    const c = DB.clients.find(x => x.id === activeClientId);
    if (!c) return;
    modal('档案操作', `
      <button class="list-btn" id="dm-pdf">导出完整档案PDF</button>
      <button class="list-btn" id="dm-excel">物品清单导出Excel</button>
      <button class="list-btn" id="dm-rename" style="color:var(--primary-dark)">重命名档案</button>
      <button class="list-btn" id="dm-del" style="color:var(--danger)">删除档案</button>
    `, '');
    $('#dm-pdf').onclick = () => { closeModal(); exportClientPdf(c); };
    $('#dm-excel').onclick = () => { closeModal(); exportInventoryExcel(c); };
    $('#dm-rename').onclick = () => { closeModal(); renameClient(c); };
    $('#dm-del').onclick = () => { closeModal(); if (confirm('确定删除该档案？不可恢复')) { DB.clients = DB.clients.filter(x => x.id !== activeClientId); saveDB(); showPage('page-clients'); renderClients(); toast('已删除'); } };
  };
  function renameClient(c) {
    modal('重命名', `<div class="form-group"><label>档案名称</label><input id="rc-name" value="${esc(c.name)}"></div>`,
      `<button class="btn-secondary" id="rc-cancel">取消</button><button class="btn-primary" id="rc-ok">保存</button>`);
    $('#rc-cancel').onclick = closeModal;
    $('#rc-ok').onclick = () => { const v = $('#rc-name').value.trim(); if (v) { c.name = v; saveDB(); $('#cd-title').textContent = v; renderClients(); } closeModal(); };
  }
  async function exportClientPdf(c) {
    toast('正在生成PDF...', 3000);
    try {
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF('p', 'mm', 'a4');
      let y = 16;
      pdf.setFontSize(18); pdf.setTextColor(30); pdf.text(c.name + ' - 客户档案', 14, y); y += 10;
      pdf.setFontSize(11); pdf.setTextColor(100);
      pdf.text(`创建时间：${new Date(c.createdAt).toLocaleDateString('zh-CN')}`, 14, y); y += 8;
      if (c.reqs && (Array.isArray(c.reqs) ? c.reqs.length : c.reqs)) {
        pdf.setFontSize(14); pdf.setTextColor(30); pdf.text('【要求记录】', 14, y); y += 8;
        pdf.setFontSize(11); pdf.setTextColor(80);
        const reqLines = Array.isArray(c.reqs) ? c.reqs.map((r, i) => `${i + 1}. ${r.replace(/\n/g, ' / ')}`) : String(c.reqs).split('\n').filter(Boolean);
        reqLines.forEach(l => {
          const lines = pdf.splitTextToSize(l, 180);
          lines.forEach(ll => { if (y > 280) { pdf.addPage(); y = 16; } pdf.text(ll, 14, y); y += 6; });
        });
        y += 4;
      }
      const clientEvents = (DB.events || []).filter(e => e.clientId === c.id).sort((a, b) => (a.date + 'T' + (a.time || '')).localeCompare(b.date + 'T' + (b.time || '')));
      if (clientEvents.length) {
        if (y > 250) { pdf.addPage(); y = 16; }
        pdf.setFontSize(14); pdf.setTextColor(30); pdf.text('【相关日程】', 14, y); y += 8;
        pdf.setFontSize(10); pdf.setTextColor(80);
        clientEvents.forEach(e => {
          const line = `${e.date || ''} ${e.time || ''}  ${e.title || ''}  ${e.location || ''}`;
          pdf.text(line, 14, y); y += 6;
        });
        y += 4;
      }
      if ((c.inventory || []).some(r => r.items.length)) {
        if (y > 250) { pdf.addPage(); y = 16; }
        pdf.setFontSize(14); pdf.setTextColor(30); pdf.text('【物品清单】', 14, y); y += 8;
        c.inventory.forEach(r => {
          if (y > 270) { pdf.addPage(); y = 16; }
          pdf.setFontSize(12); pdf.setTextColor(123, 63, 35); pdf.text(`■ ${r.name}`, 14, y); y += 6;
          pdf.setFontSize(10); pdf.setTextColor(80);
          r.items.forEach(it => { pdf.text(`  ${it.name || ''} × ${it.qty || 1}  ${it.note || ''}`, 18, y); y += 5; });
        });
        y += 4;
      }
      ensureFiles(c);
      const allFiles = FILE_CATS.map(cat => ({ cat, label: CAT_LABELS[cat], items: c.files[cat] || [] })).filter(g => g.items.length);
      if (allFiles.length) {
        for (const g of allFiles) {
          pdf.addPage();
          pdf.setFontSize(14); pdf.setTextColor(30); pdf.text(`【${g.label}】`, 14, 16);
          let py = 26;
          for (const f of g.items) {
            if (f.isPdf || (f.dataUrl && f.dataUrl.startsWith('data:application/pdf'))) {
              pdf.setFontSize(11); pdf.setTextColor(80); pdf.text(`PDF: ${f.name || ''}`, 14, py); py += 8; continue;
            }
            if (py > 220) { pdf.addPage(); py = 16; }
            await new Promise(res => {
              const img = new Image();
              img.onload = () => {
                const maxW = 180, maxH = 160;
                let w = maxW, h = maxW * (img.height / img.width);
                if (h > maxH) { h = maxH; w = maxH * (img.width / img.height); }
                pdf.addImage(f.dataUrl, 'PNG', (210 - w) / 2, py, w, h);
                py += h + 10; res();
              };
              img.onerror = () => res();
              img.src = f.dataUrl;
            });
          }
        }
      }
      pdf.save(`${c.name}_档案.pdf`); toast('导出成功');
    } catch (e) { toast('导出失败'); console.error(e); }
  }
  function exportInventoryExcel(c) {
    const rows = [];
    (c.inventory || []).forEach(r => {
      if (!(r.items || []).length) rows.push({ 空间: r.name, 物品名称: '', 数量: '', 备注: '(空)' });
      r.items.forEach(it => rows.push({ 空间: r.name, 物品名称: it.name || '', 数量: it.qty || '', 备注: it.note || '' }));
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '物品清单');
    XLSX.writeFile(wb, `${c.name}_物品清单.xlsx`);
    toast('Excel已导出');
  }

  // ════════════════════════════════════════
  // 【3】日程日历
  // ════════════════════════════════════════
  let calDate = new Date();
  function renderCalendar() {
    const y = calDate.getFullYear(), m = calDate.getMonth();
    $('#cal-title').textContent = `${y}年${m + 1}月`;
    const first = new Date(y, m, 1).getDay();
    const days = new Date(y, m + 1, 0).getDate();
    const grid = $('#calendar-grid'); grid.innerHTML = '';
    const prevDays = new Date(y, m, 0).getDate();
    for (let i = first - 1; i >= 0; i--) { const d = document.createElement('div'); d.className = 'cal-day other'; d.textContent = prevDays - i; grid.appendChild(d); }
    const todayStr = new Date().toISOString().slice(0, 10);
    for (let d = 1; d <= days; d++) {
      const el = document.createElement('div'); el.className = 'cal-day'; el.textContent = d;
      const ds = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (ds === todayStr) el.classList.add('today');
      const dayEvents = DB.events.filter(e => e.date === ds);
      if (dayEvents.length) {
        el.classList.add('has-event');
        const bars = document.createElement('div');
        bars.className = 'cal-bars';
        const n = Math.min(dayEvents.length, 4);
        for (let bi = 0; bi < n; bi++) {
          const bar = document.createElement('span');
          bar.className = 'cal-bar';
          bars.appendChild(bar);
        }
        el.appendChild(bars);
      }
      el.onclick = () => showDayEvents(ds);
      grid.appendChild(el);
    }
    const total = first + days;
    for (let i = 0; i < (42 - total); i++) { const d = document.createElement('div'); d.className = 'cal-day other'; d.textContent = i + 1; grid.appendChild(d); }
    showDayEvents(todayStr);
  }
  $('#cal-prev').onclick = () => { calDate.setMonth(calDate.getMonth() - 1); renderCalendar(); };
  $('#cal-next').onclick = () => { calDate.setMonth(calDate.getMonth() + 1); renderCalendar(); };
  $('#cal-title').onclick = () => {
    const curY = calDate.getFullYear(), curM = calDate.getMonth() + 1;
    const minY = 2020, maxY = 2040;
    const yearOpts = Array.from({ length: maxY - minY + 1 }, (_, i) => minY + i)
      .map(y => `<option value="${y}" ${y === curY ? 'selected' : ''}>${y}年</option>`).join('');
    const monthOpts = Array.from({ length: 12 }, (_, i) => i + 1)
      .map(m => `<option value="${m}" ${m === curM ? 'selected' : ''}>${m}月</option>`).join('');
    modal('选择年月', `
      <div class="form-row" style="display:flex;gap:12px;">
        <div class="form-group" style="flex:1;"><label>年份</label><select id="cal-sel-year">${yearOpts}</select></div>
        <div class="form-group" style="flex:1;"><label>月份</label><select id="cal-sel-month">${monthOpts}</select></div>
      </div>
    `, `<button class="btn-secondary" id="cal-sel-cancel">取消</button><button class="btn-primary" id="cal-sel-ok">确定</button>`);
    $('#cal-sel-cancel').onclick = closeModal;
    $('#cal-sel-ok').onclick = () => {
      calDate = new Date(+$('#cal-sel-year').value, +$('#cal-sel-month').value - 1, 1);
      closeModal();
      renderCalendar();
    };
  };
  function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(() => toast('已复制信息')).catch(() => fallbackCopy(text));
    } else { fallbackCopy(text); }
  }
  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; ta.style.top = '0';
    document.body.appendChild(ta); ta.focus(); ta.select();
    try { document.execCommand('copy'); toast('已复制信息'); } catch (e) { toast('复制失败，请手动选择'); }
    document.body.removeChild(ta);
  }
  function copyEventText(ev) {
    const members = (ev.members || '').trim().split(/\n+/).filter(Boolean).join('、');
    const text = `标题：${ev.title}\n时间：${ev.date} ${ev.time || ''}\n地点：${ev.location || ''}\n人员：带队 ${ev.leader || '无'}；成员 ${members || '无'}\n备注：${ev.note || ''}`;
    copyToClipboard(text);
  }
  function parseEventText(text) {
    const res = { title: '', date: '', time: '', reminder: '0', location: '', leader: '', note: '', members: '' };
    const t = (text || '').replace(/\s+/g, ' ').trim();
    if (!t) return res;
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const fmtDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    let m, gotDate = false;
    const dayMap = { '今天': 0, '今日': 0, '明天': 1, '明日': 1, '后天': 2, '大后天': 3 };
    for (const k in dayMap) { if (t.indexOf(k) >= 0) { const d = new Date(now); d.setDate(d.getDate() + dayMap[k]); res.date = fmtDate(d); gotDate = true; break; } }
    if (!gotDate && (m = t.match(/(周|星期|礼拜)([一二三四五六日天])/))) {
      const wmap = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '日': 0, '天': 0 };
      const target = wmap[m[2]]; const d = new Date(now); let diff = (target - d.getDay() + 7) % 7; if (diff === 0) diff = 7;
      d.setDate(d.getDate() + diff); res.date = fmtDate(d); gotDate = true;
    }
    if (!gotDate && (m = t.match(/(\d{1,2})月(\d{1,2})[日号]/))) {
      const d = new Date(now.getFullYear(), +m[1] - 1, +m[2]); if (d < now) d.setFullYear(d.getFullYear() + 1); res.date = fmtDate(d); gotDate = true;
    }
    if (!gotDate && (m = t.match(/(\d{1,2})[日号](?!\d)/))) {
      const d = new Date(now.getFullYear(), now.getMonth(), +m[1]); if (d < now) d.setMonth(d.getMonth() + 1); res.date = fmtDate(d); gotDate = true;
    }
    if ((m = t.match(/(上午|早上|早晨|凌晨)\s*(\d{1,2})(?:\s*[点时]\s*)?(\d{1,2})?/))) {
      res.time = `${pad(+m[2] % 12)}:${pad(m[3] ? +m[3] : 0)}`;
    } else if ((m = t.match(/(下午|晚上|傍晚|夜里)\s*(\d{1,2})(?:\s*[点时]\s*)?(\d{1,2})?/))) {
      res.time = `${pad((+m[2] % 12) + 12)}:${pad(m[3] ? +m[3] : 0)}`;
    } else if ((m = t.match(/(\d{1,2}):(\d{2})/))) {
      res.time = `${pad(+m[1])}:${m[2]}`;
    } else if ((m = t.match(/(\d{1,2})\s*点半/))) {
      res.time = `${pad(+m[1])}:30`;
    } else if ((m = t.match(/(\d{1,2})\s*点(?!\d)/))) {
      res.time = `${pad(+m[1] % 24)}:00`;
    }
    if ((m = t.match(/提前\s*(\d{1,3})\s*天/))) res.reminder = String(+m[1] * 1440);
    else if ((m = t.match(/提前\s*(\d{1,3})\s*小时/))) res.reminder = String(+m[1] * 60);
    else if ((m = t.match(/提前\s*(\d{1,3})\s*分钟/)) || (m = t.match(/提前\s*(\d{1,3})\s*分/))) res.reminder = String(+m[1]);
    else if (t.indexOf('不提醒') >= 0) res.reminder = '0';
    else if (t.indexOf('提醒') >= 0) res.reminder = '15';
    if ((m = t.match(/(?:地点|地址|位置)[是为:：]?\s*([^，。；;、提醒备注成员带队电话联系]{1,40})/))) res.location = m[1].trim();
    else if ((m = t.match(/去\s*([^，。；;、提醒备注成员带队电话联系位置地点]{1,30})/))) res.location = m[1].trim();
    if ((m = t.match(/带队[：:为]?\s*([^，。；;、提醒备注成员地点地址位置电话联系]{1,20})/))) res.leader = m[1].trim();
    else if ((m = t.match(/负责人[：:为]?\s*([^，。；;、提醒备注成员地点地址位置电话联系]{1,20})/))) res.leader = m[1].trim();
    if ((m = t.match(/(?:成员|参加人员|人员)[：:为]?\s*([^，。；;、提醒备注地点地址位置带队电话联系]{1,40})/))) res.members = m[1].replace(/[、，]/g, '\n').trim();
    const noteParts = [];
    if ((m = t.match(/备注[：:]?\s*([^，。；;]{1,60})/))) noteParts.push(m[1].trim());
    if ((m = t.match(/需要\s*([^，。；;]{1,60})/))) noteParts.push('需要' + m[1].trim());
    if ((m = t.match(/带\s*([^，。；;]{1,15}?)(工具|物料|设备|用品|东西)/))) noteParts.push('带' + m[1].trim() + m[2]);
    if (noteParts.length) res.note = noteParts.join('；');
    let tm2 = t.match(/^(.{1,30}?)(?=[，,。；;]|$|\s*(今天|明天|后天|大后天|周|星期|礼拜|\d{1,2}月|\d{1,2}[日号]|上午|下午|晚上|早上|地点|地址|位置|带队|负责人|提醒|备注|成员|去))/);
    if (!tm2) tm2 = t.match(/^([^，,。；;]{1,30}?)[，,。；;]/);
    if (tm2 && tm2[1].trim().length >= 2) res.title = tm2[1].trim().replace(/[，,。、\s]+$/, '');
    return res;
  }
  function applySmartEventText(raw) {
    const t = (raw || '').trim();
    if (!t) { toast('请先输入或说一句话'); return; }
    const p = parseEventText(t);
    if (p.date) $('#ev-date').value = p.date;
    if (p.time) $('#ev-time').value = p.time;
    if (p.reminder) $('#ev-reminder').value = p.reminder;
    if (p.location) $('#ev-location').value = p.location;
    if (p.leader) $('#ev-leader').value = p.leader;
    if (p.members) $('#ev-members').value = p.members;
    if (p.note) $('#ev-note').value = ($('#ev-note').value ? $('#ev-note').value + '\n' : '') + p.note;
    if (p.title && !$('#ev-title').value.trim()) $('#ev-title').value = p.title;
    const filled = [];
    if (p.date) filled.push('日期'); if (p.time) filled.push('时间');
    if (p.reminder && p.reminder !== '0') filled.push('提醒');
    if (p.location) filled.push('地点'); if (p.leader) filled.push('带队');
    if (p.note) filled.push('备注'); if (p.members) filled.push('成员');
    if (p.title) filled.push('标题');
    toast(filled.length ? ('已识别填入：' + filled.join('、')) : '未识别到关键信息，请手动填写');
  }
  function openEventForm(existing) {
    const ev = existing || {};
    const opts = '<option value="">不关联</option>' + DB.clients.map(c => `<option value="${c.id}" ${ev.clientId === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    const reminderOpts = [['0', '不提醒'], ['5', '提前 5 分钟'], ['15', '提前 15 分钟'], ['30', '提前 30 分钟'], ['60', '提前 1 小时'], ['1440', '提前 1 天']]
      .map(([v, t]) => `<option value="${v}" ${(+ev.reminder === +v) || (!existing && v === '15') ? 'selected' : ''}>${t}</option>`).join('');
    modal(existing ? '编辑日程' : '新建日程', `
      <div class="form-group"><label>🎤 一句话智能填写（自动识别日期/时间/提醒/地点/带队/备注）</label>
        <div class="input-voice">
          <textarea id="ev-smart" style="min-height:64px;" placeholder="例如：明天上午9点去客户家整理，地点在阳光小区3栋，带队张三，提前15分钟提醒，备注带工具"></textarea>
          <button type="button" class="voice-mini voice-mini-ta" id="ev-voice-smart">🎤</button>
        </div>
        <button class="btn-secondary" id="ev-parse" style="margin-top:8px;width:100%;">识别并自动填入 ↓</button>
      </div>
      <div class="form-group"><label>标题 *</label><input id="ev-title" value="${esc(ev.title || '')}" placeholder="上门整理" autofocus></div>
      <div class="form-group"><label>日期</label><input id="ev-date" type="date" value="${esc(ev.date || new Date().toISOString().slice(0, 10))}"></div>
      <div class="form-group"><label>时间</label><input id="ev-time" type="time" value="${esc(ev.time || '09:00')}"></div>
      <div class="form-group"><label>提醒</label><select id="ev-reminder">${reminderOpts}</select></div>
      <div class="form-group"><label>地点</label><input id="ev-location" value="${esc(ev.location || '')}" placeholder="客户地址"></div>
      <div class="form-group"><label>带队</label><input id="ev-leader" value="${esc(ev.leader || '')}" placeholder="带队负责人"></div>
      <div class="form-group"><label>成员（每行一人）</label><textarea id="ev-members" style="min-height:80px;">${esc(ev.members || '')}</textarea></div>
      <div class="form-group"><label>关联档案</label><select id="ev-client">${opts}</select></div>
      <div class="form-group"><label>备注</label><textarea id="ev-note" style="min-height:80px;">${esc(ev.note || '')}</textarea></div>
    `, `<button class="btn-secondary" id="ev-cancel">取消</button><button class="btn-primary" id="ev-ok">保存</button>`);
    $('#ev-cancel').onclick = closeModal;
    // 顶部智能文本框：语音输入 + 自动识别填入（标题/备注不再单独放语音按钮）
    $('#ev-voice-smart').onclick = () => {
      const smart = $('#ev-smart');
      voiceFillInto({
        key: 'ev-smart',
        el: smart, btn: $('#ev-voice-smart'),
        append: true, sep: '',
        statusIdle: '点击 🎤 说一句，自动填写',
        onFinal: txt => { applySmartEventText(txt); }
      });
    };
    $('#ev-parse').onclick = () => applySmartEventText($('#ev-smart').value);
    $('#ev-ok').onclick = () => {
      const title = $('#ev-title').value.trim();
      if (!title) { toast('请输入标题'); return; }
      const cid = $('#ev-client').value;
      const cl = DB.clients.find(c => c.id === cid);
      const data = {
        title, date: $('#ev-date').value, time: $('#ev-time').value, reminder: +$('#ev-reminder').value || 0,
        location: $('#ev-location').value.trim(), leader: $('#ev-leader').value.trim(), members: $('#ev-members').value.trim(),
        clientId: cid, clientName: cl ? cl.name : '', note: $('#ev-note').value.trim()
      };
      if (existing) { Object.assign(existing, data); }
      else { const ne = Object.assign({ id: uid() }, data); DB.events.push(ne); notifySchedule(ne); }
      saveDB(); closeModal(); renderCalendar(); toast('日程已保存');
    };
  }
  function openEventDetail(ev) {
    const rt = ev.reminder ? (ev.reminder >= 1440 ? `提前${ev.reminder / 1440}天` : `提前${ev.reminder}分钟`) : '不提醒';
    modal('日程详情', `
      <div class="detail-row"><span class="k">标题</span><span class="v">${esc(ev.title)}</span></div>
      <div class="detail-row"><span class="k">时间</span><span class="v">${esc(ev.date)} ${esc(ev.time || '')}（${rt}）</span></div>
      <div class="detail-row"><span class="k">地点</span><span class="v">${esc(ev.location || '')}</span></div>
      <div class="detail-row"><span class="k">带队</span><span class="v">${esc(ev.leader || '—')}</span></div>
      <div class="detail-row"><span class="k">成员</span><span class="v">${esc((ev.members || '').replace(/\n/g, '、') || '—')}</span></div>
      <div class="detail-row"><span class="k">备注</span><span class="v">${esc(ev.note || '—')}</span></div>
    `, `<button class="btn-secondary" id="ed-copy">复制信息</button><button class="btn-secondary" id="ed-edit">编辑</button><button class="btn-danger" id="ed-del">删除</button>`);
    $('#ed-copy').onclick = () => copyEventText(ev);
    $('#ed-edit').onclick = () => { closeModal(); openEventForm(ev); };
    $('#ed-del').onclick = () => {
      if (confirm('确定删除此日程？')) { DB.events = DB.events.filter(x => x.id !== ev.id); saveDB(); closeModal(); renderCalendar(); toast('已删除'); }
    };
  }
  function showDayEvents(ds) {
    const list = $('#event-list');
    const evs = DB.events.filter(e => e.date === ds).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
    if (!evs.length) { list.innerHTML = '<p style="color:var(--text-3);text-align:center;padding:24px;font-size:13px;">当日无日程</p>'; return; }
    list.innerHTML = evs.map(e => `
      <div class="event-item" data-id="${e.id}">
        <div class="et">${e.date} ${e.time || ''}${e.reminder ? ` · 🔔${e.reminder >= 1440 ? e.reminder / 1440 + '天' : e.reminder + '分钟'}前` : ''}</div>
        <div class="ei">${esc(e.title)}</div>
        <div class="el">${esc(e.location || '')}${e.clientName ? ' · ' + esc(e.clientName) : ''}</div>
        ${e.leader ? `<div style="font-size:12px;color:var(--text-2);">带队：${esc(e.leader)}</div>` : ''}
        ${e.members ? `<div style="font-size:12px;color:var(--text-2);">成员：${esc((e.members || '').replace(/\n/g, '、'))}</div>` : ''}
        ${e.note ? `<div style="font-size:12px;color:var(--text-2);">备注：${esc(e.note)}</div>` : ''}
      </div>`).join('');
    $$('.event-item', list).forEach(it => it.onclick = () => {
      const ev = DB.events.find(x => x.id === it.dataset.id);
      if (ev) openEventDetail(ev);
    });
  }
  $('#cal-new').onclick = () => openEventForm(null);
  function notifySchedule(ev) {
    if (!ev.reminder || ev.reminder <= 0) return;
    if (!('Notification' in window)) return;
    if (Notification.permission !== 'granted') { Notification.requestPermission(); return; }
    const dt = new Date(`${ev.date}T${ev.time || '09:00'}`);
    const remindAt = dt.getTime() - ev.reminder * 60000;
    const diff = remindAt - Date.now();
    if (diff > 0 && diff < 86400000) {
      const label = ev.reminder >= 1440 ? `提前${ev.reminder / 1440}天提醒：` : `提前${ev.reminder}分钟提醒：`;
      setTimeout(() => new Notification(label + ev.title, { body: `${ev.time || ''} ${ev.location || ''}` }), diff);
    }
  }

  function updateRangeFill(r) {
    const wrap = r.closest('.range-wrap');
    if (!wrap) return;
    const min = +r.min || 0, max = +r.max || 100, val = +r.value || 0;
    const pct = max === min ? 0 : ((val - min) / (max - min)) * 100;
    wrap.style.setProperty('--value', pct + '%');
    const tip = wrap.querySelector('.range-tip');
    if (tip) tip.textContent = Math.round(pct) + '%';
  }
  function initRangeInputs() {
    $$('input[type="range"]').forEach(r => {
      if (r.closest('.range-wrap')) return;
      const wrap = document.createElement('div');
      wrap.className = 'range-wrap';
      r.parentNode.insertBefore(wrap, r);
      wrap.appendChild(r);
      const tip = document.createElement('div');
      tip.className = 'range-tip';
      wrap.appendChild(tip);
      r.addEventListener('input', () => updateRangeFill(r));
      updateRangeFill(r);
    });
  }

  // ════════════════════════════════════════
  // 【4】我的
  // ════════════════════════════════════════
  function renderMe() {
    $('#line-color').value = DB.settings.lineColor;
    $('#dim-text-color').value = DB.settings.textColor || '#5A3423';
    $('#line-width').value = DB.settings.lineWidth;
    $('#font-size').value = DB.settings.fontSize;
    $('#font-family').value = DB.settings.fontFamily || 'system';
    $('#arrow-style').value = DB.settings.arrowStyle || 'filled';
    $('#handle-size').value = Math.round((DB.settings.handleSize || 1) * 100);
    $('#dim-unit').value = DB.settings.dimUnit || 'mm';
    $('#dim-scale').value = DB.settings.dimScale || 1;
    $('#label-font-size').value = DB.settings.labelFontSize || DB.settings.fontSize || 7;
    $('#label-text-color').value = DB.settings.labelTextColor || '#FFFFFF';
    $('#label-bg-opacity').value = Math.round((DB.settings.labelBgOpacity != null ? DB.settings.labelBgOpacity : 0.85) * 100);
    $('#label-bg-color').value = DB.settings.labelBgColor || '#7B3F23';
    $('#label-corner-radius').value = DB.settings.labelCornerRadius ?? 8;
    $('#label-corner-radius-value').textContent = DB.settings.labelCornerRadius ?? 8;
    $('#label-scale').value = Math.round((DB.settings.labelScale || 1) * 100);
    $('#dim-line-transparency').value=Math.round((1-(DB.settings.dimLineOpacity??1))*100);
    $('#dim-line-transparency-value').textContent=$('#dim-line-transparency').value+'%';
    $('#dim-bg-transparency').value=Math.round((1-(DB.settings.dimBgOpacity??0.98))*100);
    $('#dim-bg-transparency-value').textContent=$('#dim-bg-transparency').value+'%';
    for(const side of ['top','bottom']){$('#shape-'+side+'-radius').value=DB.settings[side==='top'?'shapeTopRadius':'shapeBottomRadius']??0;$('#shape-'+side+'-radius-value').textContent=$('#shape-'+side+'-radius').value+'%';}
    $('#shape-width').value = Math.round(+DB.settings.shapeWidth || 30);
    $('#shape-color').value = DB.settings.shapeColor || '#FFFFFF';
    $('#shape-fill-color').value=DB.settings.shapeFillColor||'#FFFFFF';
    $('#shape-transparency').value=shapeTransparency(DB.settings.shapeFillOpacity);
    $('#shape-transparency-value').textContent=transparencyLabel(+$('#shape-transparency').value);
    $('#shape-line-style').value = DB.settings.shapeLineStyle || 'solid';
    // 显示当前 JS 版本（从 script 文件名提取，方便排查缓存）
    try {
      const verMatch = document.querySelector('script[src*="app."]')?.src.match(/app\.(\d+)\.js/);
      if ($('#app-version')) $('#app-version').textContent = 'WOOLI 米棕版 · ' + (verMatch ? verMatch[1] : '2026120303');
    } catch (e) {}
    const diagnostics=window.wooliDiagnostics||[];
    $('#runtime-diagnostics').hidden=!diagnostics.length;
    $('#runtime-diagnostics-text').textContent=diagnostics.map(x=>[x.time,x.kind,x.message,x.file,x.line].join(' ')).join('\n');
    $('#dark-toggle').checked = DB.settings.darkMode;
    // 顶部头像与名称
    const av = DB.settings.avatar;
    const avImg = $('#me-avatar-img'), avPh = $('#me-avatar-ph');
    const brandMark = $('.me-brand-mark');
    if (brandMark) brandMark.classList.toggle('hidden', !!av);
    if (av) { avImg.src = av; avImg.classList.remove('hidden'); avPh.classList.add('hidden'); }
    else { avImg.classList.add('hidden'); avPh.classList.remove('hidden'); }
    $('#me-name').textContent = DB.settings.userName || '点击设置名称';
    // range 滑块填充色同步为WOOLI主题棕色
    $$('input[type="range"]').forEach(updateRangeFill);
  }
  $('#dim-line-transparency').oninput=e=>{DB.settings.dimLineOpacity=1-Number(e.target.value)/100;$('#dim-line-transparency-value').textContent=e.target.value+'%';saveDB();};
  $('#dim-bg-transparency').oninput=e=>{DB.settings.dimBgOpacity=1-Number(e.target.value)/100;$('#dim-bg-transparency-value').textContent=e.target.value+'%';saveDB();};
  for(const side of ['top','bottom'])$('#shape-'+side+'-radius').oninput=e=>{DB.settings[side==='top'?'shapeTopRadius':'shapeBottomRadius']=Number(e.target.value);$('#shape-'+side+'-radius-value').textContent=e.target.value+'%';saveDB();};
  $('#line-color').oninput = e => { DB.settings.lineColor = e.target.value; saveDB(); if ($('#page-editor').classList.contains('active')) renderEditor(); };
  $('#dim-text-color').oninput = e => { DB.settings.textColor = e.target.value; saveDB(); if ($('#page-editor').classList.contains('active')) renderEditor(); };
  $('#line-width').oninput = e => { DB.settings.lineWidth = +e.target.value; saveDB(); if ($('#page-editor').classList.contains('active')) renderEditor(); };
  $('#font-size').oninput = e => { DB.settings.fontSize = +e.target.value; saveDB(); if ($('#page-editor').classList.contains('active')) renderEditor(); };
  $('#font-family').onchange = async e => { DB.settings.fontFamily = e.target.value; saveDB(); await ensureFontLoaded(e.target.value); if ($('#page-editor').classList.contains('active')) renderEditor(); };
  $('#arrow-style').onchange = e => { DB.settings.arrowStyle = e.target.value; saveDB(); if ($('#page-editor').classList.contains('active')) renderEditor(); };
  $('#handle-size').oninput = e => { DB.settings.handleSize = +e.target.value / 100; saveDB(); if ($('#page-editor').classList.contains('active')) renderEditor(); };
  $('#dim-unit').onchange = e => { DB.settings.dimUnit = e.target.value; saveDB(); if ($('#page-editor').classList.contains('active')) renderEditor(); };
  $('#dim-scale').oninput = e => { DB.settings.dimScale = +e.target.value || 1; saveDB(); if ($('#page-editor').classList.contains('active')) renderEditor(); };
  $('#label-font-size').oninput = e => { DB.settings.labelFontSize = +e.target.value; saveDB(); if ($('#page-editor').classList.contains('active')) renderEditor(); };
  $('#label-text-color').oninput = e => { DB.settings.labelTextColor = e.target.value; saveDB(); if ($('#page-editor').classList.contains('active')) renderEditor(); };
  $('#label-bg-opacity').oninput = e => { DB.settings.labelBgOpacity = +e.target.value / 100; saveDB(); if ($('#page-editor').classList.contains('active')) renderEditor(); };
  $('#label-bg-color').oninput = e => { DB.settings.labelBgColor = e.target.value; saveDB(); if ($('#page-editor').classList.contains('active')) renderEditor(); };
  $('#label-corner-radius').oninput = e => { window.WooliTheme.setLabelRadius(DB, e.target.value); $('#label-corner-radius-value').textContent = e.target.value; saveDB(); if ($('#page-editor').classList.contains('active')) renderEditor(); };
  $('#label-scale').oninput = e => { DB.settings.labelScale = +e.target.value / 100; saveDB(); };
  $('#shape-fill-color').oninput=e=>{DB.settings.shapeFillColor=e.target.value;saveDB();};
  $('#shape-transparency').oninput=e=>{DB.settings.shapeFillOpacity=1-Number(e.target.value)/100;$('#shape-transparency-value').textContent=transparencyLabel(+e.target.value);saveDB();};
  $('#shape-width').oninput = e => { DB.settings.shapeWidth = +e.target.value; saveDB(); if ($('#page-editor').classList.contains('active')) renderEditor(); };
  $('#shape-color').oninput = e => { DB.settings.shapeColor = e.target.value; saveDB(); if ($('#page-editor').classList.contains('active')) renderEditor(); };
  $('#shape-line-style').onchange = e => { DB.settings.shapeLineStyle = e.target.value; saveDB(); if ($('#page-editor').classList.contains('active')) renderEditor(); };
  $('#dark-toggle').onchange = e => { DB.settings.darkMode = e.target.checked; document.body.classList.toggle('dark-mode', DB.settings.darkMode); saveDB(); };
  // 我的页：头像与名称
  $('#me-avatar').onclick = () => $('#input-avatar').click();
  $('#me-name').onclick = () => {
    modal('设置名称', `<div class="form-group"><input id="me-name-input" value="${esc(DB.settings.userName || '')}" placeholder="输入你的名称" autofocus></div>`,
      `<button class="btn-secondary" id="mn-cancel">取消</button><button class="btn-primary" id="mn-ok">保存</button>`);
    setTimeout(() => $('#me-name-input').focus(), 100);
    $('#mn-cancel').onclick = closeModal;
    $('#mn-ok').onclick = () => { DB.settings.userName = $('#me-name-input').value.trim(); saveDB(); closeModal(); renderMe(); toast('名称已保存'); };
  };
  $('#input-avatar').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 256, scale = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        DB.settings.avatar = c.toDataURL('image/jpeg', 0.82); saveDB(); renderMe();
        toast('头像已更新');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(f);
    e.target.value = '';
  };
  $('#btn-export-all').onclick = async () => {
    const data = JSON.stringify({ projects: DB.projects, clients: DB.clients, events: DB.events, settings: DB.settings, billing: {draft: localStorage.getItem('wooli-draft-v1'),history: localStorage.getItem('wooli-history-v1')} });
    const blob = new Blob([data], { type: 'application/json' });
    const fileName = `收纳师备份_${new Date().toISOString().slice(0, 10)}.json`;
    const r = await nativeShare(blob, fileName, 'application/json');
    if (r === 'cancelled') toast('备份已取消');
    else if (r === 'shared') toast('备份已分享');
    else toast('备份已下载');
  };
  $('#btn-import-backup').onclick = () => $('#input-backup').click();
  $('#input-backup').onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    if (!confirm('导入备份会覆盖当前所有数据，确定继续？')) { e.target.value = ''; return; }
    const r = new FileReader();
    r.onload = ev => {
      try {
        const d = JSON.parse(ev.target.result);
        if (!d.projects && !d.clients && !d.events) { toast('备份文件内容无效'); e.target.value = ''; return; }
        if (d.projects) DB.projects = d.projects;
        if (d.clients) DB.clients = d.clients;
        if (d.events) DB.events = d.events;
        if (d.settings) Object.assign(DB.settings, d.settings);
        if(d.billing){
          for(const [k,key] of [['draft','wooli-draft-v1'],['history','wooli-history-v1']]){
            if(d.billing[k]!=null){JSON.parse(d.billing[k]);localStorage.setItem(key,d.billing[k]);}else localStorage.removeItem(key);
          }
          const frame=$('#settlement-frame');if(frame.getAttribute('src'))loadSettlement();
        }
        window.WooliTheme.migrate(DB);
        saveDB();
        document.body.classList.toggle('dark-mode', DB.settings.darkMode);
        renderProjects(); renderClients(); renderCalendar(); renderMe();
        toast('导入成功');
      } catch { toast('文件解析失败'); }
      e.target.value = '';
    };
    r.readAsText(f);
  };

  // ─── 初始化 ───
  initRangeInputs();
  window.addEventListener('orientationchange', () => { setTimeout(fitEditorCanvas, 300); });
  loadDB().then(() => {
    if (DB.settings.darkMode) document.body.classList.add('dark-mode');
    renderProjects(); renderClients(); renderCalendar(); renderMe();
  }).catch(e => {
    console.warn('loadDB fail', e);
    renderProjects(); renderClients(); renderCalendar(); renderMe();
  });


  // back buttons
  $$('[data-back]').forEach(b => b.onclick = () => goBack(b.dataset.back));

})();
