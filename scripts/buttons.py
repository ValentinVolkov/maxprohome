"""Private Telegram chat controls for photo albums and daily schedules."""
import datetime as dt
import json
import re
import time

sessions = {}
types = [['Замер', 'Звонок', 'Встреча'], ['Закупка', 'Работы на объекте', 'Другое']]
home = ['🖼 Работы', '📅 Занятость', '🏠 Меню']


def remember(uid, **data):
    sessions[uid] = dict(data, expires=time.monotonic()+3600)


def dispatch(b, db, u):
    v = b.as4_views
    callback = u.get('callback_query', {})
    msg = callback.get('message') or u.get('message', {})
    uid = (callback or msg).get('from', {}).get('id')
    if not uid:
        return False
    if msg:
        chat = msg.get('chat', {})
        if chat.get('type') != 'private' or chat.get('id') != uid:
            return False
    elif not callback.get('inline_message_id'):
        return False
    staff = uid == b.ADMIN
    raw = msg.get('text','').strip() if not callback else ''
    data = callback.get('data', '')
    cmd = data[4:] if data.startswith('as4:') else ''
    state = sessions.get(uid, {})
    if state.get('expires',0) < time.monotonic():
        sessions.pop(uid,None)
        state = {}

    def send(text, rows):
        b.api('sendMessage',chat_id=uid,text=text,reply_markup=dict(
            keyboard=rows+[home],resize_keyboard=True,is_persistent=True))

    def menu(text):
        sessions.pop(uid,None)
        b.api('sendMessage',chat_id=uid,text=text,reply_markup=v.menu(staff))

    def album():
        row = db.execute('SELECT body FROM revisions ORDER BY id DESC LIMIT 1').fetchone()
        content = json.loads(row[0]) if row else b.editor.INITIAL
        projects = v.albums(b.SITE,content.get('gallery',{}))
        if not projects:
            return menu('В галерее пока нет фотографий.')
        i,n = map(int,cmd.split(':')[1:])
        i %= len(projects)
        name,pics = projects[i]
        n %= len(pics)
        rows = []
        if len(pics)>1:
            rows.append([('‹ Назад',i,(n-1)%len(pics)),('Далее ›',i,(n+1)%len(pics))])
        if len(projects)>1:
            rows.append([('‹ Проект',(i-1)%len(projects),0),('Проект ›',(i+1)%len(projects),0)])
        buttons = [[k for k,_,_ in row] for row in rows]
        choices = {k:f'pic:{a}:{j}' for row in rows for k,a,j in row}
        if buttons != state.get('buttons') or raw in (home[0],'/works'):
            send('Листайте фото и проекты кнопками внизу чата.',buttons)
        inline = [[dict(text=k,callback_data='as4:'+choices[k]) for k in row] for row in buttons]
        inline.append([dict(text='Все проекты',callback_data='as4:works')])
        mid = msg.get('message_id') if callback and msg.get('photo') else None
        v.photo(pics[n],uid,mid,f'{name} · {n+1} / {len(pics)}',dict(inline_keyboard=inline))
        remember(uid,choices=choices,buttons=buttons)

    def calendar(day, detail):
        iso = day.isoformat()
        detail = detail and (staff or b.valid(iso))
        label,rows = v.schedule(b,db,('day:' if detail else 'month:')+iso,staff)
        labels = ['‹ День','К месяцу','День ›'] if detail else ['‹ Месяц','Текущий месяц','Месяц ›']
        rows[0] = [(k,v) for k,(_,v) in zip(labels,rows[0])]
        if detail and staff:
            for pair in types:
                rows.append([(k,'add:'+k) for k in pair])
            label += '\nВыберите дело, чтобы добавить его на эту дату.'
        choices = {k:v for row in rows for k,v in row}
        choices.update({str(int(v[4:][-2:])):v for row in rows[2:] for k,v in row if v.startswith('day:')})
        remember(uid,choices=choices,day=iso)
        send(label,[[k for k,_ in row] for row in rows])

    def save():
        day,kind = state['pending']
        if not re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d(?: .{1,180})?',raw):
            send('Укажите время по Москве и описание. Например, 14:30 Кухня',[['Отмена']])
            return
        body = raw[:5]+' · '+kind+raw[5:]
        with db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT body FROM day_notes WHERE day=?',(day,)).fetchone()
            old = row[0] if row else ''
            new = (old+'\n'+body).strip()
            if body not in old.splitlines() and len(new)<=1500:
                db.execute('INSERT OR REPLACE INTO day_notes VALUES(?,?)',(day,new))
        if len(new)>1500 and body not in old.splitlines():
            send('Заметка заполнена. Сократите описание или выберите другой день.',[['Отмена']])
            return
        calendar(dt.date.fromisoformat(day),True)

    if callback and not cmd.startswith(('month:','day:','pic:','calendar','blank','unavailable')):
        if cmd in ('works','prices','contacts','write') or cmd.startswith('price:'):
            if not msg:
                callback['message'] = dict(chat=dict(id=uid,type='private'),photo=True)
        return v.dispatch(b,db,u)
    if callback:
        try:
            b.api('answerCallbackQuery',callback_query_id=callback['id'])
        except Exception as e:
            v.trace('ack',e)
    try:
        if not callback:
            if raw==home[2]:
                msg['text']='/menu'
                raw='/menu'
            if raw in (home[0],'/works',home[1],'/calendar'):
                cmd = 'calendar' if raw in (home[1],'/calendar') else 'pic:0:0'
                if not staff:
                    v.receive(b,db,uid,msg,cmd)
            elif raw in state.get('choices',{}):
                cmd = state['choices'][raw]
            elif staff and 'pending' in state and raw and not raw.startswith('/'):
                save()
                return True
            elif raw in ('‹ Назад','Далее ›','‹ Проект','Проект ›'):
                cmd='pic:0:0'
            elif raw in ('‹ Месяц','Месяц ›','Текущий месяц','К месяцу','‹ День','День ›'):
                cmd='calendar'
            else:
                if raw.startswith('/'):
                    sessions.pop(uid,None)
                return v.dispatch(b,db,u)
        if cmd.startswith('pic:'):
            album()
        elif staff and cmd.startswith('add:') and not callback:
            day = state['day']
            kind = cmd[4:]
            remember(uid,pending=(day,kind),choices={'Отмена':'day:'+day})
            send(kind+' · '+b.datefmt(day)+' · МСК. Введите время и описание, например 14:30 Кухня',[['Отмена']])
        elif cmd in ('blank','unavailable'):
            b.api('sendMessage',chat_id=uid,text='Выберите дату с цветной отметкой.')
        elif cmd=='calendar':
            calendar(b.today(),False)
        elif cmd.startswith(('day:','month:')):
            calendar(dt.date.fromisoformat(cmd.split(':')[1]),cmd.startswith('day:'))
        else:
            return v.dispatch(b,db,u)
    except Exception as e:
        v.trace('navigation',e)
        menu('Не удалось открыть раздел. Попробуйте ещё раз.')
    return True
