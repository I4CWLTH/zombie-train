import json, pathlib, re, subprocess, tempfile
import numpy as np
import soundfile as sf
from kokoro import KPipeline
root = pathlib.Path(__file__).resolve().parents[1]
draft = json.loads((root / 'assets/data/expanded-finale.json').read_text(encoding='utf-8'))
assert len(draft) == 5
htmlpath = root / 'index.html'
html = htmlpath.read_text(encoding='utf-8')
pattern = r'window\.ZOMBIE_TRAIN_STORY\.push\(\.\.\.(\[.*?\])\);</script>'
match = re.search(pattern, html)
assert match
old = json.loads(match.group(1))
assert [c['title'] for c in old] == [c['title'] for c in draft]
chapters = [dict(title=c['title'], mood=c['mood'], text='\n\n'.join(c['segments'])) for c in draft]
mempath = root / 'assets/js/memories.js'
mem = mempath.read_text(encoding='utf-8')
bm = re.search(r'const beats=(.*?);\n', mem)
assert bm
beats = json.loads(bm.group(1))
timepath = root / 'assets/data/memory-times.js'
times = json.loads(re.search(r'window\.LT_MEMORY_TIMES\s*=\s*(\{.*?\});',timepath.read_text(encoding='utf-8'),re.S).group(1))
pipeline = KPipeline(lang_code='a', device='cpu')
out = root / 'assets/narration'
with tempfile.TemporaryDirectory() as temp:
    temp = pathlib.Path(temp)
    for i, (chapter, source) in enumerate(zip(chapters, draft), 11):
        assert len(source['segments']) == len(beats[i-1]) == 7
        samples = []
        starts = []
        position = 0
        count = 0
        for segment, cue in zip(source['segments'], beats[i-1]):
            # Each illustrated beat starts a separately rendered narration segment.
            # Keep the original anchor and locate it in the expanded text.
            offset = segment.lower().index(cue['anchor'].lower())
            cue['pos'] = position + offset
            position += len(segment) + 2
            starts.append(round(count/24000, 3))
            segment_samples = []
            for _, _, audio in pipeline(segment, voice='af_heart', speed=0.95):
                if audio is not None:
                    segment_samples.append(np.asarray(audio, dtype=np.float32))
                    segment_samples.append(np.zeros(4200, dtype=np.float32))
            assert segment_samples
            samples.extend(segment_samples)
            count += sum(len(s) for s in segment_samples)
        times[str(i)] = starts
        wav = temp / 'chapter.wav'
        sf.write(wav, np.concatenate(samples), 24000)
        target = temp / f'chapter-{i:02}.mp3'
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(wav),'-ac','1','-ar','24000','-codec:a','libmp3lame','-b:a','48k',str(target)],check=True)
        assert count / 24000 > 120 and target.stat().st_size > 10000
        print(f'Chapter {i}: {count/24000:.1f} seconds; cues {starts}', flush=True)
    for i in range(11,16):
        (out / f'chapter-{i:02}.mp3').write_bytes((temp / f'chapter-{i:02}.mp3').read_bytes())
html = html[:match.start(1)] + json.dumps(chapters, ensure_ascii=False, separators=(',',':')) + html[match.end(1):]
html = html.replace('memory-times.js?v=1','memory-times.js?v=finale-2').replace('memories.js?v=scene-art-4','memories.js?v=finale-2')
html = html.replace("String(current+1).padStart(2,'0')+'.mp3'", "String(current+1).padStart(2,'0')+'.mp3'+(current>=10?'?v=finale-2':'')")
htmlpath.write_text(html,encoding='utf-8')
mempath.write_text(mem[:bm.start(1)] + json.dumps(beats,ensure_ascii=False,separators=(',',':')) + mem[bm.end(1):],encoding='utf-8')
timepath.write_text('// Seconds from recorded Kokoro MP3s, in cue order.\nwindow.LT_MEMORY_TIMES='+json.dumps(times,indent=2)+';\n',encoding='utf-8')
transcript = root / 'STORY_TRANSCRIPT.txt'
original = transcript.read_text(encoding='utf-8').split('\n\nChapter 11 — The Last Drop')[0].rstrip()
transcript.write_text(original+'\n\n'+'\n\n'.join(c['title']+'\n'+'='*len(c['title'])+'\n\n'+c['text'] for c in chapters)+'\n',encoding='utf-8')
subprocess.run(['node','scripts/check_memory_art.cjs'],cwd=root,check=True)
