"""names_util.py - matching of club and player names that sources spell differently."""
import re, unicodedata
SPECIAL = str.maketrans({'ø': 'o', 'Ø': 'O', 'đ': 'd', 'Đ': 'D', 'ð': 'd', 'ł': 'l', 'Ł': 'L', 'ß': 'ss', 'æ': 'ae', 'Æ': 'AE', 'œ': 'oe', 'ı': 'i', 'İ': 'I', 'þ': 'th', '’': "'", 'ə': 'a'})
def fold(s): return ''.join(c for c in unicodedata.normalize('NFD', s.translate(SPECIAL)) if not unicodedata.combining(c)).lower()
def slug(s): return re.sub(r'[^a-z0-9]+', '-', fold(s).replace("'", '')).strip('-')
STOP = {'fc', 'afc', 'cf', 'sc', 'ac', 'club', 'cd', 'ud', 'rc', 'rcd', 'sv', 'fk', 'sk', 'bk', 'if', 'the', 'de', 'ca', 'cp', 'as', 'ss', 'us', 'ssc', 'aj', 'ogc', 'kv', 'nk', 'ec', 'cr', 'se', 'clube', 'calcio', 'football', 'sad'}
def key(s):
    w = [x for x in re.sub(r'[^a-z0-9 ]+', ' ', fold(s).replace("'", '').replace('.', '')).split()]
    k = [x for x in w if x not in STOP and not re.fullmatch(r'(18|19|20)\d\d|0\d|\d', x)] or w
    return ' '.join(k)
def table(path):
    """Rows of a `|` table with optional [section] lines: yields (section, cells)."""
    sec = ''
    for line in open(path, encoding='utf8'):
        line = line.rstrip('\n')
        if not line.strip() or line.startswith('#'): continue
        if line.startswith('['): sec = line.strip('[] '); continue
        yield sec, [c.strip() for c in line.split('|')]
class Clubs:
    """Look a club up by any of its names, preferring the right country."""
    def __init__(self, rows): self.exact, self.loose = {}, {}; [self.add(*r) for r in rows]
    def add(self, cid, nat, names):
        for n in names:
            if n: self.exact.setdefault(fold(n), []).append((cid, nat)); self.loose.setdefault(key(n), []).append((cid, nat))
    def find(self, name, nat=None):
        for box, k in ((self.exact, fold(name)), (self.loose, key(name))):
            hits = [h for h in box.get(k, []) if not nat or h[1] == nat] or ([] if nat else box.get(k, []))
            if hits: return hits[0][0]
        return None
