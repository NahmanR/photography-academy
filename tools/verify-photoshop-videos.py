"""Recheck public YouTube metadata without API keys or streaming video."""
from pathlib import Path
import json,re,urllib.request,concurrent.futures
files=sorted(Path('content').glob('photoshop-video-*.json'))
videos=[l['video'] for f in files for m in json.loads(f.read_text()) for l in m['lessons']]
def check(v):
 row={'id':v['id'],'url':v['url']}
 try:
  req=urllib.request.Request(v['url'],headers={'User-Agent':'Mozilla/5.0','Accept-Language':'en-US,en;q=0.9'})
  with urllib.request.urlopen(req,timeout=25) as r: source=r.read().decode('utf8','replace')
  match=re.search(r'(?:var\s+)?ytInitialPlayerResponse\s*=\s*',source)
  if not match: raise ValueError('Public player metadata unavailable')
  data,_=json.JSONDecoder().raw_decode(source[match.end():]);details=data.get('videoDetails',{});play=data.get('playabilityStatus',{})
  row.update(title=details.get('title'),channel=details.get('author'),durationSeconds=int(details.get('lengthSeconds',0)),status=play.get('status'),embeddable=play.get('playableInEmbed'),publishedDate=data.get('microformat',{}).get('playerMicroformatRenderer',{}).get('publishDate'))
  row['matches']=row['title']==v['title'] and row['channel']==v['channel'] and row['durationSeconds']==v['durationSeconds'] and row['status']=='OK' and row['embeddable'] is True
 except Exception as e:row.update(matches=False,error=type(e).__name__+': '+str(e))
 return row
with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:rows=list(pool.map(check,videos))
Path('docs/photoshop-video-readback.json').write_text(json.dumps({'checkedAt':'2026-11-12','method':'Independent public YouTube watch metadata readback; no claim of full playback','videos':rows},ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'videos':len(rows),'matched':sum(r['matches'] for r in rows),'issues':[r for r in rows if not r['matches']]},ensure_ascii=False))
