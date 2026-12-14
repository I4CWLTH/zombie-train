import json, pathlib, re, subprocess, tempfile
import numpy as np
import soundfile as sf
from kokoro import KPipeline
root = pathlib.Path(__file__).resolve().parents[1]
src = (root / 'assets/data/radio-scenes.js').read_text(encoding='utf-8')
scenes = json.loads(src.split('=', 1)[1].strip().rstrip(';'))
assert len(scenes) == 20
out = root / 'assets/audio/radio-scenes'
out.mkdir(parents=True, exist_ok=True)
pipeline = KPipeline(lang_code='a', device='cpu')
voices = {'mara':'af_heart','man':'am_michael','woman':'af_bella','young':'af_sky'}
sr = 24000
rng = np.random.default_rng(42)
def static(seconds):
    n = int(seconds*sr)
    white = rng.normal(0, 0.036, n).astype(np.float32)
    return np.diff(white, prepend=0).astype(np.float32)
for i, (_, dialogue) in enumerate(scenes,1):
    target = out / f'scene-{i:02}.mp3'
    pieces = [static(.15)]
    for role, line in dialogue:
        clips = [np.asarray(audio,dtype=np.float32) for _,_,audio in pipeline(line,voice=voices[role],speed=1.0) if audio is not None]
        assert clips, (i,role)
        speech = np.concatenate(clips)
        active = np.flatnonzero(np.abs(speech) > .008)
        if active.size:
            speech = speech[max(0,active[0]-480):min(len(speech),active[-1]+960)]
        with tempfile.TemporaryDirectory() as temp:
            inp=pathlib.Path(temp)/'in.wav'; filtered=pathlib.Path(temp)/'filtered.wav'
            sf.write(inp,speech,sr)
            filt='highpass=f=340,lowpass=f=2600,acompressor=threshold=0.1:ratio=3' if role!='mara' else 'highpass=f=190,lowpass=f=4400,acompressor=threshold=0.1:ratio=2'
            subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(inp),'-af',filt,str(filtered)],check=True)
            speech,_=sf.read(filtered,dtype='float32')
        peak=max(float(np.max(np.abs(speech))),.01)
        speech=speech*(.62/peak)
        pieces.extend([speech, static(.22) if rng.random() < .35 else np.zeros(int(sr*.28),dtype=np.float32)])
    audio=np.concatenate(pieces)
    with tempfile.TemporaryDirectory() as temp:
        wav=pathlib.Path(temp)/'clip.wav'; sf.write(wav,audio,sr)
        duration=len(audio)/sr
        af = f'atempo={duration/24.5:.5f}' if duration>24.5 else 'anull'
        if duration<5.1: af='apad=whole_dur=5.1'
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-i',str(wav),'-af',af,'-ac','1','-ar','24000','-codec:a','libmp3lame','-b:a','48k',str(target)],check=True)
    actual=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=duration','-of','default=noprint_wrappers=1:nokey=1',str(target)]))
    assert 5<=actual<=25,(i,actual)
    print(f'{target.name}: {actual:.2f} seconds',flush=True)
