/* Keep form sheets inside the visible viewport without resizing the photo editor. */
(function(root){
  'use strict';
  function create(win,doc){
    const sheet=doc.getElementById('modal'),app=doc.getElementById('app');
    let lockedHeight=0,frame=0,active=false;
    function sync(){
      frame=0;if(!active)return;
      const vv=win.visualViewport;
      const height=Math.max(1,vv?.height||win.innerHeight);
      const top=Math.max(0,vv?.offsetTop||0);
      doc.documentElement.style.setProperty('--modal-viewport-height',height+'px');
      doc.documentElement.style.setProperty('--modal-viewport-top',top+'px');
    }
    function schedule(){if(active&&!frame)frame=win.requestAnimationFrame(sync);}
    function open(){
      if(!active){lockedHeight=app.getBoundingClientRect().height;doc.documentElement.style.setProperty('--modal-app-height',lockedHeight+'px');active=true;}
      doc.body.classList.add('form-modal-open');sheet.classList.add('viewport-sheet');
      doc.getElementById('modal-body').scrollTop=0;sync();
    }
    function close(){
      const focused=doc.activeElement;if(focused&&sheet.contains(focused)&&typeof focused.blur==='function')focused.blur();
      active=false;if(frame){win.cancelAnimationFrame(frame);frame=0;}
      doc.body.classList.remove('form-modal-open');sheet.classList.remove('viewport-sheet');
      for(const name of ['--modal-viewport-height','--modal-viewport-top','--modal-app-height'])doc.documentElement.style.removeProperty(name);
    }
    function focus(input,select=false){
      if(!input)return;
      // Safari may scroll a newly focused, visible input even with preventScroll.
      // Make only the input transparent for the focus frame; the sheet stays put.
      const opacity=input.style.opacity;input.style.opacity='0';
      try{input.focus({preventScroll:true});if(select)input.select();}finally{
        win.requestAnimationFrame(()=>{input.style.opacity=opacity;schedule();});
      }
    }
    win.visualViewport?.addEventListener('resize',schedule);
    win.visualViewport?.addEventListener('scroll',schedule);
    win.addEventListener('resize',schedule);
    return {open,close,focus,isOpen:()=>active};
  }
  if(typeof module==='object'&&module.exports)module.exports={create};
  else root.WooliModalViewport=create(root,root.document);
})(typeof window==='undefined'?globalThis:window);
