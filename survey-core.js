(function(root){
'use strict';
const rooms=['玄关','客厅','餐厅','厨房','阳台','主卧','次卧','卫生间'];
const types=['搬家打包','新家复原','搬家复原','公区整理','衣橱整理','全屋整理','局部整理','换季整理'];
const preferenceGroups={storage:{label:'收纳偏好',choices:['美观统一','实用即可','其他']},materials:{label:'物料偏好',choices:['长期主义','性价比','其他']},hangers:{label:'统一衣架',choices:['全部统一','沿用现有衣架','其他']}};
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const nonnegative=v=>Math.max(0,Number(v)||0),round=v=>Math.round((v+Number.EPSILON)*100)/100;
function ensure(c){
 c.reqs=Array.isArray(c.reqs)?c.reqs.map(String):String(c.reqs||'').split(/\n/).filter(Boolean);
 c.inventory=Array.isArray(c.inventory)?c.inventory:rooms.map(name=>({name,items:[]}));for(const room of c.inventory)room.items??=[];
 c.files??={};for(const key of ['dims','plans','maps','images'])c.files[key]??=[];
 const s=c.survey??={};s.version=1;s.date??=c.createdAt?c.createdAt.slice(0,10):today();s.type??='衣橱整理';s.staff??=[''];s.space??='';s.members??=[{name:'',includeHabits:false,habits:''}];s.preferences??={};
 for(const key of Object.keys(preferenceGroups)){s.preferences[key]??={selected:[],other:''};s.preferences[key].selected??=[];s.preferences[key].other??='';}
 s.fees??={};Object.assign(s.fees,{people:s.fees.people??'',hours:s.fees.hours??'',rate:s.fees.rate??119,prepayment:s.fees.prepayment??99,deposit:s.fees.deposit??0});
 s.fees.extras??=[{name:'收纳设计费',amount:0,enabled:false},{name:'规划改造费',amount:0,enabled:false}];s.householdNotes??=[];return s;
}
function hoursRange(value){const t=String(value??'').trim().replace(/小时|时|小時|\s/g,'');if(!t)return {min:0,max:0};const match=t.match(/^(\d+(?:\.\d+)?)(?:[-–—~～至到](\d+(?:\.\d+)?))?$/);if(!match)return null;const min=+match[1],max=+(match[2]??match[1]);return max>=min?{min,max}:null;}
function calculate(f){const h=hoursRange(f.hours);if(!h)return null;const extras=round((f.extras||[]).reduce((n,x)=>n+(x.enabled?nonnegative(x.amount):0),0)),base=nonnegative(f.people)*nonnegative(f.rate),paid=nonnegative(f.prepayment)+nonnegative(f.deposit);const min=round(base*h.min+extras),max=round(base*h.max+extras);return {min,max,dueMin:round(min-paid),dueMax:round(max-paid),extras,hours:h};}
function rangeText(min,max){const money=n=>Number(n).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});return min===max?'¥'+money(min):'¥'+money(min)+'–'+money(max);}
function chineseNumber(s){if(/^\d+(\.\d+)?$/.test(s))return +s;const digits={'零':0,'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9};if(s==='十')return 10;if(s.includes('十')){const[a,b]=s.split('十');return (a?digits[a]:1)*10+(b?digits[b]:0);}if(s.includes('百')){const[a,b]=s.split('百');return (digits[a]||1)*100+(b?chineseNumber(b.replace(/^零/,'')):0);}return digits[s]??null;}
// Split dictated text by room and quantity; punctuation is optional.
// Preserve uncertain words for review instead of inventing quantities or objects.
function parseItems(text,knownRooms=[]){
 const out=[],number='[零〇一二两三四五六七八九十百千万\\d]+(?:\\.\\d+)?',unit='(?:个|件|双|只|本|把|瓶|箱|包|套|盒|袋|条|张|台|支|根|组|对|卷|盆)',escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const clean=s=>s.replace(/^[\s、：:，,；;。和及]+|[\s、：:，,；;。和及]+$/g,'').replace(/^(?:这里|这边)?(?:有|放着|是|需要记录|记录一下|记录|还有|另外|以及|然后|接着)\s*/,'').trim();
 const noteStart=/备注[：:]?|放在|放到|摆在|收在|位于|放(?=电视|鞋柜|柜子|柜里|抽屉|层板)|需要|不要|保留|用于|用来/;
 const addNote=(row,note)=>{if(row&&note)row.note=[row.note,note].filter(Boolean).join('；');};
 function emit(room,name,qty='',note='',warning=''){name=clean(name);if(!name&&!qty&&!note)return;if(!name&&qty)warning=warning||'缺少物品名称，请补充';const row={room,name,qty,note};if(warning)row.warning=warning;out.push(row);}
 function parsePart(raw,room){
  let part=clean(raw);if(!part)return;
  const noteAt=part.search(noteStart);let note='';if(noteAt>=0){note=part.slice(noteAt).replace(/^备注[：:]?\s*/,'').trim();part=part.slice(0,noteAt).trim();}
  if(!part){if(out.length&&out[out.length-1].room===room)addNote(out[out.length-1],note);else emit(room,'','',note,'这段是备注，请补充对应物品');return;}
  if(/(?:大概|大约|约莫|^约|左右|[几数](?:个|件|双|只|本|把|瓶|箱|包|套|盒|袋|条|张)|[\d零一二两三四五六七八九十百]+(?:多|余|来))/.test(part)){emit(room,part,'',note,'数量为约数，请核对后填写');return;}
  if(new RegExp(number+'\\s*(?:到|至|[-~—–])\\s*'+number).test(part)){emit(room,part,'',note,'数量为范围，请核对后填写');return;}
  const tokens=[...part.matchAll(new RegExp('('+number+')\\s*('+unit+')','g'))].filter(m=>!(m[2]==='件'&&part.slice(m.index+m[0].length).startsWith('套'))&&!(m[2]==='盒'&&part.slice(m.index+m[0].length).startsWith('子')));
  if(tokens.some(m=>chineseNumber(m[1])==null||!Number.isFinite(chineseNumber(m[1])))){emit(room,part,'',note,'数量表达不明确，请核对');return;}
  const qty=m=>String(chineseNumber(m[1]))+m[2];
  if(tokens.length){
   const prefix=clean(part.slice(0,tokens[0].index));
   if(!prefix){
    const names=tokens.map((m,i)=>clean(part.slice(m.index+m[0].length,tokens[i+1]?.index??part.length)));
    if(tokens.length>1&&names.some(x=>!x)){emit(room,part,'',note,'数量与物品的对应关系不明确，请拆开核对');return;}
    tokens.forEach((m,i)=>emit(room,names[i],qty(m),i===tokens.length-1?note:''));
   }else{
    let from=0;for(const m of tokens){const name=clean(part.slice(from,m.index));if(!name){emit(room,part,'',note,'数量与物品的对应关系不明确，请拆开核对');return;}from=m.index+m[0].length;}
    from=0;for(const m of tokens){emit(room,part.slice(from,m.index),qty(m));from=m.index+m[0].length;}
    const tail=clean(part.slice(from));if(tail)emit(room,tail,'',note);else addNote(out[out.length-1],note);
   }
   return;
  }
  // Bare numbers are accepted only at an edge, avoiding product names such as 3M and 66L.
  const bare=part.match(new RegExp('^('+number+')\\s+(.+)$'))||part.match(new RegExp('^('+number+')(?=[^A-Za-z\\d])(.+)$'));
  if(bare&&chineseNumber(bare[1])!=null&&!/^[层件]/.test(bare[2])){emit(room,bare[2],String(chineseNumber(bare[1])),note);return;}
  const suffix=part.match(new RegExp('^(.+?)\\s*('+number+')$'));
  if(suffix&&chineseNumber(suffix[2])!=null&&!/[A-Za-z]$/.test(suffix[1]))emit(room,suffix[1],String(chineseNumber(suffix[2])),note);else emit(room,part,'',note);
 }
 const names=[...new Set(knownRooms.filter(Boolean))].sort((a,b)=>b.length-a.length),roomRE=names.length?new RegExp(names.map(escape).join('|'),'g'):null;
 let current='',buffer='';
 const flush=()=>{for(const part of buffer.split(/[，,。；;\n、]+|(?:还有|另外|以及|然后|接着)(?=\S)/))parsePart(part,current);buffer='';};
 const source=String(text??'').replace(/[０-９]/g,ch=>String(ch.charCodeAt(0)-0xff10));let from=0;
 if(roomRE)for(const m of source.matchAll(roomRE)){
  const before=source.slice(from,m.index),after=source.slice(m.index+m[0].length);
  // A room mentioned as a location in a note is not a new inventory section.
  if(/(?:放在|放到|摆在|收在|位于)\s*$/.test(before)||/^(?:柜|架|门|墙|灯|里|内|外|下面|上面|旁边)/.test(after))continue;
  buffer+=before;flush();current=m[0];from=m.index+m[0].length;
 }
 buffer+=source.slice(from);flush();return out;
}
function parseHousehold(text){const out={space:'',members:[],notes:[]};const names=['妈妈','爸爸','孩子','奶奶','爷爷','外婆','外公','老人','女儿','儿子','先生','女士'];for(const part of String(text).split(/[，,。；;\n]/).map(x=>x.trim()).filter(Boolean)){const area=part.match(/([\d一二两三四五六七八九十百]+)\s*(平方米|平米|平方|平|㎡)/);if(area)out.space=[out.space,part.replace(area[0],(chineseNumber(area[1])??area[1])+'㎡')].filter(Boolean).join('；');const found=names.filter(n=>part.includes(n));if(found.length===1){const name=found[0],rest=part.replace(name,'').replace(/^[，,：:\s]+/,'');const habits=/喜欢|习惯|偏好|希望|需要|爱好/.test(rest)?rest:'';out.members.push({name,includeHabits:!!habits,habits});if(!habits&&!area)out.notes.push(part);}else if(found.length>1){for(const name of found)out.members.push({name,includeHabits:false,habits:''});out.notes.push(part);}else if(!area)out.notes.push(part);}out.members=out.members.filter((m,i,a)=>a.findIndex(x=>x.name===m.name)===i);return out;}
function applyHousehold(c,parsed){const s=ensure(c);if(parsed.space)s.space=[s.space,parsed.space].filter(Boolean).join('；');for(const member of parsed.members){const old=s.members.find(x=>x.name===member.name);if(old){if(member.habits){old.habits=[old.habits,member.habits].filter(Boolean).join('\n');old.includeHabits=true;}}else{s.members=s.members.filter(x=>x.name||x.habits);s.members.push({...member});}}s.householdNotes.push(...parsed.notes);}
function imageSections(c){const s=ensure(c),sections=[];sections.push({title:'项目信息',rows:[['项目名称',c.name],['预采时间',s.date],['服务类型',s.type],['预采人员',s.staff.filter(x=>x.trim()).join('、')||'—']]});
 const household=[['空间概况',s.space||'—'],...s.members.filter(x=>x.name||x.habits).map(x=>[x.name||'家庭成员',x.includeHabits&&x.habits?x.habits:'—']),...s.householdNotes.filter(Boolean).map((n,i)=>['补充记录 '+(i+1),n])];sections.push({title:'预采情况',rows:household});
 const prefs=Object.entries(preferenceGroups).map(([key,g])=>[g.label,s.preferences[key].selected.map(x=>x==='其他'&&s.preferences[key].other?'其他：'+s.preferences[key].other:x).join('、')||'—']);sections.push({title:'偏好设置',rows:prefs});if(c.reqs.some(x=>x.trim()))sections.push({title:'其他需求',rows:c.reqs.filter(x=>x.trim()).map((x,i)=>[String(i+1)+'.',x])});
 const inventory=c.inventory.flatMap(room=>room.items.filter(x=>x.name?.trim()).map(it=>[room.name,[it.name,it.qty!==''&&it.qty!=null?'数量：'+it.qty+(it.unit||''):'',it.note?'备注：'+it.note:''].filter(Boolean).join('　')]));if(inventory.length)sections.push({title:'物品记录',rows:inventory});
 const calc=calculate(s.fees);const rows=[['人数 / 人',s.fees.people||'—'],['预估时长 / 小时',s.fees.hours||'—'],['小时单价 / 元',String(s.fees.rate??'')],...s.fees.extras.filter(x=>x.enabled).map(x=>[x.name||'其他费用',String(nonnegative(x.amount))]),['已付预采费 / 元',String(nonnegative(s.fees.prepayment))],['已付定金 / 元',String(nonnegative(s.fees.deposit))]];if(calc)rows.push(['预估总费用',rangeText(calc.min,calc.max)],['预估待付',rangeText(calc.dueMin,calc.dueMax)]);sections.push({title:'费用情况（预估）',rows});return sections;
}
function billingPrefill(c){
 const s=ensure(c),f=s.fees,h=hoursRange(f.hours);
 return {project:c.name||'',type:s.type,labor:[{rate:f.rate??119,people:f.people??'',start:'09:30',end:'18:00',break:30,mode:'manual',hours:h&&h.min===h.max&&String(f.hours).trim()?h.min:''}],extras:f.extras.map(x=>({...x})),deposit:f.deposit??0,prepayment:f.prepayment??99,archiveEstimateHours:String(f.hours||''),archiveDate:s.date,sourceClientId:c.id};
}
const api={rooms,types,preferenceGroups,today,ensure,hoursRange,calculate,rangeText,chineseNumber,parseItems,parseHousehold,applyHousehold,imageSections,billingPrefill};if(typeof module==='object'&&module.exports)module.exports=api;else root.WooliSurveyCore=Object.freeze(api);
})(typeof window==='undefined'?globalThis:window);
