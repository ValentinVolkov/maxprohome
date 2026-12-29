#!/usr/bin/env bash
# Read-only audit for the otdellinet Timeweb staging site.
# Does not display secrets, copy files, install packages or modify settings.
set -u
ROOT="/home/e/electromax/otdelkinet_django"
printf 'Staging directory: %s\n' "$ROOT"
if [ ! -d "$ROOT" ]; then echo "STAGING_DIR_NOT_FOUND"; exit 1; fi
cd "$ROOT" || exit 1
printf '\nTop-level entries:\n'
ls -la | sed -n '1,45p'
printf '\nPython paths and versions:\n'
for bin in python3 python3.10 python3.11 python3.12 python3.13; do
 if command -v "$bin" >/dev/null 2>&1; then "$bin" --version 2>&1; fi
done
printf '\nDjango installation files (names only):\n'
find . -maxdepth 3 -type f \( -name manage.py -o -name wsgi.py -o -name settings.py -o -name .htaccess -o -name pyvenv.cfg \) -print 2>/dev/null | sed -n '1,90p'
printf '\nPotential virtual environments (directory names only):\n'
find . -maxdepth 3 -type f -name pyvenv.cfg -print 2>/dev/null
printf '\nDocument root metadata:\n'
if [ -d public_html ]; then ls -ld public_html; else echo "NO_PUBLIC_HTML"; fi
printf '\nAUDIT_COMPLETE (no changes made)\n'
