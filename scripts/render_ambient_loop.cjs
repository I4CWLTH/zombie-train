// Reproduce the original Last Train score. Run from the repo root: node scripts/render_ambient_loop.cjs
function soundtrack(){
    const sampleRate=24000,bar=4*60/64,duration=bar*24,total=Math.round(duration*sampleRate);
    const channels=[new Float32Array(total),new Float32Array(total)];
    const chords=[[48,55,59,64],[45,52,55,60],[41,48,52,57],[43,50,55,62],[48,55,60,64],[40,47,55,59],[41,48,57,60],[43,50,57,62]];
    const hz=n=>440*Math.pow(2,(n-69)/12);
    function tone(note,start,length,level,pan,pad=false){
      const f=hz(note),n=Math.ceil(length*sampleRate),offset=Math.round(start*sampleRate);
      const left=Math.sqrt((1-pan)/2),right=Math.sqrt((1+pan)/2);
      for(let i=0;i<n;i++){const t=i/sampleRate,phase=2*Math.PI*f*t;
        const env=pad?Math.min(1,t/1.4,Math.max(0,(length-t)/1.8)):Math.min(1,t/.028)*Math.exp(-t/1.15)*Math.min(1,Math.max(0,(length-t)/.55));
        const wave=pad?(Math.sin(phase)+.12*Math.sin(phase*2+.2)+.18*Math.sin(phase*1.003))*.7:(Math.sin(phase)+.22*Math.sin(phase*2.002)*Math.exp(-t/1.4)+.065*Math.sin(phase*3.01)*Math.exp(-t/.4))*.72;
        const at=(offset+i+total)%total,v=env*wave*level;channels[0][at]+=v*left;channels[1][at]+=v*right;
      }
    }
    for(let i=0;i<24;i++){
      const c=chords[i%chords.length],start=i*bar;
      tone(c[0],start,bar+1.6,.039,-.2,true);tone(c[1],start+.12,bar+1.5,.025,.28,true);tone(c[2],start+.35,bar+1.4,.021,-.42,true);
      const pattern=i%3===0?[0,2,3]:i%3===1?[1,3,2]:[0,1,3];
      pattern.forEach((v,j)=>{const note=c[v]+(v===0?12:v===1?12:12);const t=start+.12+j*bar/3;const pan=j%2===0?-.22:.22;tone(note,t,3.8,.067-j*.007,pan);tone(note,t+.23,3.4,.012,-pan);});
      if(i%4===2)tone(c[3]+12,start+bar*.78,3.0,.034,.42);
    }
    return channels;
  }

const [left,right]=soundtrack();
const samples=Buffer.alloc(left.length*8);
for(let i=0;i<left.length;i++){
  samples.writeFloatLE(left[i],i*8);
  samples.writeFloatLE(right[i],i*8+4);
}
require('node:child_process').execFileSync('ffmpeg',[
  '-v','error','-y','-f','f32le','-ar','24000','-ac','2','-i','pipe:0',
  '-c:a','aac','-b:a','96k','-movflags','+faststart','assets/audio/ambient-loop.m4a'
],{input:samples});
