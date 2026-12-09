import { graphicSize } from './graphicFormats.js';
function escapeXml(value: string) {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'')
    .replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
}
export function wrapHeadline(headline: string, capacity: number): string[] {
  const lines:string[]=[]; let line='';
  for (const word of headline.trim().split(/\s+/u)) {
    const chars=Array.from(word);
    while(chars.length>capacity) {
      if(line){lines.push(line);line='';}
      lines.push(chars.splice(0,capacity).join(''));
    }
    const rest=chars.join('');
    if(!rest)continue;
    if(line&&Array.from(line+' '+rest).length>capacity){lines.push(line);line=rest;}
    else line+=(line?' ':'')+rest;
  }
  if(line)lines.push(line);
  return lines;
}
type Align='left'|'center'|'right';
type Area={x:number;y:number;w:number;h:number};
type Layout={base:string;ink:string;panel:string;decoration:string;area:Area;center?:boolean;photo:boolean};
type Input={dimension:string;headline:string;businessName:string;color:string;style:string;logo?:string;
  support?:string;cta?:string;secondary?:string;accent?:string;font?:string;alignment?:Align;
  position?:'top'|'middle'|'bottom';headlineScale?:number;showLogo?:boolean;background?:string};
const validColor=(v:string|undefined,fallback:string)=>v&&/^#[0-9a-f]{6}$/i.test(v)?v:fallback;
function inkFor(hex:string){const c=hex.slice(1).match(/../g)!.map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4));return .2126*c[0]+.7152*c[1]+.0722*c[2]>.179?'#101827':'#FFFFFF';}
const rect=(x:number,y:number,w:number,h:number,fill:string,rx=0)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+rx+'" fill="'+fill+'"/>';
const circle=(cx:number,cy:number,r:number,fill:string,opacity=1)=>'<circle cx="'+cx+'" cy="'+cy+'" r="'+r+'" fill="'+fill+'" opacity="'+opacity+'"/>';
const line=(x:number,y:number,x2:number,y2:number,stroke:string,width:number,opacity=1)=>'<path d="M'+x+' '+y+' L'+x2+' '+y2+'" stroke="'+stroke+'" stroke-width="'+width+'" opacity="'+opacity+'" fill="none"/>';
function fit(text:string,w:number,h:number,max:number,min:number,weight:number){
  if(!text.trim())return {lines:[] as string[],size:min,height:0};
  for(let size=Math.floor(max);size>=min;size--){
    const capacity=Math.max(1,Math.floor(w/(size*weight)));
    const lines=wrapHeadline(text,capacity);
    const height=lines.length*size*1.22;
    if(height<=h)return {lines,size,height};
  }
  throw Error('Copy is too long for this layout. Shorten the text or choose a larger format.');
}
function layout(style:string,w:number,h:number,p:string,s:string,a:string,safe:Area):Layout{
  const r=Math.min(w,h),wide=w/h>1.4,light='#F8FAFC',dark='#101827';
  const base={x:safe.x,y:safe.y,w:safe.w,h:safe.h};
  const half=wide?{...base,w:base.w*.65}:{...base,y:base.y+base.h*.30,h:base.h*.70};
  switch(style){
    case 'Promotional Flyer':return {base:p,ink:inkFor(p),panel:'',area:{...base,w:base.w*.85},photo:false,decoration:rect(0,0,w,h*.095,a)+rect(w*.83,0,w*.17,h,s)+circle(w*.92,h*.82,r*.29,a,.18)};
    case 'Minimalist Banner':return {base:light,ink:dark,panel:'',area:base,photo:false,decoration:rect(0,0,r*.018,h,p)+line(safe.x,h-safe.y,w-safe.x,h-safe.y,p,r*.008)+circle(w*.89,h*.20,r*.17,p,.08)};
    case 'Split Hero':return {base:s,ink:inkFor(s),panel:'',area:half,photo:true,decoration:rect(wide?w*.70:0,0,wide?w*.30:w,wide?h:h*.30,p)+circle(w*.84,h*.12,r*.22,a,.44)+line(w*.72,h*.08,w*.98,h*.29,a,r*.01)};
    case 'Editorial':return {base:light,ink:dark,panel:'',area:{...base,w:base.w*.88},photo:false,decoration:rect(w*.84,0,w*.16,h,p)+rect(w*.84,h*.64,w*.16,h*.36,a)+line(safe.x,safe.y*.7,w*.73,safe.y*.7,dark,r*.004)};
    case 'Spotlight':return {base:dark,ink:'#FFFFFF',panel:'',area:base,center:true,photo:false,decoration:circle(w*.50,h*.49,r*.58,p,.20)+circle(w*.50,h*.49,r*.43,a,.12)+circle(w*.50,h*.49,r*.36,p,.11)+line(w*.15,h*.89,w*.85,h*.89,a,r*.004,.6)};
    case 'Geometric':return {base:s,ink:inkFor(s),panel:'',area:{...base,w:base.w*.56},photo:false,decoration:'<path d="M'+w*.76+' 0 H'+w+' V'+h+' H'+w*.57+' L'+w*.9+' '+h*.38+'Z" fill="'+p+'"/><path d="M'+w*.89+' 0 H'+w+' V'+h*.40+'Z" fill="'+a+'"/>'+circle(w*.93,h*.84,r*.09,a,.9)};
    case 'Framed':return {base:p,ink:inkFor(s),panel:s,area:base,photo:false,decoration:rect(r*.028,r*.028,w-r*.056,h-r*.056,s,r*.025)+'<rect x="'+r*.05+'" y="'+r*.05+'" width="'+(w-r*.1)+'" height="'+(h-r*.1)+'" rx="'+r*.018+'" stroke="'+a+'" stroke-width="'+r*.003+'" fill="none"/>'};
    case 'Announcement':return {base:light,ink:dark,panel:'',area:{...base,y:base.y+base.h*.14,h:base.h*.86},center:true,photo:false,decoration:rect(0,0,w,h*.16,p)+rect(0,h*.93,w,h*.07,a)+circle(w*.88,h*.79,r*.19,p,.09)};
    case 'Modern Grid':return {base:dark,ink:'#FFFFFF',panel:'',area:{...base,w:base.w*.72},photo:false,decoration:rect(w*.78,h*.05,w*.18,h*.40,p,r*.015)+rect(w*.78,h*.47,w*.18,h*.21,a,r*.015)+rect(w*.78,h*.70,w*.18,h*.25,s,r*.015)+line(safe.x,h*.92,w*.72,h*.92,p,r*.005)};
    default:return {base:s,ink:inkFor(s),panel:'',area:base,photo:false,decoration:'<path d="M0 0 H'+w+' V'+h*.09+' H0Z" fill="'+p+'"/>'+circle(w*.92,h*.12,r*.20,a,.20)+circle(w*.94,h*.84,r*.29,p,.16)+line(safe.x,h-safe.y,w*.72,h-safe.y,p,r*.006)};
  }
}
export function renderGraphicTemplate(input:Input):string {
  const [w,h]=graphicSize(input.dimension),r=Math.min(w,h);
  const p=validColor(input.color,'#EA580C'),s=validColor(input.secondary,'#111C2E'),a=validColor(input.accent,'#38BDF8');
  const story=input.dimension==='1080x1920',banner=w/h>2.4;
  const marginX=Math.round(w*(banner?.075:.085)),marginY=Math.round(h*(story?.13:.10));
  const safe={x:marginX,y:marginY,w:w-2*marginX,h:h-2*marginY};
  const l=layout(input.style,w,h,p,s,a,safe);
  const box=l.area;const bg=input.background&&input.background.length<=1000000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(input.background)?input.background:undefined;
  const face=input.font==='Editorial'?'Georgia,serif':input.font==='Classic'?'Arial,Helvetica,sans-serif':'system-ui,Arial,sans-serif';
  const align=input.alignment||(l.center?'center':'left');
  const x=align==='left'?box.x:align==='right'?box.x+box.w:box.x+box.w/2;
  const anchor=align==='left'?'start':align==='right'?'end':'middle';
  const ink=bg?'#FFFFFF':l.ink;
  const gap=Math.max(6,Math.round(r*.026));
  const brandH=Math.round(Math.min(box.h*.15,r*.075));
  const brandSize=Math.max(12,Math.min(Math.round(r*.031),Math.floor(brandH*.60)));
  const support=input.support||'',cta=input.cta||'';
  const headRoom=box.h-brandH-gap*2;
  const cf=fit(cta,box.w-r*.04,headRoom*.18,Math.min(r*.037,headRoom*.12),10,.80);
  const sf=fit(support,box.w,headRoom*(cta?.32:.40),Math.min(r*.044,headRoom*.13),10,.80);
  const remaining=headRoom-sf.height-cf.height-(support?gap:0)-(cta?gap+r*.028:0);
  const hf=fit(input.headline,box.w,remaining,Math.min(r*.09,remaining*.63)*(input.headlineScale??1),banner?12:18,.90);
  const brandName=Array.from(input.businessName).slice(0,42).join('');
  const logo=input.showLogo!==false&&input.logo&&input.logo.length<=1500000&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(input.logo)?input.logo:undefined;
  const logoW=Math.min(box.w*.15,brandH),logoX=align==='right'?box.x+box.w-logoW:box.x;
  const brandText=fit(brandName,box.w-(logo?logoW+gap:0),brandH,brandSize,10,.80);
  const text=(f:{lines:string[];size:number},tx:number,y:number,color:string,weight:string,ta=anchor)=>
    '<text x="'+tx+'" y="'+(y+f.size)+'" fill="'+color+'" font-family="'+face+'" font-size="'+f.size+'" font-weight="'+weight+'" text-anchor="'+ta+'">'+f.lines.map((v,i)=>'<tspan x="'+tx+'" dy="'+(i?f.size*1.22:0)+'">'+escapeXml(v)+'</tspan>').join('')+'</text>';
  const logoNode=logo?'<image href="'+logo+'" x="'+logoX+'" y="'+box.y+'" width="'+logoW+'" height="'+brandH+'" preserveAspectRatio="xMidYMid meet"/>':'';
  const brandX=logo?(align==='right'?x-logoW-gap:align==='center'?x+logoW/2:x+logoW+gap):x;
  const contentH=hf.height+sf.height+cf.height+(support?gap:0)+(cta?gap+r*.028:0);
  const contentStart=box.y+brandH+gap;
  const slack=Math.max(0,box.y+box.h-contentStart-contentH);
  let y=contentStart+slack*(input.position==='top'?0:input.position==='bottom'?1:.5);
  let content=text(hf,x,y,ink,'750');y+=hf.height;
  if(support){y+=gap;content+=text(sf,x,y,ink,'400');y+=sf.height;}
  if(cta){y+=gap;const cw=Math.min(box.w,Math.max(...cf.lines.map(v=>Array.from(v).length))*cf.size*.80+r*.04);
    const cx=align==='left'?box.x:align==='right'?box.x+box.w-cw:box.x+(box.w-cw)/2;
    const ch=cf.height+r*.028;
    content+=rect(cx,y,cw,ch,p,Math.min(ch/2,r*.018))+text(cf,cx+cw/2,y+r*.014,inkFor(p),'700','middle');}
  const photo=bg?'<image href="'+bg+'" width="'+w+'" height="'+h+'" preserveAspectRatio="xMidYMid slice"/><rect width="'+w+'" height="'+h+'" fill="#0B1324" opacity=".72"/>':'';
  const decoration=bg?'':l.decoration;
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'"><title>'+escapeXml(input.headline)+'</title>'+rect(0,0,w,h,l.base)+decoration+photo+logoNode+
    text(brandText,brandX,box.y,ink,'650')+content+'</svg>';
  return 'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64');
}
