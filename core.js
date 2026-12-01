export const catalog = [['植绒衣架',3.9,'个'],['百纳箱 66L',59,'个'],['百纳箱 100L',68,'个'],['鹅形反向裤架',4.2,'个'],['华达尼收纳筐',24.9,'个'],['布艺抽屉分隔盒M',18.9,'个'],['布艺抽屉分隔盒L',19.9,'个'],['布艺抽屉分隔盒XL',22.9,'个'],['U型直角收纳盒L',26.8,'个'],['U型直角收纳盒XL',32.9,'个'],['抽屉伸缩分隔盒S',19.9,'个'],['抽屉伸缩分隔盒L',23.9,'个'],['可调节裙裤夹',4.5,'个']];
export const serviceTypes = ['搬家打包','新家复原','搬家复原','公区整理','衣橱整理','全屋整理','局部整理','换季整理'];
export const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
export const num = n => Math.max(0, Number(n) || 0);
export const money = n => Number(n).toLocaleString('zh-CN', {minimumFractionDigits:2,maximumFractionDigits:2});
export function workMinutes(g) {
  if(g.mode==='manual') return num(g.hours)*60;
  if(!/^\d{2}:\d{2}$/.test(g.start)||!/^\d{2}:\d{2}$/.test(g.end)) return 0;
  const m = t => +t.slice(0,2)*60 + +t.slice(3);
  return m(g.end)-m(g.start)-num(g.break);
}
export function calculate(s) {
  const labor = s.labor.map(g=>({...g,minutes:workMinutes(g),amount:round(num(g.rate)*num(g.people)*Math.max(0,workMinutes(g))/60)}));
  const materials = s.materials.filter(g=>num(g.qty)>0).map(g=>({...g,amount:round(num(g.qty)*num(g.price))}));
  const extras = s.extras.filter(g=>g.enabled).map(g=>({...g,amount:round(num(g.amount))}));
  const sum = a => round(a.reduce((v,g)=>v+g.amount,0));
  const laborTotal=sum(labor),materialTotal=sum(materials),extraTotal=sum(extras);
  const total=round(laborTotal+materialTotal+extraTotal),discount=round(num(s.discount)),deposit=round(num(s.deposit)),prepayment=round(num(s.prepayment));
  return {labor,materials,extras,laborTotal,materialTotal,extraTotal,total,discount,deposit,prepayment,net:round(total-discount),balance:round(total-discount-deposit-prepayment)};
}
export function validate(s) {
  if(!s.project.trim()) return '请填写项目名称';
  if(!s.date) return '请选择时间';
  if(!serviceTypes.includes(s.type)) return '请选择一个服务类型';
  const validNumber = v => v!=='' && Number.isFinite(Number(v)) && Number(v)>=0;
  if(!validNumber(s.discount)||!validNumber(s.deposit)||!validNumber(s.prepayment??0)) return '优惠、定金和预采费须填写大于等于0的金额';
  for(const [i,g] of s.labor.entries()) {
    if(!validNumber(g.rate)) return `请填写第${i+1}组的有效单价`;
    if(g.mode==='manual'&&!validNumber(g.hours)) return `请填写第${i+1}组的有效时长`;
    if(g.mode!=='manual'&&!validNumber(g.break)) return `请填写第${i+1}组的有效休息分钟数`;
    if(num(g.people)<1||!Number.isInteger(+g.people)) return `第${i+1}组工时的人数须为正整数`;
    if(g.mode!=='manual'&&(!g.start||!g.end)) return `请填写第${i+1}组的开始和结束时间`;
    if(workMinutes(g)<=0) return `第${i+1}组有效时长须大于0，请检查起止时间和休息时长`;
  }
  if(s.materials.some(g=>(g.qty!==''&&!validNumber(g.qty))||!validNumber(g.price))) return '物料单价和数量须为大于等于0的数字';
  if(s.extras.some(g=>g.enabled&&!validNumber(g.amount))) return '请填写已启用费用的有效金额';
  if(s.materials.some(g=>num(g.qty)>0&&!g.name.trim())) return '请填写已选物料的名称';
  if(s.extras.some(g=>g.enabled&&!g.name.trim())) return '请填写已启用费用的名称';
  if(calculate(s).net<0) return '优惠金额不能超过费用总额';
  return '';
}
