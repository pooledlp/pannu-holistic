import React,{useEffect,useRef,useState} from "react";

const SITEKEY = "0x4AAAAAAHKlxKy_vrV1IdyA";
let scriptPromise;
function loadTurnstile(){
  if(window.turnstile)return Promise.resolve(window.turnstile);
  if(!scriptPromise){
    scriptPromise=new Promise((resolve,reject)=>{
      const tag=document.createElement("script");
      tag.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      tag.async=true;tag.defer=true;
      tag.onload=()=>window.turnstile?resolve(window.turnstile):reject(Error("Turnstile unavailable"));
      tag.onerror=()=>reject(Error("Turnstile unavailable"));
      document.head.appendChild(tag);
    }).catch(e=>{scriptPromise=undefined;throw e;});
  }
  return scriptPromise;
}
export function resetContactVerification(form){
  const widget=form.querySelector("[data-turnstile-id]");
  if(widget?.dataset.turnstileId&&window.turnstile){
    try{window.turnstile.reset(widget.dataset.turnstileId);}catch{}
  }
}
export default function ContactVerification(){
  const ref=useRef(null);
  const [unavailable,setUnavailable]=useState(false);
  useEffect(()=>{
    const element=ref.current;
    if(!element)return;
    let active=true,started=false,widgetId,observer;
    const begin=()=>{
      if(started)return;
      started=true;
      observer?.disconnect();
      loadTurnstile().then(api=>{
        if(!active)return;
        widgetId=api.render(element,{
          sitekey:SITEKEY,action:"contact",theme:"light",size:"flexible",
          "refresh-expired":"auto","refresh-timeout":"auto",
          callback:()=>{if(active)setUnavailable(false);},
          "error-callback":()=>{if(active)setUnavailable(true);},
        });
        element.dataset.turnstileId=widgetId;
      }).catch(()=>{if(active)setUnavailable(true);});
    };
    if("IntersectionObserver" in window){
      observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))begin();},{rootMargin:"500px"});
      observer.observe(element);
    }else begin();
    return ()=>{active=false;observer?.disconnect();if(widgetId&&window.turnstile){try{window.turnstile.remove(widgetId);}catch{}}};
  },[]);
  return <div style={{minWidth:0,gridColumn:"1 / -1"}}>
    <div ref={ref} style={{minHeight:65}}/>
    {unavailable&&<p role="status" className="form-help">Verification could not load. Reload the page and try again, or call 415.755.5549.</p>}
  </div>;
}
