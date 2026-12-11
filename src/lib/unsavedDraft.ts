import {useEffect,useRef} from 'react';
const drafts=new Map<symbol,{dirty:boolean;busy:boolean}>();
export function mayLeaveCampaignDrafts(){
 if([...drafts.values()].some(d=>d.busy)){window.alert('A campaign operation is still running. Verify its result before leaving.');return false;}
 return ![...drafts.values()].some(d=>d.dirty)||window.confirm('You have unsaved campaign work. Leave without saving?');
}
export function useCampaignDraftGuard(dirty:boolean,busy:boolean){
 const marker=useRef(Symbol('campaign'));
 useEffect(()=>{
  const id=marker.current;
  if(dirty||busy)drafts.set(id,{dirty,busy});else drafts.delete(id);
  const before=(event:BeforeUnloadEvent)=>{if(dirty||busy){event.preventDefault();event.returnValue='';}};
  window.addEventListener('beforeunload',before);
  return()=>{drafts.delete(id);window.removeEventListener('beforeunload',before);};
 },[dirty,busy]);
}
