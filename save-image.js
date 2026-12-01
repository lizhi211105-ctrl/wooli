// Called directly by a click, keeping the user gesture required by mobile sharing.
export async function saveImage({file,url,mobile,nav=navigator,doc=document}) {
  if(mobile && nav.share && nav.canShare?.({files:[file]})) {
    try { await nav.share({files:[file],title:'WOOLI 屋里 · 收纳账单'}); return 'shared'; }
    catch(error) { if(error.name==='AbortError')return 'cancelled'; }
  }
  const a=doc.createElement('a');a.href=url;a.download=file.name;
  doc.body.append(a);a.click();a.remove();return 'download';
}
