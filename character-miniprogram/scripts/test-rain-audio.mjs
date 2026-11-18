import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {writeFileSync,unlinkSync} from 'node:fs';
import {mockAudio} from './mock-audio.mjs';
const path=new URL('../.rain-audio-test.mjs',import.meta.url);
await build({entryPoints:[new URL('../src/sub-pack-2/roam/helpers/rain-audio.ts',import.meta.url).pathname],bundle:true,platform:'node',format:'esm',outfile:path.pathname});
const {RainAudio}=await import(path.href),{web}=mockAudio(),rain=new RainAudio();
const checks=[];const check=(name,ok)=>{assert.ok(ok,name);checks.push(name)};
rain.resume();rain.resume();check('Only two sources start',web[0].sources.reduce((n,s)=>n+s.starts,0)===2);
for(let i=0;i<100;i++)web[0].currentTime+=12;
check('A hundred periods do not reopen or restart a source',web[0].sources.reduce((n,s)=>n+s.starts,0)===2);
rain.pause();check('Background suspends the mixer',web[0].state==='suspended');
rain.resume();check('Foreground resumes without recreating sources',web[0].sources.reduce((n,s)=>n+s.starts,0)===2);
rain.setVolumes(.4,.2);check('Gains remain independent',rain.report().tracks[0].volume===.4&&rain.report().tracks[1].volume===.2);
const rms=[];
for(const b of web[0].buffers){
 const a=b.data,n=Math.round(b.sampleRate*.02);let min=Infinity;
 for(let start=0;start<a.length;start+=n){let sum=0;for(let i=0;i<n;i++)sum+=a[(start+i)%a.length]**2;min=Math.min(min,Math.sqrt(sum/n));}
 rms.push(min);check('PCM has no silent 20ms block, including wrap',min>.00001);
}
rain.dispose();check('Unload closes the mixer',web[0].state==='closed');
rain.resume();check('Disposed audio cannot restart',web[0].sources.reduce((n,s)=>n+s.starts,0)===2);
writeFileSync(new URL('../validation/rain-audio-logic.json',import.meta.url),JSON.stringify({testedAt:new Date().toISOString(),checks,minRms:rms},null,2)+'\n');
unlinkSync(path);console.log(checks);
