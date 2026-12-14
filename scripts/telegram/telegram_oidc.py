"""AS4 Telegram Login, using the default RS256 signing algorithm."""
import hashlib
import hmac
import os
import re
import jwt

ISSUER = 'https://oauth.telegram.org'
KEYS = jwt.PyJWKClient(ISSUER + '/.well-known/jwks.json', timeout=5)

def challenge(binding, stamp):
    token = os.environ['BOT_TOKEN']
    audience = token.split(':',1)[0]
    if not re.fullmatch('[1-9][0-9]{3,15}', audience) or not re.fullmatch('[a-f0-9]{64}', binding):
        raise ValueError('bad configuration')
    data = f'as4-login-v1:{binding}:{stamp}'.encode()
    return dict(client_id=int(audience), stamp=stamp, nonce=hmac.digest(token.encode(), data, 'sha256').hex())

def verify(db, task, now):
    stamp = task.get('stamp')
    raw = task.get('id_token')
    if type(stamp) is not int or not 0 <= now-stamp <= 600 or not isinstance(raw,str) or len(raw)>10000:
        return None
    cfg = challenge(task['token'],stamp)
    try:
        header = jwt.get_unverified_header(raw)
        if header.get('alg')!='RS256' or not header.get('kid'):return None
        key = KEYS.get_signing_key(header['kid']).key
        claims = jwt.decode(raw,key,algorithms=['RS256'],issuer=ISSUER,audience=str(cfg['client_id']),
                            options={'require':['exp','iat','iss','aud','sub','nonce','id'],'strict_aud':True})
    except (jwt.PyJWTError, ValueError, TypeError, OSError):
        return None
    if claims['nonce'] != cfg['nonce'] or int(claims['iat']) < stamp-30:return None
    uid = claims['id']
    if type(uid) is not int or not 0<uid<2**52:return None
    digest = hashlib.sha256(('login:'+cfg['nonce']).encode()).hexdigest()
    if not db.execute('INSERT OR IGNORE INTO login_codes VALUES(?,?,?)',(digest,0,stamp+620)).rowcount:return None
    return dict(id=uid, first_name=str(claims.get('name') or '')[:100],photo_url=str(claims.get('picture') or ''))
