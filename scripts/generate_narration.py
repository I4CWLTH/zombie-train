import json, pathlib, re, subprocess, tempfile
import numpy as np
import soundfile as sf
from kokoro import KPipeline
root = pathlib.Path(__file__).resolve().parents[1]
story = (root / 'assets/data/story.js').read_text(encoding='utf-8')
html = (root / 'index.html').read_text(encoding='utf-8')
chapters = re.findall(r'text:\s*`([\s\S]*?)`', story)
extra = re.search(r'window\.ZOMBIE_TRAIN_STORY\.push\(\.\.\.(\[.*?\])\);</script>', html)
assert extra, 'Missing additional chapters'
chapters += [c['text'] for c in json.loads(extra.group(1))]
assert len(chapters) == 15, f'Expected 15 chapters, got {len(chapters)}'
out = root / 'assets/narration'
out.mkdir(parents=True, exist_ok=True)
pipeline = KPipeline(lang_code='a', device='cpu')
for i, chapter in enumerate(chapters, 1):
    target = out / f'chapter-{i:02}.mp3'
    if target.exists() and target.stat().st_size > 10000:
        continue
    samples = []
    for _, _, audio in pipeline(chapter, voice='af_heart', speed=0.95, split_pattern=r'\n+'):
        if audio is not None:
            samples.extend([np.asarray(audio, dtype=np.float32), np.zeros(4200, dtype=np.float32)])
    assert samples, f'No audio for chapter {i}'
    with tempfile.TemporaryDirectory() as temp:
        wav = pathlib.Path(temp) / 'chapter.wav'
        sf.write(wav, np.concatenate(samples), 24000)
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(wav),'-ac','1','-ar','24000','-codec:a','libmp3lame','-b:a','48k',str(target)],check=True)
    print(f'{target.name}: {target.stat().st_size:,} bytes', flush=True)
