import json, pathlib, urllib.request, io, re
from PIL import Image
root=pathlib.Path(__file__).resolve().parents[1]
src=json.loads((root/'assets/data/memory-sources.json').read_text())
out=root/'assets/images/memories'
index_path=root/'assets/data/memory-art.js'
match=re.search(r'window\.LT_MEMORY_ART\s*=\s*(\{.*?\});',index_path.read_text(),re.S)
index=json.loads(match.group(1)) if match else {}
for chapter, cfg in src.items():
    folder=out/f'ch{int(chapter):02d}'
    folder.mkdir(parents=True,exist_ok=True)
    names=[folder/f'scene-{i:02d}.webp' for i in range(1,len(cfg['cells'])+1)]
    if not all(p.is_file() for p in names):
        with urllib.request.urlopen(cfg['url'],timeout=90) as response:
            im=Image.open(io.BytesIO(response.read())).convert('RGB')
        w,h=im.size
        cols,rows=cfg['columns'],cfg['rows']
        assert w//cols>=250 and h//rows>=250, (chapter, im.size)
        for target,cell in zip(names,cfg['cells']):
            col,row=cell%cols,cell//cols
            crop=im.crop((round(col*w/cols)+3,round(row*h/rows)+3,round((col+1)*w/cols)-3,round((row+1)*h/rows)-3))
            crop.save(target,'WEBP',quality=90,method=6)
    for p in names:
        with Image.open(p) as im: im.verify()
    index[chapter]=[p.relative_to(root).as_posix() for p in names]
index_path.write_text('window.LT_MEMORY_ART='+json.dumps(index,separators=(',',':'))+';\n')
print(f'Published {sum(map(len,index.values()))} new memory scenes',flush=True)
