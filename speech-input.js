(function(root){
  'use strict';
  function errorInfo(code){
    const messages={
      'service-not-allowed':'当前浏览器未开放语音识别服务',
      'not-allowed':'语音识别权限未获允许',
      'unsupported':'当前浏览器不支持网页语音识别',
      'audio-capture':'无法使用麦克风，请检查设备与权限',
      'network':'语音识别服务连接失败',
      'no-speech':'没有识别到说话内容，请再试一次',
      'language-not-supported':'当前识别服务不支持中文',
      'startup-timeout':'语音识别未能启动，可使用键盘听写',
      'start-failed':'无法启动语音识别，可使用键盘听写'
    };
    return {code,message:messages[code]||'语音识别暂不可用',fallback:!['no-speech','aborted'].includes(code)};
  }
  function create(options){
    let recognition=null,active=false,closed=true,timer=null;
    const notify=(state,info)=>options.onState?.(state,info);
    const clear=()=>{if(timer!=null)clearTimeout(timer);timer=null;};
    function fail(code){
      if(closed)return;
      closed=true;active=false;clear();
      const info=errorInfo(code);
      notify('error',info);options.onError?.(info);
    }
    function start(){
      if(active)return;
      closed=false;
      if(!options.Recognition){fail('unsupported');return;}
      try{
        recognition=new options.Recognition();
        recognition.lang='zh-CN';recognition.interimResults=true;recognition.continuous=!!options.continuous;
        active=true;notify('starting');
        recognition.onstart=()=>{if(!closed){clear();notify('listening');}};
        recognition.onresult=event=>{if(!closed)options.onResult?.(event);};
        recognition.onerror=event=>{if(event.error==='aborted'){finish();return;}fail(event.error);};
        recognition.onend=finish;
        timer=setTimeout(()=>{fail('startup-timeout');try{recognition.abort();}catch{}},10000);
        recognition.start();
      }catch{fail('start-failed');}
    }
    function finish(){if(closed)return;closed=true;active=false;clear();notify('idle');}
    function stop(){if(!active)return;try{recognition.stop();clear();timer=setTimeout(finish,2000);}catch{finish();}}
    function abort(){finish();try{recognition?.abort();}catch{}}
    return {start,stop,abort,get active(){return active;}};
  }
  root.WooliSpeech=Object.freeze({create,errorInfo});
})(typeof window==='undefined'?globalThis:window);
