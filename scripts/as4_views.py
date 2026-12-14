"""Private-chat calendar, published prices and project photos."""
import base64, calendar, datetime as dt, io, json, os, re, secrets, time, urllib.request
from urllib.error import HTTPError

cache = {}

def fetch(url, limit):
    with urllib.request.urlopen(url,timeout=6) as res:
        data=res.read(limit+1)
    if len(data)>limit: raise ValueError('size')
    return data

def albums(site, changes):
    if time.monotonic() >= cache.get('until',0):
        raw=fetch(site+'assets/js/drive-projects.js',8000000).decode()
        projects=json.loads(raw.split('=',1)[1].strip().rstrip(';'))
        cache.update(until=time.monotonic()+300, projects=projects)
    groups={}
    for p in cache['projects']:
        groups.setdefault(p['title'],[]).extend(i['full'] for i in p['images'])
    result={}
    for name in dict.fromkeys([*groups,*changes]):
        g=changes.get(name,{})
        title=g.get('title',name).strip()
        pics=list(g.get('photos',[]))
        pics.extend(site+x for x in groups.get(name,[]) if x not in g.get('hidden',[]) and re.fullmatch(r'assets/images/drive/full/[\w-]+\.webp',x))
        if pics: result.setdefault(title.lower(),(title,[]))[1].extend(pics)
    return list(result.values())

def photo(src,uid,mid,caption,markup):
    if src.startswith('data:image/jpeg;base64,'):
        data=base64.b64decode(src.split(',',1)[1])
    else:
        from PIL import Image
        im=Image.open(io.BytesIO(fetch(src,12000000)))
        im.thumbnail((1800,1800))
        out=io.BytesIO()
        im.convert('RGB').save(out,'JPEG',quality=87)
        data=out.getvalue()
    fields=dict(chat_id=uid,reply_markup=json.dumps(markup))
    if mid:
        fields.update(message_id=mid,media=json.dumps(dict(type='photo',media='attach://photo',caption=caption)))
    else: fields.update(caption=caption)
    boundary=secrets.token_hex(20)
    body=bytearray()
    for k,v in fields.items():
        body.extend(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
    body.extend(f'--{boundary}\r\nContent-Disposition: form-data; name="photo"; filename="as4.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'.encode())
    body.extend(data)
    body.extend(f'\r\n--{boundary}--\r\n'.encode())
    url='https://api.telegram.org/bot'+os.environ['BOT_TOKEN']+('/editMessageMedia' if mid else '/sendPhoto')
    req=urllib.request.Request(url,bytes(body),{'Content-Type':'multipart/form-data; boundary='+boundary})
    with urllib.request.urlopen(req,timeout=10) as res: res.read()

def agenda(b,db,cmd):
    today=b.today()
    delta=dt.timedelta
    if cmd.startswith('month:'):
        first=dt.date.fromisoformat(cmd[6:]).replace(day=1)
        title='Январь Февраль Март Апрель Май Июнь Июль Август Сентябрь Октябрь Ноябрь Декабрь'.split()[first.month-1]
        busy={r[0] for r in db.execute('SELECT day FROM day_notes UNION SELECT day FROM visits JOIN jobs ON job=id WHERE stage<2')}
        rows=[[('‹','month:'+str(first-delta(days=1))),('Сегодня','today'),('›','month:'+str(first+delta(days=32)))]]
        rows.append([(x,'blank') for x in 'Пн Вт Ср Чт Пт Сб Вс'.split()])
        for week in calendar.Calendar().monthdatescalendar(first.year,first.month):
            rows.append([(('•' if str(d) in busy else '')+str(d.day),'day:'+str(d)) if d.month==first.month else ('·','blank') for d in week])
        return f'{title} {first.year}\n• Есть визит или заметка. Выберите день.',rows
    day=dt.date.fromisoformat(cmd[4:]) if cmd.startswith('day:') else today+delta(days=int(cmd=='tomorrow'))
    iso=str(day)
    prefix={-1:'Вчера',0:'Сегодня',1:'Завтра',2:'Послезавтра'}.get((day-today).days,'План дня')
    weekday='понедельник вторник среда четверг пятница суббота воскресенье'.split()[day.weekday()]
    lines=[f'{prefix} · {weekday}, {b.datefmt(iso)} · МСК']
    if b.closed(db,iso): lines.append('Запись закрыта')
    note=db.execute('SELECT body FROM day_notes WHERE day=?',(iso,)).fetchone()
    if note: lines.append('Заметка\n'+note[0])
    visits=db.execute('SELECT job,slot,approved FROM visits JOIN jobs ON job=id WHERE day=? AND stage<2 ORDER BY slot,job',(iso,)).fetchall()
    if visits: lines.append('Визиты · '+str(len(visits))+'\n'+'\n'.join(f'{s} · №{i} · '+('подтверждён' if ok else 'ожидает подтверждения') for i,s,ok in visits))
    if not note and not visits: lines.append('Визитов и заметок нет.')
    prev,nxt=day-delta(days=1),day+delta(days=1)
    rows=[[('‹ '+prev.strftime('%d.%m'),'day:'+str(prev)),('Месяц','month:'+iso),(nxt.strftime('%d.%m')+' ›','day:'+str(nxt))],
          [(('✓ ' if day==today else '')+'Сегодня','today'),(('✓ ' if day==today+delta(days=1) else '')+'Завтра','tomorrow')]]
    return '\n\n'.join(lines)[:4000],rows

def dispatch(b,db,u):
    cb=u.get('callback_query',{})
    m=cb.get('message') or u.get('message',{})
    uid=(cb or m).get('from',{}).get('id')
    if not uid or m.get('chat',{}).get('type')!='private' or m['chat']['id']!=uid:return False
    if cb:
        if not cb.get('data','').startswith('as4:'):return False
        cmd=cb['data'][4:]
    else:
        text=m.get('text','').replace('\ufe0f','').strip().lower()
        cmd={'📆 сегодня':'today','🗓 завтра':'tomorrow','/today':'today','/tomorrow':'tomorrow','/calendar':'calendar','💰 цены':'prices','/prices':'prices','🖼 работы':'works','/works':'works'}.get(text)
        if not cmd:return False
    def keys(rows):
        return {'inline_keyboard':[[dict(text=t,callback_data='as4:'+v) for t,v in row] for row in rows]}
    def show(text,rows):
        kw=dict(chat_id=uid,text=text,reply_markup=keys(rows))
        if cb and not m.get('photo'):
            try:return b.api('editMessageText',message_id=m['message_id'],**kw)
            except HTTPError as e:
                if e.code==400 and b'not modified' in e.read():return
        b.api('sendMessage',**kw)
    try:
        if cb:
            try:b.api('answerCallbackQuery',callback_query_id=cb['id'])
            except Exception:pass
        if cmd=='blank':return True
        if cmd.startswith(('day:','month:')) or cmd in ('today','tomorrow','calendar'):
            if uid!=b.ADMIN:return True
            if cmd=='calendar':cmd='month:'+str(b.today())
            show(*agenda(b,db,cmd))
            return True
        row=db.execute('SELECT body FROM revisions ORDER BY id DESC LIMIT 1').fetchone()
        content=json.loads(row[0]) if row else b.editor.INITIAL
        if cmd=='prices' or cmd.startswith('price:'):
            groups={}
            for p in content['prices']:
                if p['visible']: groups.setdefault(p['category'],[]).append(p)
            if cmd=='prices':
                show('Цены на работы · выберите раздел', [[(name[:60],f'price:{i}:0')] for i,name in enumerate(groups)])
            else:
                i,n=map(int,cmd.split(':')[1:])
                name=list(groups)[i]
                items=groups[name]
                lines=[p['name']+' — '+format(p['price'],',').replace(',',' ')+' ₽ / '+p['unit'] for p in items[n:n+8]]
                nav=[(label,f'price:{i}:{j}') for label,j in [('‹ Назад',n-8),('Далее ›',n+8)] if 0<=j<len(items)]
                show(name+'\n\n'+'\n\n'.join(lines),([nav] if nav else [])+[[('Все цены','prices')]])
        elif cmd=='works' or cmd.startswith('pic:'):
            projects=albums(b.SITE,content.get('gallery',{}))
            if cmd=='works':
                show('Выполненные работы · выберите проект' if projects else 'Пока нет фотографий', [[(name[:50]+f' · {len(pics)}',f'pic:{i}:0')] for i,(name,pics) in enumerate(projects)])
            else:
                i,n=map(int,cmd.split(':')[1:])
                name,pics=projects[i]
                count=len(pics)
                rows=[[('‹ Назад',f'pic:{i}:{(n-1)%count}'),('Далее ›',f'pic:{i}:{(n+1)%count}')]] if count>1 else []
                rows.append([('Все проекты','works')])
                photo(pics[n],uid,m.get('message_id') if m.get('photo') else None,f'{name} · {n+1} / {count}',keys(rows))
    except Exception as e:
        print('AS4 view',type(e).__name__,flush=True)
        try:b.api('sendMessage',chat_id=uid,text='Не удалось открыть раздел. Выберите его заново в меню.')
        except Exception:pass
    return True
