import {mkdtempSync,writeFileSync,readFileSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';

export function playlist(bytes,sizes) {
  if(!sizes)return bytes;
  const lengths=JSON.parse(sizes);
  if(!Array.isArray(lengths)||lengths.length<2||lengths.length>10 ||
      lengths.some(n=>!Number.isSafeInteger(n)||n<12) || lengths.reduce((a,b)=>a+b,0)!==bytes.length)throw Error('Invalid playlist');
  const cwd=mkdtempSync(join(tmpdir(),'smartclick-'));
  function ffmpeg(args){
    execFileSync('ffmpeg',['-nostdin','-v','error','-xerror','-protocol_whitelist','file',...args],
      {cwd,env:{PATH:'/usr/bin:/bin'},timeout:300000,stdio:'ignore'});
  }
  try{
    let start=0;
    const items=lengths.map((size,i)=>{
      const item=bytes.subarray(start,start+=size);
      if(item.toString('latin1',4,8)!=='ftyp')throw Error('Expected MP4');
      writeFileSync(''+cwd+'/input.mp4',item);
      ffmpeg(['-y','-f','mov','-i','input.mp4','-map','0:v:0','-an','-map_metadata','-1',
        '-vf','scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25,format=yuv420p',
        '-c:v','libx264','-preset','veryfast','-crf','21','-threads','3',i+'.mp4']);
      return 'file '+i+'.mp4';
    });
    writeFileSync(join(cwd,'list.txt'),items.join('\n'));
    ffmpeg(['-f','concat','-safe','1','-i','list.txt','-c','copy','-movflags','+faststart','video.mp4']);
    const out=join(cwd,'video.mp4');
    if(statSync(out).size>450*1024*1024)throw Error('Playlist too large');
    return readFileSync(out);
  } finally {rmSync(cwd,{force:true,recursive:true});}
}
