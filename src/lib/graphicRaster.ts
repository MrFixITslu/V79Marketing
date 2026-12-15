import {spawn} from 'node:child_process';
import {graphicSize} from './graphicFormats.js';
let activeRenders=0;
export async function normaliseGraphicRaster(dataUrl:string,dimension:string,maxOutput=5*1024*1024):Promise<string>{
  const m=/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if(!m)throw Error('Unsupported provider image');
  const input=Buffer.from(m[2],'base64');
  if(input.length>5*1024*1024)throw Error('Image too large');
  const [w,h]=graphicSize(dimension);
  if(activeRenders>=2)throw Error('Image renderer busy');
  activeRenders++;
  try{return await new Promise<string>((resolve,reject)=>{
    const proc=spawn('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-protocol_whitelist','pipe',
      '-max_pixels','12000000','-threads','1','-filter_threads','1','-f','image2pipe','-c:v',m[1]==='png'?'png':'mjpeg','-i','pipe:0','-frames:v','1',
      '-vf','scale='+w+':'+h+':force_original_aspect_ratio=increase,crop='+w+':'+h+',setsar=1',
      '-map_metadata','-1','-threads','1','-q:v','3','-f','image2pipe','-c:v','mjpeg','pipe:1'],
      {stdio:['pipe','pipe','ignore']});
    const chunks:Buffer[]=[];let bytes=0,settled=false;
    const finish=(err?:Error)=>{
      if(settled)return;settled=true;clearTimeout(timer);
      if(err){proc.kill();reject(err);}
      else resolve('data:image/jpeg;base64,'+Buffer.concat(chunks).toString('base64'));
    };
    const timer=setTimeout(()=>finish(Error('Image processing timed out')),15000);
    proc.on('error',()=>finish(Error('Image renderer unavailable')));
    proc.stdin.on('error',()=>finish(Error('Invalid image input')));
    proc.stdout.on('data',(b:Buffer)=>{
      bytes+=b.length;if(bytes>maxOutput)finish(Error('Image too large'));else chunks.push(b);
    });
    proc.on('close',code=>code===0&&bytes>128?finish():finish(Error('Image decoder rejected input')));
    proc.stdin.end(input);
  });}finally{activeRenders--;}
}
