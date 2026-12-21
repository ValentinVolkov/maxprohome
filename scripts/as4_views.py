"""Private-chat calendar, published prices and project photos."""
import base64, calendar, datetime as dt, io, json, os, re, secrets, time, urllib.request
from urllib.error import HTTPError

cache = {}
import gzip
from functools import lru_cache

def read_payload(response, limit=16777216):
    raw=response.read(limit+1)
    if len(raw)>limit:raise ValueError('response too large')
    if raw.startswith(b'\x1f\x8b'):
        with gzip.GzipFile(fileobj=io.BytesIO(raw)) as stream:
            raw=stream.read(limit+1)
        if len(raw)>limit:raise ValueError('response too large')
    return raw

def api_result(response):
    payload=json.loads(read_payload(response))
    if not payload.get('ok'):raise ValueError('Telegram error')
    return payload['result']

def unchanged(error):
    return error.code==400 and b'not modified' in error.read(4096)

def trace(action,err=None):
    print("AS4-nav",action,type(err).__name__ if err else "ok",getattr(err,'code',0),flush=True)


def fetch(url, limit):
    with urllib.request.urlopen(url,timeout=6) as res:
        data=read_payload(res,limit)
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

@lru_cache(maxsize=10)
def jpeg(src):
    if src.startswith('data:image/jpeg;base64,'):
        data=base64.b64decode(src.split(',',1)[1])
    else:
        from PIL import Image
        im=Image.open(io.BytesIO(fetch(src,12000000)))
        im.thumbnail((1800,1800))
        out=io.BytesIO()
        im.convert('RGB').save(out,'JPEG',quality=87)
        data=out.getvalue()
    return data

def photo(src,uid,mid,caption,markup):
    data=jpeg(src)
    fields=dict(chat_id=uid,reply_markup=json.dumps(markup))
    if mid:
        fields.update(message_id=mid,media=json.dumps(dict(type='photo',media='attach://upload',caption=caption)))
    else: fields.update(caption=caption)
    boundary=secrets.token_hex(20)
    body=bytearray()
    for k,v in fields.items():
        body.extend(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
    upload='upload' if mid else 'photo'
    body.extend(f'--{boundary}\r\nContent-Disposition: form-data; name="{upload}"; filename="as4.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'.encode())
    body.extend(data)
    body.extend(f'\r\n--{boundary}--\r\n'.encode())
    url='https://api.telegram.org/bot'+os.environ['BOT_TOKEN']+('/editMessageMedia' if mid else '/sendPhoto')
    req=urllib.request.Request(url,bytes(body),{'Content-Type':'multipart/form-data; boundary='+boundary})
    try:
        with urllib.request.urlopen(req,timeout=15) as res:api_result(res)
    except HTTPError as exc:
        if unchanged(exc):return
        if not mid or exc.code!=400:raise
        trace('photo-resend',exc)
        return photo(src,uid,None,caption,markup)

def menu(admin):
    rows = [[('📅 Занятость','calendar'),('📞 Контакты','contacts')],
            [('🖼 Работы','works'),('💰 Цены','prices')]]
    return {'inline_keyboard': [[dict(text=t,callback_data='otdelki:'+v) for t,v in row] for row in rows]}

def main_menu(b, uid):
    markup=menu(uid==b.ADMIN)
    label='📋 Очередь' if uid==b.ADMIN else '👤 Личный кабинет'
    markup['inline_keyboard'].insert(0,[dict(text=label,web_app=dict(url=b.WEB+'?mini=1'))])
    return markup

def reload_menu(b, uid):
    try:
        configure_commands(b)
    except Exception as exc:
        trace('commands',exc)
    # Telegram requires a separate message to remove a persistent reply keyboard.
    b.api('sendMessage',chat_id=uid,text='Обновляю меню Otdelki.',reply_markup=dict(remove_keyboard=True))
    b.api('sendMessage',chat_id=uid,text='Главное меню Otdelki',reply_markup=main_menu(b,uid))

def configure_commands(b):
    if time.monotonic()<cache.get('commands_until',0):return
    commands=[dict(command='reload',description='Перезагрузить')]
    for scope in ('default','all_private_chats'):
        b.api('setMyCommands',commands=commands,scope=dict(type=scope))
    cache['commands_until']=time.monotonic()+86400

def slots(b,db,day):
    if b.closed(db,day):return []
    taken={x[0] for x in db.execute('SELECT slot FROM visits JOIN jobs ON job=id WHERE stage<2 AND approved=1 AND day=?',(day,))}
    return [] if 'Любое время' in taken else [s for s in b.GROUPS[-1][:-1] if s not in taken]

def schedule(b,db,cmd,staff):
    today=b.today()
    delta=dt.timedelta
    if cmd.startswith('months:'):
        year=int(cmd.split(':',1)[1])
        if not 2000 <= year <= 2100:raise ValueError('year')
        names='Январь Февраль Март Апрель Май Июнь Июль Август Сентябрь Октябрь Ноябрь Декабрь'.split()
        rows=[[('‹','months:'+str(max(2000,year-1))),(str(year),'blank'),('›','months:'+str(min(2100,year+1)))]]
        for i in range(0,12,3):
            rows.append([(names[m-1],'month:'+str(dt.date(year,m,1))) for m in range(i+1,i+4)])
        rows.append([('Текущий месяц','calendar')])
        return f'Выберите месяц · {year}',rows
    if cmd.startswith('month:'):
        first=dt.date.fromisoformat(cmd[6:]).replace(day=1)
        title=b.MONTH[first.month-1]
        marks=set()
        if staff:
            marks={r[0] for r in db.execute('SELECT day FROM day_notes UNION SELECT day FROM visits JOIN jobs ON job=id WHERE stage<2 AND approved=0')}
        next_month=(first.replace(day=28)+delta(days=4)).replace(day=1)
        rows=[[('‹','month:'+str(first-delta(days=1))),(title+' '+str(first.year),'months:'+str(first.year)),('›','month:'+str(next_month))],
              [('Все месяцы','months:'+str(first.year)),('Текущий месяц','calendar')]]
        rows.append([(x,'blank') for x in 'Пн Вт Ср Чт Пт Сб Вс'.split()])
        def cell(d):
            if d.month!=first.month:return ('·','blank')
            iso=str(d)
            if not staff and not b.valid(iso):return (str(d.day),'unavailable')
            free=slots(b,db,iso)
            badge='🔴' if not free else '🟡' if len(free)<4 else '🟢'
            return (badge+str(d.day)+('•' if iso in marks else ''),'day:'+iso)
        for week in calendar.Calendar().monthdatescalendar(first.year,first.month):
            rows.append([cell(d) for d in week])
        text=f'Занятость · {title} {first.year}\n🟢 Свободно   🟡 Частично   🔴 Закрыто или занято'
        text+='\n• Заметка или заявка на подтверждении' if staff else '\nДаты без метки недоступны для записи.'
        return text+'\nВыберите день, чтобы увидеть время.',rows
    day=dt.date.fromisoformat(cmd[4:])
    iso=str(day)
    if not staff and not b.valid(iso):return schedule(b,db,'month:'+str(today),False)
    weekday='понедельник вторник среда четверг пятница суббота воскресенье'.split()[day.weekday()]
    lines=[f'{weekday.capitalize()}, {b.datefmt(iso)} · МСК']
    free=slots(b,db,iso)
    lines.append('Запись закрыта' if b.closed(db,iso) else 'Свободно · '+', '.join(free) if free else 'Нет свободного времени')
    if staff:lines.extend(b.plans(db,iso))
    rows=[[(label,value) for label,value in [('‹','day:'+str(day-delta(days=1))),('Календарь','month:'+iso),('›','day:'+str(day+delta(days=1)))]]]
    return '\n\n'.join(lines)[:3900],rows

def contact(b,db,uid,m,cmd,cb):
    staff=uid==b.ADMIN
    if not cb and cmd in ('reset','contacts','/start','/menu'):
        with db:
            db.execute('UPDATE clients SET draft=NULL WHERE uid=? AND (draft LIKE ? OR ?)',(uid,'contact:%',int(cmd!='contacts')))
        if cmd in ('/start','/menu'):return False
    if cmd=='reset':
        reload_menu(b,uid)
    elif cmd=='contacts':
        rows=[[dict(text='Переписка с клиентами' if staff else 'Мой чат',web_app=dict(url=b.WEB+'?mini=1&chat=1'))],
              [dict(text='Контакты на сайте',url=b.SITE+'#contact')]]
        if not staff:rows.insert(0,[dict(text='Написать мастеру',callback_data='as4:write')])
        b.api('sendMessage',chat_id=uid,text='Контакты AS4',reply_markup=dict(inline_keyboard=rows))
    elif cmd=='write' and cb and not staff:
        with db:
            db.execute('INSERT OR IGNORE INTO clients(uid) VALUES(?)',(uid,))
            db.execute('UPDATE clients SET draft=? WHERE uid=?',('contact:'+str(int(time.time())+600),uid))
        b.api('sendMessage',chat_id=uid,text='Отправьте вопрос мастеру одним текстовым сообщением в течение 10 минут. Отмена — /cancel',reply_markup=dict(force_reply=True,input_field_placeholder='Ваш вопрос'))
    else:return False
    return True

def receive(b,db,uid,m,cmd):
    row=db.execute('SELECT draft FROM clients WHERE uid=? AND draft LIKE ?',(uid,'contact:%')).fetchone()
    if not row:return False
    text=m.get('text','').strip()
    with db:
        db.execute('UPDATE clients SET draft=NULL WHERE uid=?',(uid,))
        if cmd or text.startswith('/') or text in ('📅 Записаться','🌐 Приложение','👤 Кабинет','🏠 Меню','📋 Очередь'):
            if text!='/cancel':return False
            msg='Отправка отменена.'
        elif int(row[0].split(':')[1])<time.time():msg='Время истекло. Снова нажмите «Написать мастеру».'
        elif not text or len(text)>1500:
            db.execute('UPDATE clients SET draft=? WHERE uid=?',(row[0],uid))
            msg='Нужен текст до 1500 символов. Повторите или нажмите /cancel.'
        else:
            db.execute('INSERT INTO chats(client,staff,body,stamp) VALUES(?,0,?,?)',(uid,text,int(time.time())))
            db.execute('INSERT INTO outgoing(uid,msg,buttons) VALUES(?,?,?)',(b.ADMIN,'Сообщение от клиента · '+str(uid)+'\n'+text,json.dumps([['Открыть кабинет','web']])))
            msg='Сообщение сохранено. Ответ появится в чате личного кабинета.'
    b.api('sendMessage',chat_id=uid,text=msg,reply_markup=main_menu(b,uid))
    return True

def dispatch(b,db,u):
    cb=u.get('callback_query',{})
    m=cb.get('message') or u.get('message',{})
    uid=(cb or m).get('from',{}).get('id')
    if not uid or m.get('chat',{}).get('type')!='private' or m['chat']['id']!=uid:return False
    if cb:
        if not cb.get('data','').startswith(('as4:','otdelki:')):return False
        cmd=cb['data'].split(':',1)[1]
    else:
        text=m.get('text','').replace('\ufe0f','').strip().lower()
        word=text.split(' ',1)[-1] if text and not text[0].isalnum() and not text.startswith('/') else text
        cmd={'сегодня':'calendar','завтра':'calendar','занятость':'calendar','календарь':'calendar','/calendar':'calendar','цены':'prices','/prices':'prices','работы':'works','/works':'works','контакты':'contacts','/contacts':'contacts','перезапустить':'reset','перезагрузить':'reset','/reload':'reset','/restart':'reset','/start':'/start','/menu':'/menu'}.get(word)
        if uid!=b.ADMIN and receive(b,db,uid,m,cmd):return True
        if not cmd:return False
    def keys(rows):
        return {'inline_keyboard':[[dict(text=t,callback_data='otdelki:'+v) for t,v in row] for row in rows]}
    def show(text,rows):
        kw=dict(chat_id=uid,text=text,reply_markup=keys(rows))
        if cb and not m.get('photo'):
            try:return b.api('editMessageText',message_id=m['message_id'],**kw)
            except HTTPError as e:
                if unchanged(e):return
                if e.code!=400:raise
                trace('text-resend',e)
        b.api('sendMessage',**kw)
    try:
        if cb:
            hint={'blank':'Выберите число в календаре','unavailable':'Запись открыта с завтрашнего дня на 180 дней','pic':'Открываю фото…','calendar':'Текущий месяц'}.get(cmd.split(':')[0])
            trace('tap-'+cmd.split(':')[0] if cmd.split(':')[0] in ('day','month','calendar','pic','works','blank','unavailable') else 'tap')
            try:b.api('answerCallbackQuery',callback_query_id=cb['id'],**({'text':hint} if hint else {}))
            except Exception as exc:trace('ack',exc)
        if cmd in ('blank','unavailable'):return True
        if cmd in ('reset','/menu','/start'):
            contact(b,db,uid,m,'/menu',False)
            reload_menu(b,uid)
            return True
        if contact(b,db,uid,m,cmd,cb):return True
        if cmd.startswith(('day:','month:','months:')) or cmd in ('today','tomorrow','calendar'):
            if cmd in ('today','tomorrow','calendar'):cmd='month:'+str(b.today())
            show(*schedule(b,db,cmd,uid==b.ADMIN))
            trace('calendar')
            return True
        row=db.execute('SELECT body FROM revisions ORDER BY id DESC LIMIT 1').fetchone()
        content=json.loads(row[0]) if row else b.editor.INITIAL
        if cmd=='prices' or cmd.startswith('price:'):
            groups={}
            for p in content['prices']:
                if p['visible']: groups.setdefault(p['category'],[]).append(p)
            if not cb:cmd='price:0:0'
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
            if not cb and projects:cmd='pic:0:0'
            if cmd=='works':
                show('Выполненные работы · выберите проект' if projects else 'Пока нет фотографий', [[(name[:50]+f' · {len(pics)}',f'pic:{i}:0')] for i,(name,pics) in enumerate(projects)])
            else:
                i,n=map(int,cmd.split(':')[1:])
                name,pics=projects[i]
                count=len(pics)
                rows=[[('‹ Назад',f'pic:{i}:{(n-1)%count}'),('Далее ›',f'pic:{i}:{(n+1)%count}')]] if count>1 else []
                if len(projects)>1:
                    rows.append([('‹ Проект',f'pic:{(i-1)%len(projects)}:0'),('Проект ›',f'pic:{(i+1)%len(projects)}:0')])
                rows.append([('Все проекты','works')])
                photo(pics[n],uid,m.get('message_id') if m.get('photo') else None,f'{name} · {n+1} / {count}',keys(rows))
                trace('photo')
    except Exception as e:
        trace('error',e)
        retry='calendar' if cmd.startswith(('day:','month:','calendar')) else 'works' if cmd.startswith(('pic:','works')) else 'prices' if cmd.startswith('price') else 'contacts'
        try:b.api('sendMessage',chat_id=uid,text='Не удалось открыть раздел.',reply_markup=keys([[('Открыть заново',retry)]]))
        except Exception:pass
    return True
