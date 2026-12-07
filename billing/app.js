import {saveImage} from './save-image.js';
import {serviceTypes,catalog,round,num,money,workMinutes,calculate,validate} from './core.js';
const $=id=>document.getElementById(id), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const group=()=>({rate:119,people:1,start:'09:30',end:'18:00',break:30,mode:'time',hours:8});
const blank=()=>({id:crypto.randomUUID(),project:'凯悦花园',date:today(),dateAutomatic:true,type:'衣橱整理',labor:[group()],extras:[{name:'收纳设计费',amount:0,enabled:false},{name:'规划改造费',amount:0,enabled:false}],materials:catalog.map(([name,price,unit])=>({name,price,unit,qty:'',custom:false})),discount:0,deposit:0,prepayment:99,note:''});
function read(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
let state=read('wooli-draft-v1',null);if(!state||!Array.isArray(state.materials)||!Array.isArray(state.labor))state=blank();
function migrate(s){s.prepayment??=0;if(!serviceTypes.includes(s.type))s.type=serviceTypes.includes(s.project)?s.project:'衣橱整理';delete s.customer;delete s.address;for(const g of s.labor)delete g.overnight;return s}
migrate(state);state.dateAutomatic??=state.date===today();if(state.dateAutomatic)state.date=today();if(state.project==='衣橱整理')state.project='凯悦花园';
// Refresh only unused rows still at the old default. Selected items and saved bills retain their prices.
const previousMaterialPrices={'植绒衣架':3.9,'鹅形反向裤架':4.2,'可调节裙裤夹':4.5};
for(const item of state.materials){if(!item.custom&&num(item.qty)===0&&Number(item.price)===previousMaterialPrices[item.name])item.price=catalog.find(row=>row[0]===item.name)[1];}
let history=read('wooli-history-v1',[]);if(!Array.isArray(history))history=[];history=history.map(migrate);
let archiveLink=null,archivePrefill=null;
let blob=null,previewState=null,previewURL=null;
function toast(){}
function save(){try{if(archiveLink){parent.postMessage({type:'WOOLI_SETTLEMENT_SAVED',...archiveLink,draft:structuredClone(state)},location.origin==='null'?'*':location.origin);}else localStorage.setItem('wooli-draft-v1',JSON.stringify(state));$('saveState').textContent='草稿已自动保存'}catch{$('saveState').textContent='未能保存，请及时下载账单'}}
function update(){const c=calculate(state);$('summaryLines').innerHTML=`<div><span>工时费用</span><b>¥${money(c.laborTotal)}</b></div><div><span>其他费用</span><b>¥${money(c.extraTotal)}</b></div><div><span>收纳物料</span><b>¥${money(c.materialTotal)}</b></div><div class="divider"><span>费用总额</span><b>¥${money(c.total)}</b></div><div class="deduction"><span>额外优惠</span><b>− ¥${money(c.discount)}</b></div><div class="deduction"><span>已付预采费</span><b>− ¥${money(c.prepayment)}</b></div><div class="deduction"><span>已付定金</span><b>− ¥${money(c.deposit)}</b></div>`;$('balanceLabel').textContent=c.balance<0?'应退金额':c.balance===0&&c.total>0?'已结清 · 余额':'应付尾款';$('balance').textContent='¥'+money(Math.abs(c.balance));$('selectedCount').textContent=`已选 ${c.materials.length} 种`;
document.querySelectorAll('[data-group-total]').forEach((el,i)=>{let g=c.labor[i];el.innerHTML=`<span class="${g.minutes<0?'error-inline':''}">${g.minutes<0?'请检查服务时间':g.minutes===0?'未填写时长，按0元计算':`${round(g.minutes/60)} 小时 × ${g.people||0} 人 = ${round(Math.max(0,g.minutes)/60*num(g.people))} 人时`}</span><strong>¥${money(g.amount)}</strong>`});
document.querySelectorAll('[data-material-total]').forEach((el,i)=>{let g=state.materials[i];el.textContent=money(round(num(g.price)*num(g.qty)));el.closest('.material-row').classList.toggle('selected',num(g.qty)>0)});save()}
function renderLabor(){$('laborList').innerHTML=state.labor.map((g,i)=>`<div class="labor-group"><div class="group-head"><span>第 ${i+1} 组服务</span><button class="icon" data-remove-labor="${i}" aria-label="删除第${i+1}组工时">×</button></div><div class="labor-top"><label>单价 / 元·小时<input type="number" min="0" step="0.01" inputmode="decimal" data-labor="${i}" data-key="rate" value="${esc(g.rate)}" aria-label="第${i+1}组单价"></label><label>服务人数<input type="number" min="1" step="1" inputmode="numeric" data-labor="${i}" data-key="people" value="${esc(g.people)}" aria-label="第${i+1}组人数"></label><label>时长方式<select data-labor="${i}" data-key="mode" aria-label="第${i+1}组时长方式"><option value="time" ${g.mode==='time'?'selected':''}>起止时间</option><option value="manual" ${g.mode==='manual'?'selected':''}>直接填小时</option></select></label></div>${g.mode==='manual'?`<label style="margin-top:13px">每人有效时长 / 小时<input type="number" min="0" step="0.01" data-labor="${i}" data-key="hours" value="${esc(g.hours)}" aria-label="第${i+1}组时长"></label>`:`<div class="time-fields"><label>开始时间<input type="time" data-labor="${i}" data-key="start" value="${esc(g.start)}" aria-label="第${i+1}组开始时间"></label><label>结束时间<input type="time" data-labor="${i}" data-key="end" value="${esc(g.end)}" aria-label="第${i+1}组结束时间"></label><label>休息 / 分钟<input type="number" min="0" step="1" data-labor="${i}" data-key="break" value="${esc(g.break)}" aria-label="第${i+1}组休息分钟"></label></div>`}<div class="group-total" data-group-total="${i}"></div></div>`).join('')}
function renderExtras(){$('extrasList').innerHTML=state.extras.map((g,i)=>`<div class="extra-row"><input type="checkbox" data-extra="${i}" data-key="enabled" ${g.enabled?'checked':''} aria-label="启用${esc(g.name)}"><input data-extra="${i}" data-key="name" value="${esc(g.name)}" placeholder="费用名称" aria-label="其他费用名称"><input type="number" min="0" step="0.01" inputmode="decimal" data-extra="${i}" data-key="amount" value="${esc(g.amount)}" ${g.enabled?'':'disabled'} aria-label="${esc(g.name)}金额"><button class="icon" data-remove-extra="${i}" aria-label="删除${esc(g.name)}">×</button></div>`).join('')}
function renderMaterials(){$('materialsList').innerHTML=state.materials.map((g,i)=>`<div class="material-row">${g.custom?`<input class="custom-name" data-material="${i}" data-key="name" value="${esc(g.name)}" placeholder="物料名称" aria-label="自定义物料名称">`:`<span class="name">${esc(g.name)}</span>`}<input type="number" min="0" step="0.01" inputmode="decimal" data-material="${i}" data-key="price" value="${esc(g.price)}" aria-label="${esc(g.name)}单价"><input type="number" min="0" step="1" inputmode="decimal" data-material="${i}" data-key="qty" value="${esc(Number(g.qty)===0?'':g.qty)}" aria-label="${esc(g.name)}数量"><span class="subtotal" data-material-total="${i}"></span>${g.custom?`<button class="icon" data-remove-material="${i}" aria-label="删除物料">×</button>`:'<span></span>'}</div>`).join('')}
function render(){paintArchiveInfo();for(const k of ['project','date','discount','deposit','prepayment','note'])$(k).value=state[k]??'';renderTypes();renderLabor();renderExtras();renderMaterials();update();$('historyCount').textContent=history.length}
function renderTypes(){$('type').innerHTML=serviceTypes.map(t=>`<option value="${t}" ${state.type===t?'selected':''}>${t}</option>`).join('')}
document.addEventListener('input',e=>{const el=e.target;if(el.id==='date')state.dateAutomatic=false;if(el.id==='type'){state.type=el.value;update();return}if(el.matches('[data-labor]')){state.labor[el.dataset.labor][el.dataset.key]=el.type==='checkbox'?el.checked:el.value;if(el.dataset.key==='mode')renderLabor()}else if(el.matches('[data-extra]')){state.extras[el.dataset.extra][el.dataset.key]=el.type==='checkbox'?el.checked:el.value;if(el.dataset.key==='enabled')renderExtras()}else if(el.matches('[data-material]'))state.materials[el.dataset.material][el.dataset.key]=el.value;else if(['project','date','discount','deposit','prepayment','note'].includes(el.id))state[el.id]=el.value;else return;update()});
$('addLabor').onclick=()=>{state.labor.push(group());renderLabor();update()};$('addExtra').onclick=()=>{state.extras.push({name:'',amount:0,enabled:true});renderExtras();update();$('extrasList').lastElementChild.querySelector('input[data-key=name]').focus()};$('addMaterial').onclick=()=>{state.materials.push({name:'',price:0,qty:'',unit:'个',custom:true});renderMaterials();update();$('materialsList').lastElementChild.querySelector('input').focus()};
document.addEventListener('click',e=>{let el=e.target.closest('button');if(!el)return;if(el.dataset.close)$(el.dataset.close).close();for(let type of ['labor','extra','material']){let key='remove'+type[0].toUpperCase()+type.slice(1);if(el.dataset[key]!==undefined){state[type==='extra'?'extras':type==='material'?'materials':'labor'].splice(+el.dataset[key],1);({labor:renderLabor,extra:renderExtras,material:renderMaterials})[type]();update()}}});
$('newBtn').onclick=()=>{if(!confirm('新建会清空当前草稿。需要保留的账单请先保存到历史，确定继续吗？'))return;state=blank();render();window.scrollTo({top:0,behavior:'smooth'});toast('已新建账单，物料恢复默认售价')};
function historyRender(){$('historyCount').textContent=history.length;$('historyList').innerHTML=history.length?history.map((s,i)=>`<div class="history-row"><div><strong>${esc(s.project)}</strong><small>${esc(s.date)}${s.type?' · '+esc(s.type):''}</small><span>结算余额 ¥${money(calculate(s).balance)}</span></div><div class="history-actions"><button class="ghost" data-open-history="${i}">打开编辑</button><button class="text-btn" data-delete-history="${i}">删除</button></div></div>`).join(''):'<div class="empty">还没有保存的账单<br>生成后点击“保存到历史”即可留存。</div>'}
$('historyBtn').onclick=()=>{historyRender();$('historyDialog').showModal()};
$('historyList').onclick=e=>{let b=e.target.closest('button');if(!b)return;if(b.dataset.openHistory!==undefined){if(!confirm('打开历史账单将替换当前草稿，确定继续吗？'))return;state=structuredClone(history[+b.dataset.openHistory]);state.dateAutomatic=false;render();$('historyDialog').close();toast('已打开历史账单，可修改后重新生成')}if(b.dataset.deleteHistory!==undefined&&confirm('确定删除这份历史账单吗？')){const next=history.filter((_,i)=>i!==+b.dataset.deleteHistory);try{localStorage.setItem('wooli-history-v1',JSON.stringify(next));history=next;historyRender()}catch{toast('删除失败，请重试')}}};
$('saveHistory').onclick=()=>{const next=[structuredClone(previewState),...history.filter(s=>s.id!==previewState.id)];try{localStorage.setItem('wooli-history-v1',JSON.stringify(next));history=next;$('historyCount').textContent=history.length;toast('账单已保存到当前设备的历史记录')}catch{toast('设备存储空间不足，请下载图片保存')}};
// The canvas is the bill: preview and PNG export always use the same pixels.
async function makeBill(s){await document.fonts.ready;const brandLogo=new Image();brandLogo.src='assets/wooli-logo.png';await brandLogo.decode();const c=calculate(s),canvas=document.createElement('canvas');canvas.width=1200;canvas.height=16000;const ctx=canvas.getContext('2d');const brown='#7b3f23',ink='#362c25',muted='#8b7868',line='#e5d9ca',cream='#f4eadd';ctx.fillStyle='#fff';ctx.fillRect(0,0,1200,16000);let y=76;const left=70,right=1130,width=1060,font='"PingFang SC","Microsoft YaHei",sans-serif';
function text(t,x,yy,size=25,color=ink,bold=false,align='left'){ctx.font=`${bold?600:400} ${size}px ${font}`;ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(String(t),x,yy);ctx.textAlign='left'}
function rule(yy){ctx.strokeStyle=line;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(right,yy);ctx.stroke()}
function wrap(t,max,size=24){ctx.font=`400 ${size}px ${font}`;const lines=[];for(const p of String(t).split('\n')){let row='';for(const char of p){if(ctx.measureText(row+char).width>max&&row){lines.push(row);row=char}else row+=char}lines.push(row)}return lines}
function paragraph(t,size=23,color=muted){for(const row of wrap(t,width,size)){text(row,left,y,size,color);y+=size*1.6}}
function section(title){y+=32;ctx.fillStyle=cream;ctx.fillRect(left,y-30,width,57);text(title,left+17,y+8,28,brown,true);y+=52}
const detailColumns=[540,160,160,200];
function table(headers,rows,cols){const xs=[left];for(const w of cols)xs.push(xs.at(-1)+w);ctx.fillStyle='#faf6f0';ctx.fillRect(left,y-28,width,51);headers.forEach((h,i)=>text(h,i===0?xs[i]+12:xs[i+1]-12,y+5,21,muted,false,i===0?'left':'right'));y+=28;for(const row of rows){const lines=row.map((t,i)=>wrap(t,cols[i]-24,23));const rh=Math.max(...lines.map(a=>a.length))*34+22;for(let i=0;i<row.length;i++)lines[i].forEach((t,j)=>text(t,i===0?xs[i]+12:xs[i+1]-12,y+29+j*34,23,ink,false,i===0?'left':'right'));y+=rh;rule(y)}y+=28}
function pair(label,amount,{bold=false,shade=false,deduct=false}={}){if(shade){ctx.fillStyle=cream;ctx.fillRect(left,y-32,width,58)}text(label,left+14,y+5,25,bold?brown:ink,bold);text(`${deduct?'− ':''}¥${money(amount)}`,right-12,y+5,27,bold?brown:ink,bold,'right');y+=60}
ctx.drawImage(brandLogo,610*brandLogo.naturalWidth/2480,600*brandLogo.naturalHeight/2480,1320*brandLogo.naturalWidth/2480,920*brandLogo.naturalHeight/2480,left,y-41,66,46);text('WOOLI 屋里',left+82,y,32,brown,true);text('费用结算',right,y,21,muted,false,'right');y+=82;text('收纳服务费用明细单',left,y,49,brown,true);y+=53;paragraph('项目名称：'+s.project,26,ink);paragraph('时间：'+s.date.replace(/-/g,'.'),23);paragraph('类型：'+s.type,23);y+=12;rule(y);
if(c.labor.length){section('工时费用明细');table(['服务时段 / 说明','单价/小时','人数','金额/元'],c.labor.map((g,i)=>[g.mode==='manual'?`第${i+1}组 · 直接填写 ${g.hours}小时`:`第${i+1}组 · ${g.start}–${g.end}\n休息${num(g.break)}分钟`,money(num(g.rate)),String(g.people),money(g.amount)]),detailColumns);pair('工时费合计',c.laborTotal,{bold:true})}
if(c.extras.length){section('其他费用明细');table(['费用名称','金额/元'],c.extras.map(g=>[g.name,money(g.amount)]),[820,240]);pair('其他费用合计',c.extraTotal,{bold:true})}
if(c.materials.length){section('收纳物料明细');table(['用品名称','单价/元','数量','金额/元'],c.materials.map(g=>[g.name,money(num(g.price)),`${g.qty}${g.unit||'个'}`,money(g.amount)]),detailColumns);pair('物料费合计',c.materialTotal,{bold:true})}

section('费用汇总');pair('工时费用',c.laborTotal);pair('其他费用',c.extraTotal);pair('物料费用',c.materialTotal);pair('费用总额',c.total,{bold:true,shade:true});if(c.discount>0){pair('减：额外优惠',c.discount,{deduct:true});pair('优惠后总额',c.net,{bold:true})}pair('减：已付预采费',c.prepayment,{deduct:true});pair('减：已付定金',c.deposit,{deduct:true});y+=10;ctx.fillStyle=cream;ctx.fillRect(left,y-20,width,114);text(c.balance<0?'应退金额':c.balance===0?'已结清 · 余额':'应付尾款',left+22,y+46,30,brown,true);text('¥'+money(Math.abs(c.balance)),right-22,y+48,53,brown,true,'right');y+=138;if(s.note){paragraph('备注',23,brown);paragraph(s.note,23)}y+=35;rule(y);y+=43;text('屋里收纳设计事务所',left,y,24,muted);text('是家，也是向往的生活。',right,y,23,muted,false,'right');y+=58;
const out=document.createElement('canvas');out.width=1200;out.height=y;out.getContext('2d').drawImage(canvas,0,0,1200,y,0,0,1200,y);return new Promise((resolve,reject)=>out.toBlob(b=>b?resolve(b):reject(new Error('无法导出图片')),'image/png'))}
$('generateBtn').onclick=async()=>{const err=validate(state);if(err){toast(err);return}const btn=$('generateBtn');btn.disabled=true;btn.textContent='正在整理账单…';try{previewState=structuredClone(state);blob=await makeBill(previewState);if(previewURL)URL.revokeObjectURL(previewURL);previewURL=URL.createObjectURL(blob);$('billImage').src=previewURL;$('billDialog').showModal()}catch(e){console.error(e);toast('生成失败，请重试')}finally{btn.disabled=false;btn.textContent='生成账单图片'}};
const mobileLayout=window.matchMedia('(max-width:720px)');
function saveButtonLabel(){$('downloadBtn').textContent=mobileLayout.matches?'保存图片':'下载账单图片'}
mobileLayout.addEventListener('change',saveButtonLabel);saveButtonLabel();
$('downloadBtn').onclick=async()=>{
  if(!blob)return;
  const filename=`WOOLI屋里_${previewState.project.replace(/[\\/:*?"<>|]/g,'_')}_${previewState.date}.png`;
  const file=new File([blob],filename,{type:'image/png'});
  try {
    const result=await saveImage({file,url:previewURL,mobile:mobileLayout.matches});
    if(result==='download')toast(mobileLayout.matches?'已发起下载；也可长按上方账单图片，选择“保存图片”':'已发起图片下载');
  }catch(error){console.error(error);toast('请长按上方账单图片，选择“保存图片”')}
};
// A fresh automatically dated draft follows today when the page is reopened.
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state.dateAutomatic&&state.date!==today()){state.date=today();$('date').value=state.date;save()}});

function paintArchiveInfo(){
 let info=$('archive-info');if(!info){info=document.createElement('p');info.id='archive-info';info.className='archive-info';$('basic').prepend(info);}
 const range=archiveLink&&/[-–—~～至到]/.test(state.archiveEstimateHours||'');info.hidden=!range;info.textContent=range?'档案预估时长：'+state.archiveEstimateHours+'小时。结算时请填写本次实际工时。':'';
}
function clearBillPreview(){if($('billDialog').open)$('billDialog').close();if($('historyDialog').open)$('historyDialog').close();if(previewURL)URL.revokeObjectURL(previewURL);previewURL=null;previewState=null;blob=null;}
window.addEventListener('message',event=>{
 if(parent===window||event.source!==parent||event.origin!==location.origin)return;
 const data=event.data||{};if(!['WOOLI_OPEN_SETTLEMENT','WOOLI_REIMPORT_SETTLEMENT'].includes(data.type)||typeof data.sessionId!=='string')return;
 if(data.type==='WOOLI_OPEN_SETTLEMENT'){
  clearBillPreview();archiveLink=data.clientId?{clientId:data.clientId,sessionId:data.sessionId}:null;archivePrefill=data.prefill?structuredClone(data.prefill):null;
  if(archiveLink){const d=data.draft;state=d&&Array.isArray(d.labor)&&Array.isArray(d.materials)&&Array.isArray(d.extras)?structuredClone(d):Object.assign(blank(),archivePrefill||{});}
  else{state=read('wooli-draft-v1',null)||blank();}
  migrate(state);render();window.scrollTo({top:0,behavior:'auto'});
 }else if(archiveLink&&data.clientId===archiveLink.clientId&&data.sessionId===archiveLink.sessionId&&data.prefill){
  clearBillPreview();archivePrefill=structuredClone(data.prefill);const p=data.prefill;state.project=p.project;state.type=p.type;state.extras=structuredClone(p.extras);state.prepayment=p.prepayment;state.deposit=p.deposit;state.archiveEstimateHours=p.archiveEstimateHours;state.sourceClientId=p.sourceClientId;
  if(state.labor[0]){state.labor[0].people=p.labor[0].people;state.labor[0].rate=p.labor[0].rate;}else state.labor=structuredClone(p.labor);
  render();
 }
});
const independentNewBill=$('newBtn').onclick;
$('newBtn').onclick=()=>{if(!archiveLink){independentNewBill();return;}if(!confirm('新建会替换这个项目的当前结算草稿。需要保留的账单请先保存到历史，确定继续吗？'))return;clearBillPreview();state=Object.assign(blank(),structuredClone(archivePrefill||{}));render();window.scrollTo({top:0,behavior:'smooth'});};

render();
if(parent!==window)parent.postMessage({type:'WOOLI_SETTLEMENT_READY'},location.origin==='null'?'*':location.origin);

// Match the parent app theme; keep each device's draft and history in local storage.
function syncParentTheme(){try{document.body.classList.toggle('dark',parent.document.body.classList.contains('dark-mode'));}catch{}}
syncParentTheme();try{new MutationObserver(syncParentTheme).observe(parent.document.body,{attributes:true,attributeFilter:['class']});}catch{}
