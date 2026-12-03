(function(root){
  'use strict';
  function pdfName(value,fallback='项目-'){
    const name=String(value||fallback).trim().replace(/\.pdf$/i,'').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'-').trim();
    return (name||fallback)+'.pdf';
  }
  function stitchLayout(images,gap=16){
    const width=Math.max(...images.map(i=>i.width));
    let height=0;
    const rows=images.map((im,i)=>{const row={x:Math.round((width-im.width)/2),y:height,width:im.width,height:im.height};height+=im.height+(i<images.length-1?gap:0);return row;});
    if(width*height>16777216||width>32767||height>32767)throw new Error('原尺寸长图超过设备画布限制，请减少所选图片，或逐张导出原图');
    return {width,height,rows};
  }
  root.WooliExport=Object.freeze({pdfName,stitchLayout});
})(typeof window==='undefined'?globalThis:window);
