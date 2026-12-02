#!/usr/bin/env python3
"""One-time rename of the site name Erika to a new name (only words people can see).

Keeps everything that saves or links stuff: lowercase keys like 'erika.kart.', 'erikamoto.', ids like 'erika',
code names like ErikaAccess / ERIKA_GAME, the offline cache name, Firebase settings, and the music files.
Usage: python3 tools/rename.py Nova
"""
import re, sys, pathlib

NEW = sys.argv[1]
UP = NEW.upper()
root = pathlib.Path(__file__).resolve().parent.parent
files = [p for p in root.iterdir() if p.suffix in ('.html', '.js', '.css', '.webmanifest', '.md')] + [root / 'tools' / 'make-moto.py']
MUSIC = r'(?!\.{1,2}(mp3|m4a|ogg|wav))'   # 'Erika.mp3', 'ERIKA.mp3', 'Erika..mp3' are the music files: keep
total = 0
for p in files:
    if p.name in ('rename.py', 'firebase-config.js'):
        continue
    s = p.read_text(encoding='utf-8')
    o = s
    s = s.replace('the Erika song', 'the theme song')
    s = re.sub(r'\bErika\b' + MUSIC, NEW, s)
    s = re.sub(r'\bERIKA\b' + MUSIC, UP, s)
    if s != o:
        n = sum(1 for a, b in zip(o.splitlines(), s.splitlines()) if a != b)
        total += n
        p.write_text(s, encoding='utf-8')
        print(f'{p.name}: {n} lines')
print('total lines', total)
