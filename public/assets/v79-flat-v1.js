/* Native appearance is authoritative; no independent review bar. */
(()=>{'use strict';
const h=document.documentElement,app=h.dataset.v79App,tech=!!document.querySelector('header.top #refresh');
h.dataset.v79Design='flat-v1';
const key='v79-pos-theme';
const sun='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>';
const moon='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20.5 14.3A8.7 8.7 0 0 1 9.7 3.5a8.7 8.7 0 1 0 10.8 10.8Z"/></svg>';
let scheduled=false;
if(tech){try{h.dataset.theme=localStorage.getItem(key)==='dark'?'dark':'light'}catch{h.dataset.theme='light'}}
function sync(){
 document.querySelectorAll('.ds-reviewbar').forEach(x=>x.remove());
 const root=document.querySelector('.v79-marketing-app[data-theme]');
 const t=app==='marketing'?(root?.dataset.theme||'dark'):(h.dataset.theme==='dark'?'dark':'light');
 if(h.dataset.v79Appearance!==t)h.dataset.v79Appearance=t;
 if(app!=='pos')return;
 let b=document.querySelector('[data-action="theme"]');
 if(tech){b=document.querySelector('#v79-technician-theme');if(!b){const a=document.querySelector('header.top .top-actions');if(a){b=document.createElement('button');b.id='v79-technician-theme';b.type='button';b.className='small';b.addEventListener('click',()=>{h.dataset.theme=h.dataset.theme==='dark'?'light':'dark';try{localStorage.setItem(key,h.dataset.theme)}catch{}sync()});a.append(b)}}}
 if(!b)return;
 if(b.dataset.v79IconTheme!==t){b.dataset.v79IconTheme=t;b.innerHTML=t==='dark'?sun:moon;b.setAttribute('aria-label',t==='dark'?'Switch to light mode':'Switch to dark mode');b.title=b.getAttribute('aria-label')}
}
function schedule(){if(scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;sync()})}
new MutationObserver(schedule).observe(h,{subtree:true,childList:true,attributes:true,attributeFilter:['data-theme']});
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',sync,{once:true});else sync();
window.addEventListener('storage',e=>{if(tech&&e.key===key){h.dataset.theme=e.newValue==='dark'?'dark':'light';sync()}});
})();
