"""AS4 Telegram Login, using the default RS256 signing algorithm."""
import hashlib
import hmac
import os
import re
import jwt
import gzip
import io
import json
import urllib.request
import zlib

class TelegramKeys(jwt.PyJWKClient):
    def fetch_data(self):
        limit = 262144
        req = urllib.request.Request(self.uri, headers={'Accept-Encoding':'gzip, identity'})
        try:
            with urllib.request.urlopen(req, timeout=5) as response:
                raw = response.read(limit+1)
            if len(raw) > limit:
                raise ValueError('oversized response')
            if raw.startswith(bytes.fromhex('1f8b')):
                with gzip.GzipFile(fileobj=io.BytesIO(raw)) as stream:
                    raw = stream.read(limit+1)
            if len(raw) > limit:
                raise ValueError('oversized key set')
            data = json.loads(raw.decode('utf-8'))
            if not isinstance(data, dict) or not isinstance(data.get('keys'),list) or not data['keys']:
                raise ValueError('missing keys')
            jwt.PyJWKSet.from_dict(data)
        except (OSError, EOFError, zlib.error, ValueError, TypeError) as exc:
            raise jwt.PyJWKClientError('Cannot load Telegram keys') from exc
        if self.jwk_set_cache is not None:
            self.jwk_set_cache.put(data)
        return data


ISSUER = 'https://oauth.telegram.org'
KEYS = TelegramKeys(ISSUER + '/.well-known/jwks.json', timeout=5)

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
