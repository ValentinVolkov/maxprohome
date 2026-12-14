from pathlib import Path
import hashlib
p=Path('bot.py')
s=p.read_bytes()
assert hashlib.sha256(s).hexdigest()=='73a60d969a3d18812fd4768338a661110d24acb2cbd26f97413a459b0cb01e43'
s=s.decode().replace('import editor\n','import editor, telegram_oidc\n',1)
i=s.index("    if t['op']=='exchange' and t.get('action') in ('begin','poll'):")
s=s[:i]+"""    if t['op']=='exchange' and t.get('action')=='widget_begin':
        return telegram_oidc.challenge(t['token'],now)
    if t['op']=='exchange' and t.get('action')=='widget_finish':
        user=telegram_oidc.verify(db,t,now)
        if not user:return None
        uid=user['id']
        tginfo(db,user)
    el"""+s[i+4:]
s=s.replace('result=dict(closed=', 'result=dict(widget=True,closed=')
Path('bot.next').write_text(s)
