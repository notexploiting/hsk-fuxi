"""Run with checkouts of clem109/hsk-vocabulary and drkameleon/complete-hsk-vocabulary."""
import json, pathlib, subprocess, sys, unicodedata
levels, dictionary = map(pathlib.Path, sys.argv[1:])
def pinned(path, sha):
    assert subprocess.check_output(['git','-C',str(path),'rev-parse','HEAD'],text=True).strip()==sha
pinned(levels,'f3dc9d12ae00d04fa3676b0bd4c43cd58de2c264')
pinned(dictionary,'7ac65bf1a6387d35f1ade478906172a19311c7f9')
def save(name, value):
    pathlib.Path('data/'+name+'.json').write_text(json.dumps(value,ensure_ascii=False,separators=(',',':'))+'\n')
entries={}
for item in json.loads((dictionary/'complete.json').read_text()):
    entries[item['simplified']]=[[f['transcriptions']['pinyin'],f['meanings']] for f in item['forms'] if f.get('meanings')]
members=[]
for level,count in enumerate([150,150,299,601,1300,2500],1):
    rows=json.loads((levels/f'hsk-vocab-json/hsk-level-{level}.json').read_text())
    assert len(rows)==count
    for r in rows:
        w=unicodedata.normalize('NFC',r['hanzi'].strip())
        members.append([w,level])
        forms=entries.setdefault(w,[])
        if not any(p.replace(' ','').lower()==r['pinyin'].replace(' ','').lower() for p,_ in forms):
            forms.append([r['pinyin'],r['translations']])
for forms in entries.values():
    forms.sort(key=lambda form: form[0][:1].isupper())
save('dictionary',entries)
save('edition-2.0',members)
