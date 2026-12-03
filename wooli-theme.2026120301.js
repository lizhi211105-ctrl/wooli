/* WOOLI colour tokens and migration of the previous built-in orange palette. */
(function (root) {
  'use strict';
  const palette = Object.freeze({primary:'#7B3F23',text:'#5A3423',paper:'#FFFFFF',cream:'#F4EADD'});
  const legacyBrand = new Set(['#ff7000','#cc5a00','#f4a261','#e07a3f','#f7c46c']);
  const legacyText = new Set(['#1a1a1a','#3d3d3d']);
  function migrate(db) {
    const settings=db.settings;
    let changed=false;
    function update(object,key,legacy,value) {
      if(object&&typeof object[key]==='string'&&legacy.has(object[key].toLowerCase())) {
        object[key]=value;changed=true;
      }
    }
    for(const key of ['lineColor','shapeColor','labelBgColor'])update(settings,key,legacyBrand,palette.primary);
    update(settings,'textColor',legacyText,palette.text);
    for(const project of db.projects||[])for(const image of project.images||[]) {
      for(const key of ['dims','strokes','shapes','labels'])for(const annotation of image[key]||[]) {
        update(annotation,'color',legacyBrand,palette.primary);
        update(annotation,'bgColor',legacyBrand,palette.primary);
      }
    }
    if(settings._wooliPaletteVersion!==1){settings._wooliPaletteVersion=1;changed=true;}
    if(settings._wooliWhiteAnnotationVersion!==1){
      for(const key of ['lineColor','shapeColor']){
        if(settings[key] == null || settings[key].toLowerCase() === palette.primary.toLowerCase()){
          settings[key]=palette.paper;
        }
      }
      settings._wooliWhiteAnnotationVersion=1;changed=true;
    }
    if(settings.labelCornerRadius == null){settings.labelCornerRadius=8;changed=true;}
    return changed;
  }
  function labelRadius(label,settings,scale){
    const radius=label.cornerRadius ?? settings.labelCornerRadius ?? 8;
    return Math.max(0,Math.min(40,Number(radius)||0)) / scale * (label.scale || 1);
  }
  function setLabelRadius(db,value){
    db.settings.labelCornerRadius=Math.max(0,Math.min(40,Number(value)||0));
    // 全局调整也应用于已有标签，避免旧的单个标签值遮蔽全局设置。
    for(const project of db.projects||[])for(const image of project.images||[])
      for(const label of image.labels||[])delete label.cornerRadius;
  }
  root.WooliTheme=Object.freeze({palette,migrate,labelRadius,setLabelRadius});
})(typeof window==='undefined'?globalThis:window);
