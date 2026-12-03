#!/usr/bin/env python3
"""Rename the site name people see (for example Apex -> Delta). Usage: python3 tools/rename.py Delta

Changes only the words people see. Keeps everything that saves or links stuff: lowercase keys like 'erika.kart.',
ids like 'erika', code names like ErikaAccess / ERIKA_GAME, the offline cache prefix 'erika-offline-', Firebase
settings, the repo name, and the music files (Erika.mp3 ...). Sponsor names like 'APEX TYRES' in Racing stay too.
"""
import re, sys, pathlib

NEW = sys.argv[1]; UP = NEW.upper()
OLD = ['Erika', 'Apex', 'Nova']                                          # every old site name
root = pathlib.Path(__file__).resolve().parent.parent
files = [p for p in root.iterdir() if p.suffix in ('.html', '.js', '.css', '.webmanifest', '.md', '.rules')] + [root / 'tools' / 'make-moto.py']
MUSIC = r'(?!\.{1,2}(mp3|m4a|ogg|wav))'                         # music file names: keep
KEEP = r'(?!\s+(TYRES|RACING SLICK))(?! {2}RACING SLICK)'        # Racing sponsor 'APEX TYRES' and the tyre text: keep
for p in files:
    if p.name in ('firebase-config.js',) or not p.exists():
        continue
    s = o = p.read_text(encoding='utf-8')
    s = re.sub(r'\b(the )?Erika song\b', lambda m: (m.group(1) or '') + 'theme song', s)
    for old in OLD:
        s = re.sub(r'\b' + old + r'\b' + MUSIC, NEW, s)
        s = re.sub(r'\b' + old.upper() + r'\b' + MUSIC + KEEP, UP, s)
    if s != o:
        p.write_text(s, encoding='utf-8')
        print(p.name, sum(1 for a, b in zip(o.splitlines(), s.splitlines()) if a != b), 'lines')
