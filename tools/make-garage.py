#!/usr/bin/env python3
"""Build garage-data.js: the list of vehicles in every game, for the garage on the home page.

The home page does not load the games, so it cannot see their vehicle lists. This script reads each game file and writes
a small list (id, name, price, rank needed) for every game. After adding or renaming a vehicle in a game, run this again
from the repository root:

    python3 tools/make-garage.py
"""
import json, pathlib, re, sys

root = pathlib.Path(__file__).resolve().parent.parent
read = lambda f: (root / f).read_text(encoding='utf-8')


def block(text, start):
    """The text of the {...} or [...] that opens at the first `start` in text, braces balanced."""
    i = text.find(start)
    if i < 0:
        sys.exit(f'make-garage: could not find {start!r}')
    i = text.index(start[-1], i + len(start) - 1)
    pair = {'{': '}', '[': ']'}[text[i]]
    depth, j, q = 0, i, None
    while j < len(text):
        c = text[j]
        if q:
            if c == '\\': j += 1
            elif c == q: q = None
        elif c == '/' and text[j + 1] == '/': j = text.index('\n', j) - 1
        elif c == '/' and text[j + 1] == '*': j = text.index('*/', j) + 1
        elif c in '\'"`': q = c
        elif c in '{[': depth += 1
        elif c in '}]':
            depth -= 1
            if depth == 0: return text[i:j + 1]
        j += 1
    sys.exit(f'make-garage: {start!r} never closes')


def entries(body):
    """Top-level `key: { ... }` entries of an object literal, in order: [(key, text)]."""
    out, cur = [], None
    for line in body.split('\n')[1:]:
        m = re.match(r'^  (\w+): \{', line)
        if m:
            cur = [m.group(1), line]; out.append(cur)
        elif cur:
            cur[1] += '\n' + line
    return out


num = lambda t, k, d=0: int(float(m.group(1))) if (m := re.search(r'\b' + k + r': ([\d.]+)', t)) else d
name = lambda t: re.search(r"\bname: '((?:[^'\\]|\\.)*)'", t).group(1).replace("\\'", "'")


def catalog(text, start):
    out = []
    for key, t in entries(block(text, start)):
        if re.search(r'\bhidden: true', t): continue
        out.append([key, name(t), num(t, 'price'), num(t, 'rank')])
    return out


data = {}

# Air: names from the aircraft specs, prices from SIM.FLEET (FREE ones cost 0), groups give the order
air = read('air.html')
names = {}
for k, _, v in re.findall(r"\bid: '(\w+)',[^\n{}]{0,80}?\bname: (['\"])((?:(?!\2).)*)\2", air): names.setdefault(k, v.replace("\\'", "'"))
for k, v in re.findall(r"\['\w+', '(\w+)', '([^']+)', '", air): names.setdefault(k, v)   # floatplanes: [from, id, name, blurb, ...]
price = dict((k, int(v)) for k, v in re.findall(r'\b(\w+): (\d+)', block(air, 'const PRICE = {')))
for k in json.loads(block(air, 'const FREE = [').replace("'", '"')): price[k] = 0
ids = []
for g in re.findall(r"ids: \[([^\]]*)\]", block(air, 'const GROUPS = [')):
    ids += re.findall(r"'(\w+)'", g)
data['air'] = [[k, names.get(k, k), price.get(k, 0), 0] for k in dict.fromkeys(ids) if k in names]

# Racing: every car version; the first version of each class costs the class price
gp = read('gp.html')
cls_price = dict((k, int(v)) for k, v in re.findall(r'(\w+): (\d+)', re.search(r'  price: \{([^}]*)\}', gp).group(1)))
cars = []
for cls, body in re.findall(r'^  (\w+): (\[.*?^  \]),', block(gp, 'const VARIANTS = {'), re.S | re.M):
    for vid, t in re.findall(r"\{ id: '(\w+)'(.*?)(?=\n    \{ id: |\Z)", body, re.S):
        cars.append([vid, name(t), cls_price.get(cls, 0) if vid == cls else num(t, 'price'), 0])
data['race'] = cars

# Moto: the one GP bike
data['moto'] = [['road_moto', 'GP Bike 1000', 0, 0]]

data['boat'] = catalog(read('boat.html'), 'B.TYPES = {')
data['kart'] = catalog(read('kart.html'), 'const KARTS = {')
data['train'] = catalog(read('train.html'), 'const TRAINS = {')
data['rocket'] = catalog(read('rocket.html'), 'const ROCKETS = {')

for k, v in data.items():
    if not v: sys.exit(f'make-garage: no vehicles found for {k}')
    print(f'{k:7} {len(v):4} vehicles')

out = ('// Made by tools/make-garage.py from the game files: every vehicle as [id, name, price, rank needed]. Do not edit by hand.\n'
       'window.GARAGE_DATA = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
(root / 'garage-data.js').write_text(out, encoding='utf-8')
print(f'garage-data.js: {len(out) // 1024} KB')
