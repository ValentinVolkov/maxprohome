#!/bin/bash
set -euo pipefail
umask 022
cd /opt/maxremont
base=https://raw.githubusercontent.com/ValentinVolkov/maxprohome/421deca88068bfacd1443605b5c1be709723f8ec/scripts/telegram
check(){ echo "$1  $2" | sha256sum -c -; }
check 73a60d969a3d18812fd4768338a661110d24acb2cbd26f97413a459b0cb01e43 bot.py
systemctl is-active --quiet maxremont
systemctl start maxremont-backup
stage=$(mktemp -d /opt/maxremont/widget.XXXXXXXX)
chmod 755 "$stage"
cp -p bot.py "$stage/bot.py"
cd "$stage"
curl -fsSL "$base/integrate.py" -o integrate.py
curl -fsSL "$base/telegram_oidc.py" -o telegram_oidc.py
check e458ff42737dfc06e681de3cc0e805eb25f9b29c855105a8e72bbfb95e47d3d6 integrate.py
check aa0fd5b0f55e96a2ce68e915b25ba1ea9ca87fcb0f9a4d6436b7ba561e209028 telegram_oidc.py
/usr/bin/python3 -B integrate.py
check 52b76623a7add3f33771c8dc8eacdd80fc19be9d50b9e7b9ea92f87fea7543eb bot.next
/usr/bin/python3 -m py_compile bot.next
python_ver=$(/usr/bin/python3 -c "import sys;print(str(sys.version_info.major)+chr(46)+str(sys.version_info.minor))")
pip3 install --python-version "$python_ver" --disable-pip-version-check --only-binary=:all: --target deps 'PyJWT[crypto]>=2.10.1,<3'
chmod -R a+rX deps
printf 'import sys\nsys.path.insert(0,"%s/deps")\n' "$stage" > module
cat telegram_oidc.py >> module
install -m 644 module telegram_oidc.py
systemd-run --wait --pipe --collect -q -p User=maxremont -p DynamicUser=yes -p EnvironmentFile=/etc/maxremont.env -p WorkingDirectory="$stage" /usr/bin/python3 -B -c 'import telegram_oidc as t; assert t.challenge("a"*64,1)["client_id"]==9082920193;assert any(k.algorithm_name=="RS256" for k in t.KEYS.get_signing_keys());print("Telegram ID and keys OK")'
cd /opt/maxremont
test ! -e telegram_oidc.py
install -m 644 "$stage/telegram_oidc.py" telegram_oidc.py
rollback(){ trap - ERR; cp -p "$stage/bot.py" bot.py; mv telegram_oidc.py "$stage/failed.py"; systemctl restart maxremont; echo "Previous version restored"; exit 1; }
trap rollback ERR
chmod --reference=bot.py "$stage/bot.next"
mv "$stage/bot.next" bot.py
systemctl restart maxremont
sleep 12
systemctl is-active --quiet maxremont
test "$(systemctl show maxremont -p NRestarts --value)" = 0
trap - ERR
echo "AS4 Telegram Login installed"
