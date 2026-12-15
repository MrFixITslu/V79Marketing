import React,{useEffect,useRef,useState} from 'react';
import {Business,GeneratedImage} from '../types';
import {GRAPHIC_FORMATS,GRAPHIC_PROMPT_LIMIT,GRAPHIC_STYLES,GRAPHIC_FONTS,GRAPHIC_ALIGNMENTS,GRAPHIC_POSITIONS,graphicSize,type GraphicDimension} from '../lib/graphicFormats';
import {MediaProviderKeysPanel} from './MediaProviderKeysPanel';
import {ImageIcon,Sparkles,Download,Save,RefreshCw,Copy,ExternalLink,Upload} from 'lucide-react';
import {buildChatGptGraphicPrompt} from '../lib/chatgptGraphicAssist';

type Preview={imageUrl:string;generationToken:string;prompt:string;dimension:GraphicDimension;source:string;platformTarget:string};
type ExportFormat='png'|'jpeg'|'webp'|'svg';
type Style=typeof GRAPHIC_STYLES[number];
const safeColor=(value:string|undefined,fallback:string)=>value&&/^#[0-9a-f]{6}$/i.test(value)?value:fallback;
const brandPalette=(business:Business)=>({primary:safeColor(business.brandProfile?.primaryColor,'#EA580C'),secondary:safeColor(business.brandProfile?.secondaryColor,'#111C2E'),accent:safeColor(business.brandProfile?.accentColor,'#38BDF8')});
async function prepareBackground(src:string):Promise<string>{
  const image=new Image();
  await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(Error('Unable to open image.'));image.src=src;});
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>12000000)throw Error('Choose an image below 12 megapixels.');
  const ratio=Math.min(1,1800/Math.max(image.naturalWidth,image.naturalHeight));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image editor unavailable.');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
  for(const quality of [.85,.72,.55,.40]){const data=canvas.toDataURL('image/jpeg',quality);if(data.length<=1000000)return data;}
  throw Error('Choose a smaller background image.');
}
const descriptions=['Balanced brand announcement','Bold offer or promotion','Clean, bright banner','Asymmetric hero composition','Magazine-style story','Centred statement','Angular visual accents','Premium bordered layout','Event or launch notice','Modular colour blocks'];
export const AiImageGenerator:React.FC<{business:Business;onSaveToLibrary:(token:string)=>Promise<GeneratedImage>}>=({business,onSaveToLibrary})=>{
  const [prompt,setPrompt]=useState('');
  const [headline,setHeadline]=useState('');
  const [dimension,setDimension]=useState<GraphicDimension>('1080x1080');
  const [style,setStyle]=useState<Style>(GRAPHIC_STYLES[0]);
  const [support,setSupport]=useState('');
  const [cta,setCta]=useState('');
  const [palette,setPalette]=useState(()=>brandPalette(business));
  const [font,setFont]=useState<typeof GRAPHIC_FONTS[number]>('Modern');
  const [alignment,setAlignment]=useState<typeof GRAPHIC_ALIGNMENTS[number]>('left');
  const [position,setPosition]=useState<typeof GRAPHIC_POSITIONS[number]>('middle');
  const [headlineScale,setHeadlineScale]=useState(1);
  const [showLogo,setShowLogo]=useState(true);
  const [background,setBackground]=useState<string|undefined>();
  const [backgroundBusy,setBackgroundBusy]=useState(false);
  const [backgroundName,setBackgroundName]=useState('');
  useEffect(()=>{setPalette(brandPalette(business));setBackground(undefined);setBackgroundName('');},[business.id]);
  const [mode,setMode]=useState<'local'|'cloud'|'chatgpt'>('chatgpt');
  const [provider,setProvider]=useState<'gemini'|'openai'>('openai');
  const [cloudReady,setCloudReady]=useState(false);
  const [cloudMessage,setCloudMessage]=useState('Checking availability...');
  const [consent,setConsent]=useState(false);
  const [preview,setPreview]=useState<Preview|null>(null);
  const [format,setFormat]=useState<ExportFormat>('png');
  const [generating,setGenerating]=useState(false);
  const [saving,setSaving]=useState(false);
  const [downloading,setDownloading]=useState(false);
  const [saved,setSaved]=useState(false);
  const [error,setError]=useState('');
  const [showKeys,setShowKeys]=useState(false);
  const [copyMessage,setCopyMessage]=useState('');
  const [importBusy,setImportBusy]=useState(false);
  const importController=useRef<AbortController|null>(null);
  useEffect(()=>()=>{importController.current?.abort();},[]);
  useEffect(()=>{setPreview(null);setSaved(false);setConsent(false);setCopyMessage('');setPrompt('');setHeadline('');setSupport('');setCta('');},[business.id]);
  async function loadCapabilities(){
    try{
      const r=await fetch('/api/creative/capabilities',{credentials:'same-origin',cache:'no-store'});
      if(!r.ok)throw Error();
      const b=await r.json();const selected=b.providers?.find((x:any)=>x.provider===provider&&x.type==='image');
      const ready=Boolean(selected?.generationEnabled&&selected?.credentialSaved);
      setCloudReady(ready);
      setCloudMessage(ready?'Personal key saved; provider billing and availability are not verified.':
        selected?.generationEnabled?'Save your own provider key to enable cloud generation.':'Cloud image generation is disabled by the administrator.');
    }catch{setCloudReady(false);setCloudMessage('Cloud image availability could not be verified.');}
  }
  useEffect(()=>{void loadCapabilities();},[business.id,showKeys,provider]);
  const cloudAspect=dimension==='1080x1080'?'1:1':dimension==='1080x1350'?'4:5':dimension==='1080x1920'?'9:16':null;
  const target=GRAPHIC_FORMATS.find(x=>x.id===dimension)!.label;
  const canGenerate=mode!=='chatgpt'&&!generating&&!importBusy&&!backgroundBusy&&prompt.trim().length>=(mode==='cloud'?20:0)&&prompt.length<=GRAPHIC_PROMPT_LIMIT&&
    (mode==='cloud'?cloudReady&&consent&&!!cloudAspect:!!headline.trim()&&headline.length<=180);
  const assistedPrompt=buildChatGptGraphicPrompt(prompt,dimension,target);
  async function copyAssistedPrompt(){
    if(!prompt.trim())return;
    setCopyMessage('');
    try{await navigator.clipboard.writeText(assistedPrompt);setCopyMessage('Prompt copied. Paste it into your own ChatGPT conversation.');}
    catch{setCopyMessage('Select and copy the prepared prompt manually below.');}
  }
  async function importGraphic(file:File){
    if(importBusy||generating)return;
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8*1024*1024){setError('Select a PNG, JPEG or WebP image up to 8 MB.');return;}
    const controller=new AbortController();importController.current=controller;
    setImportBusy(true);setError('');setSaved(false);
    const url=URL.createObjectURL(file);
    const selectedDimension=dimension,selectedPrompt=prompt.trim(),selectedTarget=target;
    try{
      const imageData=await prepareBackground(url);
      if(controller.signal.aborted)return;
      const r=await fetch('/api/creative/import-image',{method:'POST',signal:controller.signal,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:selectedPrompt,dimension:selectedDimension,imageData})});
      const data=await r.json().catch(()=>({}));
      if(!r.ok||typeof data.imageUrl!=='string'||typeof data.generationToken!=='string')throw Error(data.error||'Image import failed.');
      if(controller.signal.aborted)return;
      setPreview({imageUrl:data.imageUrl,generationToken:data.generationToken,prompt:selectedPrompt,dimension:selectedDimension,source:'user-imported-image',platformTarget:selectedTarget});
      setFormat('png');
    }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Image import failed.');}
    finally{URL.revokeObjectURL(url);if(!controller.signal.aborted)setImportBusy(false);}
  }
  async function generate(){
    if(!canGenerate)return;
    setGenerating(true);setPreview(null);setSaved(false);setError('');
    const input={prompt:prompt.trim()||(mode==='local'?headline.trim():''),dimension,platformTarget:target};
    try{
      const endpoint=mode==='local'?'/api/ai/generate-image':'/api/creative/personal-image';
      const body=mode==='local'?{...input,headline:headline.trim(),style,design:{support,cta,palette,font,alignment,position,headlineScale,showLogo,background}}:
        {prompt:input.prompt,aspectRatio:cloudAspect,provider,...(provider==='openai'?{requestId:crypto.randomUUID()}:{}),useMyKey:true,acknowledgeCost:true,acknowledgeExternalProcessing:true,studio:{dimension,platformTarget:target}};
      const r=await fetch(endpoint,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      const data=await r.json().catch(()=>({}));
      if(!r.ok||typeof data.imageUrl!=='string'||typeof data.generationToken!=='string')throw Error(data.error||'Image generation unavailable.');
      setPreview({...input,imageUrl:data.imageUrl,generationToken:data.generationToken,source:data.source});
      if(mode==='cloud')setFormat('png');
    }catch(e){setError(e instanceof Error?e.message:'Unable to generate this graphic.');}
    finally{setGenerating(false);setConsent(false);}
  }
  async function uploadBackground(file:File){
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>8*1024*1024){setError('Select a PNG, JPEG or WebP image up to 8 MB.');return;}
    const url=URL.createObjectURL(file);setBackgroundBusy(true);setError('');
    try{setBackground(await prepareBackground(url));setBackgroundName(file.name);}
    catch(e){setError(e instanceof Error?e.message:'Background could not be prepared.');}
    finally{URL.revokeObjectURL(url);setBackgroundBusy(false);}
  }
  async function useAiBackground(){
    if(!preview||preview.source==='brand-template'||backgroundBusy)return;
    setBackgroundBusy(true);setError('');
    try{setBackground(await prepareBackground(preview.imageUrl));setBackgroundName(preview.source==='user-imported-image'?'Imported artwork':'Authorised AI-generated image');setMode('local');setConsent(false);}
    catch(e){setError(e instanceof Error?e.message:'Background could not be prepared.');}
    finally{setBackgroundBusy(false);}
  }
  async function save(){
    if(!preview||saving||saved)return;
    setSaving(true);setError('');
    try{await onSaveToLibrary(preview.generationToken);setSaved(true);}
    catch(e){setError(e instanceof Error?e.message:'Unable to save this graphic.');}
    finally{setSaving(false);}
  }
  async function download(){
    if(!preview||downloading)return;
    setDownloading(true);setError('');
    let url:string|undefined;
    try{
      if(format==='svg'){
        if(preview.source!=='brand-template')throw Error('SVG export is available for templates only.');
        url=preview.imageUrl;
      }else{
        const image=new Image();
        await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(Error('Image could not be loaded'));image.src=preview.imageUrl;});
        const [w,h]=graphicSize(preview.dimension);
        const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
        const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image export unavailable');
        ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(image,0,0,w,h);
        const mime='image/'+format;
        const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b&&b.type===mime?resolve(b):reject(Error('This browser does not support the selected export format')),mime,.92));
        url=URL.createObjectURL(blob);
      }
      const anchor=document.createElement('a');anchor.href=url;
      anchor.download='v79-graphic-'+preview.dimension+'.'+(format==='jpeg'?'jpg':format);
      document.body.appendChild(anchor);anchor.click();anchor.remove();
      if(url.startsWith('blob:')){const objectUrl=url;setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);}
    }catch(e){setError(e instanceof Error?e.message:'Export failed.');}
    finally{setDownloading(false);}
  }
  return <div className="space-y-5 pb-12">
    <header className="bg-slate-900 p-6 rounded-xl border border-slate-800 flex flex-wrap items-center justify-between gap-4">
      <div><p className="text-xs font-semibold text-cyan-300 uppercase tracking-wider flex gap-2"><ImageIcon size={16}/> Creative workspace</p>
        <h1 className="text-2xl font-bold text-white">Graphic & Flyer Studio</h1>
        <p className="text-sm text-slate-400">Create with your own ChatGPT account, import finished artwork, or use a branded template or personal API key.</p></div>
      <button type="button" disabled={!preview||saving||saved} onClick={()=>void save()} className="rounded-lg border border-slate-700 bg-slate-800 text-white px-4 py-2 text-sm disabled:opacity-40 flex gap-2"><Save size={16}/>{saved?'Saved to Asset Library':saving?'Saving…':'Save to Asset Library'}</button>
    </header>
    {error&&<div role="alert" className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-sm text-red-300">{error}</div>}
    <div className="grid lg:grid-cols-3 gap-5">
      <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <fieldset className="space-y-2"><legend className="text-xs font-bold text-slate-700">Generation mode</legend>
          <label className="flex gap-2 text-sm"><input type="radio" disabled={generating||importBusy} checked={mode==='chatgpt'} onChange={()=>{setMode('chatgpt');setConsent(false);setError('');}}/> ChatGPT-assisted (use your own plan)</label>
          <label className="flex gap-2 text-sm"><input type="radio" disabled={generating||importBusy} checked={mode==='local'} onChange={()=>{setMode('local');setConsent(false);}}/> Free branded template</label>
          <label className="flex gap-2 text-sm"><input type="radio" disabled={generating||importBusy} checked={mode==='cloud'} onChange={()=>setMode('cloud')}/> AI image (personal API key)</label>
          {mode==='cloud'&&<label className="block text-xs font-semibold">Your AI provider
            <select className="mt-1 w-full rounded-lg border p-2 text-sm" value={provider} disabled={generating} onChange={e=>{setCloudReady(false);setConsent(false);setProvider(e.target.value as 'gemini'|'openai');}}>
              <option value="openai">OpenAI · GPT Image</option><option value="gemini">Google Gemini</option>
            </select></label>}
          <p className="text-xs text-slate-500">{mode==='local'?'Design a complete graphic with professional layouts, brand colours, editable copy and optional photography. No AI charges.':mode==='chatgpt'?'Generate in your own ChatGPT account, then upload the result. Your ChatGPT plan limits apply. Marketing makes no AI API calls in this mode.':cloudMessage}</p>
        </fieldset>
        {mode==='local'&&<label className="block text-xs font-medium text-slate-700">Graphic headline
          <input value={headline} maxLength={180} onChange={e=>setHeadline(e.target.value)} placeholder="Your message on the artwork" className="mt-1 block w-full rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm text-slate-900"/>
        </label>}
        {mode==='local'&&<div className="space-y-3">
          <label className="block text-xs font-medium text-slate-700">Supporting message <span className="text-slate-500">({support.length}/180)</span>
            <textarea rows={3} maxLength={180} value={support} onChange={e=>setSupport(e.target.value)} placeholder="Work smarter. Save time. Grow your business." className="mt-1 block w-full rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm text-slate-900"/>
          </label>
          <label className="block text-xs font-medium text-slate-700">Call to action
            <input value={cta} maxLength={60} onChange={e=>setCta(e.target.value)} placeholder="Discover what's possible at v79sl.com" className="mt-1 block w-full rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm text-slate-900"/>
          </label>
        </div>}
        <label className="block text-xs font-medium text-slate-700">{mode==='local'?'Campaign notes (optional; not printed)':'AI scene description'}
          <textarea rows={7} maxLength={GRAPHIC_PROMPT_LIMIT} value={prompt} onChange={e=>setPrompt(e.target.value)} className="mt-1 block w-full bg-slate-50 border border-slate-300 rounded-lg p-3 text-sm text-slate-900" placeholder={mode==='local'?'Optional notes for your asset library. Add visible copy in the fields above.':'Describe the scene, subject, lighting and mood.'}/>
          <span className="block text-right text-slate-500">{prompt.length.toLocaleString()} / {GRAPHIC_PROMPT_LIMIT.toLocaleString()}</span>
        </label>
        <fieldset><legend className="text-xs font-bold text-slate-700 mb-2">Target format</legend>
          <div className="grid grid-cols-2 gap-2">
            {GRAPHIC_FORMATS.map(f=><button key={f.id} type="button" aria-pressed={dimension===f.id} onClick={()=>setDimension(f.id)} className={'rounded-lg border p-2 text-left text-xs '+(dimension===f.id?'bg-slate-900 text-white border-slate-900':'bg-slate-50 border-slate-200 text-slate-700')}><strong>{f.label}</strong><span className="block opacity-75">{f.id.replace('x',' × ')}</span></button>)}
          </div>
          <p className="text-xs mt-2 text-slate-500">Keep essential text inside the artwork margins; social platforms may crop previews.</p>
        </fieldset>
        {mode==='chatgpt'?<div className="space-y-3 border-t border-slate-200 pt-4">
          <p className="text-sm font-semibold">1. Copy your prepared prompt</p>
          <button type="button" disabled={!prompt.trim()} onClick={()=>void copyAssistedPrompt()} className="flex items-center justify-center gap-2 w-full rounded-lg border p-3 text-sm font-semibold disabled:opacity-40"><Copy size={16}/> Copy ChatGPT prompt</button>
          {copyMessage&&<p role="status" className="text-xs text-slate-500">{copyMessage}</p>}
          <details className="text-xs"><summary className="cursor-pointer">View prepared prompt</summary><textarea aria-label="Prepared ChatGPT prompt" readOnly rows={6} value={assistedPrompt} className="mt-2 block w-full border rounded-lg p-2 text-sm"/></details>
          <p className="text-sm font-semibold">2. Generate in ChatGPT</p>
          <p className="text-xs text-slate-500">Paste the copied prompt into ChatGPT, generate an image and download it. Only share a brief you are authorised to send to your own account.</p>
          <a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 rounded-lg bg-slate-900 text-white p-3 text-sm font-semibold"><ExternalLink size={16}/> Open ChatGPT</a>
          <p className="text-sm font-semibold">3. Import your downloaded artwork</p>
          <label className="flex items-center gap-2 text-xs font-medium"><Upload size={16}/> Upload image</label>
          <input aria-label="Import ChatGPT artwork" type="file" accept="image/png,image/jpeg,image/webp" disabled={importBusy||generating} onChange={e=>{const file=e.target.files?.[0];if(file)void importGraphic(file);e.target.value='';}} className="block w-full text-xs"/>
          <p className="text-xs text-slate-500">{importBusy?'Importing and resizing…':'PNG, JPEG or WebP · up to 8 MB and 12 MP. Centre-cropped to the selected format. Preview, export or add your own brand overlay.'}</p>
          <div className="rounded-lg border p-3 text-xs"><strong>Direct ChatGPT connection — not available yet</strong><p className="mt-1 text-slate-500">Official integration access is pending. Marketing does not sign into ChatGPT, collect ChatGPT credentials or access subscription allowances on your behalf.</p></div>
        </div>:mode==='local'?<div className="space-y-4 border-t border-slate-200 pt-4">
          <fieldset><legend className="text-xs font-bold text-slate-700 mb-2">Choose a design layout</legend>
            <div className="grid grid-cols-2 gap-2">
              {GRAPHIC_STYLES.map((layout,i)=><button key={layout} type="button" aria-pressed={style===layout} onClick={()=>{setStyle(layout);setAlignment(layout==='Spotlight'||layout==='Announcement'?'center':'left');}} className={'rounded-lg border p-2 text-left '+(style===layout?'border-blue-600 ring-1 ring-blue-600':'border-slate-200')}>
                <div aria-hidden="true" className="relative overflow-hidden rounded h-12 mb-2" style={{background:i===2||i===4||i===8?'#f1f5f9':palette.secondary}}>
                  <span className="absolute" style={{background:palette.primary,left:i===3?'65%':i===6?'55%':i===9?'74%':'0%',top:i===1?'0%':i===7?'5%':i===8?'0%':'10%',height:i===3||i===6||i===9?'90%':i===7?'90%':i===5?'70%':'14%',width:i===3||i===6||i===9?'40%':i===5?'50%':i===7?'95%':'100%',borderRadius:i===5?'50%':i===7?'8px':'0',opacity:i===7?.22:1}}/>
                  <span className="absolute rounded" style={{height:'4px',width:i===5||i===8?'44%':'55%',left:i===5||i===8?'28%':'9%',top:'43%',background:i===2||i===4||i===8?'#172033':'#fff'}}/>
                  <span className="absolute rounded" style={{height:'3px',width:'28%',left:i===5||i===8?'36%':'9%',top:'60%',background:palette.accent}}/>
                </div><strong className="block text-xs">{layout}</strong><span className="block text-[10px] text-slate-500">{descriptions[i]}</span>
              </button>)}
            </div>
          </fieldset>
          <fieldset><legend className="text-xs font-bold text-slate-700">Brand colours</legend>
            <div className="grid grid-cols-3 gap-2 mt-2">{(['primary','secondary','accent'] as const).map(key=><label className="text-xs capitalize" key={key}>{key}<input aria-label={key+' colour'} type="color" value={palette[key]} onChange={e=>setPalette(v=>({...v,[key]:e.target.value}))} className="block mt-1 w-full h-9 rounded border border-slate-300"/></label>)}</div>
            <button type="button" onClick={()=>setPalette(brandPalette(business))} className="text-xs underline mt-2">Reset to business colours</button>
          </fieldset>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs font-medium">Typography<select value={font} onChange={e=>setFont(e.target.value as typeof font)} className="block mt-1 w-full border rounded-lg p-2 text-sm">{GRAPHIC_FONTS.map(f=><option key={f}>{f}</option>)}</select></label>
            <label className="text-xs font-medium">Text alignment<select value={alignment} onChange={e=>setAlignment(e.target.value as typeof alignment)} className="block mt-1 w-full border rounded-lg p-2 text-sm">{GRAPHIC_ALIGNMENTS.map(f=><option key={f} value={f}>{f[0].toUpperCase()+f.slice(1)}</option>)}</select></label>
          </div>
          <label className="block text-xs font-medium">Vertical text position<select value={position} onChange={e=>setPosition(e.target.value as typeof position)} className="block mt-1 w-full border rounded-lg p-2 text-sm">{GRAPHIC_POSITIONS.map(f=><option key={f} value={f}>{f[0].toUpperCase()+f.slice(1)}</option>)}</select></label>
          <label className="block text-xs font-medium">Headline size · {Math.round(headlineScale*100)}%<input type="range" min=".8" max="1.2" step=".05" value={headlineScale} onChange={e=>setHeadlineScale(Number(e.target.value))} className="block w-full mt-2"/></label>
          <label className="flex gap-2 text-xs"><input type="checkbox" checked={showLogo} onChange={e=>setShowLogo(e.target.checked)}/> Include business logo when available</label>
          <fieldset className="space-y-2"><legend className="text-xs font-bold text-slate-700">Background image (optional)</legend>
            {background&&<div className="flex gap-2 items-center"><img src={background} alt="Selected background" className="h-14 w-20 object-cover rounded"/><span className="flex-1 text-xs break-all">{backgroundName}</span><button type="button" className="text-xs underline" onClick={()=>{setBackground(undefined);setBackgroundName('');}}>Remove</button></div>}
            <input aria-label="Upload background image" type="file" accept="image/png,image/jpeg,image/webp" disabled={backgroundBusy} onChange={e=>{const file=e.target.files?.[0];if(file)void uploadBackground(file);e.target.value='';}} className="block w-full text-xs"/>
            <p className="text-[11px] text-slate-500">{backgroundBusy?'Preparing image…':'PNG, JPEG or WebP · up to 8 MB and 12 MP. Photo backgrounds use a contrast overlay.'}</p>
          </fieldset>
        </div>:<div className="space-y-3">
          {!cloudAspect&&<p className="text-xs text-amber-600">Cloud generation currently supports square, portrait and story formats.</p>}
          <label className="flex gap-2 text-xs"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} disabled={generating}/> I authorise use of my own {provider==='openai'?'OpenAI':'Gemini'} key, external processing and possible charges to my own provider account for this request.</label>
          {provider==='openai'&&<p className="text-[11px] text-slate-500">Pilot limit: five requests per month. Medium quality; provider prices vary. Uncertain outcomes block further requests pending review.</p>}
          <button type="button" onClick={()=>void loadCapabilities()} className="text-xs underline">Refresh provider status</button>
        </div>}
        {mode!=='chatgpt'&&<button type="button" onClick={()=>void generate()} disabled={!canGenerate} className="flex justify-center gap-2 w-full rounded-lg bg-slate-900 text-white p-3 text-sm font-semibold disabled:opacity-40">{generating?<RefreshCw size={16} className="animate-spin"/>:<Sparkles size={16}/>} {generating?'Generating…':'Generate graphic'}</button>}
      </section>
      <section className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 space-y-4 lg:self-start lg:sticky lg:top-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <p className="text-sm font-semibold">Canvas preview ({preview?.dimension||dimension})</p>
          <div className="flex gap-2"><select aria-label="Export format" value={format} disabled={!preview} onChange={e=>setFormat(e.target.value as ExportFormat)} className="rounded-lg border p-2 text-xs">
            <option value="png">PNG</option><option value="jpeg">JPEG</option><option value="webp">WebP</option>{preview?.source==='brand-template'&&<option value="svg">SVG</option>}
          </select><button type="button" disabled={!preview||downloading} onClick={()=>void download()} className="rounded-lg border p-2 text-xs flex gap-1 disabled:opacity-40"><Download size={16}/> Download</button></div>
        </div>
        {preview?<><p className="text-xs text-slate-500">{preview.source==='brand-template'?'Branded template':preview.source==='user-imported-image'?'Imported artwork':'AI-generated image'} · {preview.platformTarget}</p>{preview.source!=='brand-template'&&<button type="button" disabled={backgroundBusy} onClick={()=>void useAiBackground()} className="rounded-lg border p-2 text-xs">Use artwork as branded background</button>}<p className="text-xs text-slate-500">Preview is the last generated artwork. Generate again after editing to apply changes.</p><div className="flex justify-center"><img src={preview.imageUrl} alt={preview.prompt.slice(0,160)} className="max-h-[600px] w-full object-contain"/></div></>:<div className="min-h-80 grid place-items-center text-slate-500 text-sm text-center">Generate or import a graphic to see the preview here.</div>}
      </section>
    </div>
    <button type="button" onClick={()=>setShowKeys(v=>!v)} className="text-sm underline">{showKeys?'Hide':'Manage'} personal AI provider keys</button>
    {showKeys&&<MediaProviderKeysPanel/>}
  </div>;
};
