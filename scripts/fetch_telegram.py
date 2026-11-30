"""Собирает посты публичного Telegram-канала через веб-версию t.me/s/<канал>.
Запуск: python3 scripts/fetch_telegram.py <канал> <дата_с YYYY-MM-DD> [папка_для_результата]
Результат: tg_<канал>.json со списком {ch, id, date, views, text, links}. Ссылка на пост: https://t.me/<канал>/<id>.
"""
import re,html,json,sys,urllib.request,time
def fetch(ch,before=None):
    u='https://t.me/s/'+ch+(('?before=%d'%before) if before else '')
    import subprocess
    return subprocess.run(['curl','-sL','-m','30','-A','Mozilla/5.0',u],capture_output=True).stdout.decode('utf-8','replace')
def parse(h):
    out=[]
    for blk in h.split('tgme_widget_message_wrap')[1:]:
        m=re.search(r'data-post="([^"]+)/(\d+)"',blk)
        if not m: continue
        t=re.search(r'<div class="tgme_widget_message_text[^"]*"[^>]*>(.*?)</div>\s*(?:<div class="tgme_widget_message_(?:footer|reactions|link_preview)|<a class="tgme_widget_message_link_preview|</div>)',blk,re.S)
        txt=''
        if t:
            raw=t.group(1)
            links=re.findall(r'href="(https?://[^"]+)"',raw)
            txt=html.unescape(re.sub(r'<[^>]+>','',re.sub(r'<br\s*/?>','\n',raw))).strip()
        else: links=[]
        d=re.search(r'datetime="([^"]+)"',blk)
        v=re.search(r'tgme_widget_message_views">([^<]+)',blk)
        out.append({'ch':m.group(1),'id':int(m.group(2)),'date':d.group(1)[:10] if d else '','views':v.group(1) if v else '','text':txt,'links':[l for l in links if 't.me/' not in l][:3]})
    return out
since=sys.argv[2]; ch=sys.argv[1]; posts={}; before=None
for _ in range(60):
    ps=parse(fetch(ch,before))
    if not ps: break
    for p in ps: posts[p['id']]=p
    mn=min(p['id'] for p in ps); dates=[p['date'] for p in ps if p['date']]
    if dates and min(dates)<since: break
    before=mn; time.sleep(0.6)
res=sorted([p for p in posts.values() if p['date']>=since],key=lambda p:p['id'])
import os
out=os.path.join(sys.argv[3] if len(sys.argv)>3 else '.', 'tg_%s.json'%ch)
json.dump(res,open(out,'w',encoding='utf-8'),ensure_ascii=False,indent=0)
print(ch,len(res),res[0]['date'] if res else '',res[-1]['date'] if res else '',sum(1 for p in res if len(p['text'])>80),'with text')
