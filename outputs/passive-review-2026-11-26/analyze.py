import csv
import difflib
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).parent
REPO = HERE.parent.parent / 'pokerogue-beta'
SOURCE = Path('C:/Users/Daniel/.codex/attachments/df22dc72-34e0-413d-af84-6ce2d86cb50f/Pasted text.txt')
data = json.loads((HERE / 'current-data.json').read_text(encoding='utf-8'))
species = data['species']
abilities = {a['id']: a for a in data['abilities']}

def norm(value):
    value = unicodedata.normalize('NFKD', value).encode('ascii', 'ignore').decode() if not any(x in value for x in ['♀', '♂']) else value.replace('♀', ' female ').replace('♂', ' male ')
    value = value.lower().replace('_', ' ').replace("'", '').replace('\u2019', '')
    value = value.replace('g-max', 'gigantamax').replace('g max', 'gigantamax')
    value = re.sub(r'\b(alola|galar|hisui|paldea)\b', lambda m: {'alola':'alolan','galar':'galarian','hisui':'hisuian','paldea':'paldean'}[m[0]], value)
    value = value.replace('!', ' exclamation ').replace('?', ' question ')
    value = re.sub(r'[^a-z0-9 ]', ' ', value)
    return ' '.join(sorted(value.split()))

aliases = defaultdict(list)
def add_alias(text, s):
    key = norm(text)
    if s not in aliases[key]:
        aliases[key].append(s)

for s in species:
    base = s['symbol'].replace('_', ' ').title()
    if s['formIndex'] == 0:
        add_alias(base, s)
        if s['id'] <= 1025:
            add_alias(s['name'], s)
    for form in [s['formName'], s['formKey']]:
        if form:
            for name in [base] + ([s['name']] if s['id'] <= 1025 else []):
                add_alias(name + ' ' + form, s)
                # Form/forme/mode are descriptive suffixes in the supplied table.
                shortened = re.sub(r'\b(Forme?|Mode)\b', '', form, flags=re.I).strip()
                if shortened:
                    add_alias(name + ' ' + shortened, s)

ability_by_name = defaultdict(list)
for a in data['abilities']:
    for name in [a['name'], a['symbol']]:
        if a not in ability_by_name[norm(name)]:
            ability_by_name[norm(name)].append(a)

with SOURCE.open(encoding='utf-8-sig', newline='') as f:
    source_rows = [(line, r) for line, r in enumerate(csv.DictReader(f, delimiter='\t'), 2) if r.get('Pokemon', '').strip()]
duplicates = Counter(norm(r['Pokemon']) for _, r in source_rows)
locations = {}
for file in (REPO / 'src/data/balance/species').glob('*.ts'):
    for line, text in enumerate(file.read_text(encoding='utf-8').splitlines(), 1):
        m = re.search(r'SpeciesData\[SpeciesId\.(\w+)\] =', text)
        if m:
            locations[m[1]] = f'{file.relative_to(REPO).as_posix()}:{line}'

manual = json.loads((HERE / 'aliases.json').read_text()) if (HERE / 'aliases.json').exists() else {}
rows = []
unmatched = []
matched_keys = set()
mechanic_sensitive = {'BATTLE_BOND', 'ICE_FACE', 'DISGUISE', 'STANCE_CHANGE', 'FORECAST', 'FLOWER_GIFT', 'ZEN_MODE', 'SCHOOLING', 'SHIELDS_DOWN', 'POWER_CONSTRUCT', 'HUNGER_SWITCH', 'GULP_MISSILE', 'ZERO_TO_HERO', 'TERA_SHIFT', 'MULTITYPE', 'RKS_SYSTEM'}
for source_line, row in source_rows:
    name = row['Pokemon'].strip()
    p1 = row['Passive (Last Updated 1.9.6, Update this manually)'].strip()
    p2 = row['Evil Passive 2'].strip()
    candidates = aliases.get(norm(name), [])
    note = []
    match_method = 'Name/form match'
    if name in manual:
        target = manual[name]
        candidates = [s for s in species if s['symbol'] == target[0] and s['formKey'] == target[1]]
        assert len(candidates) == 1, (name, target, candidates)
        match_method = 'Reviewed alias'
    s = candidates[0] if len(candidates) == 1 else None
    if not s:
        note.append('Ambiguous name/form' if candidates else 'No confirmed species/form match')
        unmatched.append({'name':name, 'candidates': [(c['symbol'], c['formKey']) for c in candidates], 'suggestions': difflib.get_close_matches(norm(name), aliases, n=3, cutoff=.65)})
    if duplicates[norm(name)] > 1:
        note.append('Duplicate source name; reconcile both rows before changing')
    if not p2:
        note.append('Secondary is blank in source; retain current value pending clarification')
    proposed = []
    for index, value in enumerate([p1, p2], 1):
        found = ability_by_name.get(norm(value), []) if value else []
        a = found[0] if len(found) == 1 else None
        proposed.append(a)
        if value and not a:
            note.append(f'Passive {index} ability name not resolved: {value}')
        elif a and a['status'] != 'Implemented':
            note.append(f'Passive {index}: {a["status"].lower()} ability')
    current = [abilities.get(i) for i in (s['passives'][:2] if s else [])]
    current += [None] * (2-len(current))
    changes = [(proposed[i]['id'] if proposed[i] else None) != (current[i]['id'] if current[i] else None) for i in range(2)]
    if not s or not all(proposed) or duplicates[norm(name)] > 1:
        category = 'Needs clarification'
    elif not any(changes):
        category = 'No change'
    elif not changes[0] and (not current[1] or current[1]['id'] == 0):
        category = 'Secondary passive added only'
    elif all(changes):
        category = 'Both passives changed'
    elif changes[0]:
        category = 'Passive 1 changed'
    else:
        category = 'Passive 2 changed'
    if s:
        matched_keys.add((s['id'], s['formIndex']))
        raw = s['rawPassives']
        if isinstance(raw, dict) and str(s['formIndex']) not in raw:
            note.append('Current form inherits passive options from form 0')
        elif not isinstance(raw, dict) and len([x for x in species if x['id'] == s['id']]) > 1:
            note.append('Current passive definition is shared across forms')
        if len(s['passives']) > 2:
            note.append('Additional existing passive options beyond slot 2 must be preserved')
        for i, a in enumerate(proposed, 1):
            if a and a['id'] in s['abilities']:
                note.append(f'Proposed passive {i} duplicates a native ability')
            if a and changes[i-1] and a['symbol'] in mechanic_sensitive:
                note.append(f'Passive {i} uses form-changing/species-sensitive mechanics; verify behavior for this form')
        if all(current) and all(proposed) and all(changes) and [a['id'] for a in current] == [a['id'] for a in reversed(proposed)]:
            note.append('Passive slots swapped; review existing saved passive selections')
        if name in manual:
            note.append('Name mapped to the current internal species/form naming')
    review = 'Leave unchanged' if category == 'No change' else 'Batch candidate' if category == 'Secondary passive added only' else 'Case-by-case review'
    if category == 'Needs clarification':
        review = 'Clarify first'
    elif category != 'No change' and any(a and a['status'] != 'Implemented' for a in proposed):
        review = 'Ability implementation review'
    rows.append({
        'Source row':source_line, 'Category':category, 'Pokemon / form (source)':name,
        'Current passive 1': current[0]['name'] if current[0] and current[0]['id'] else '(none)' if s else '(unmatched)',
        'Proposed passive 1':p1, 'Current passive 2':current[1]['name'] if current[1] and current[1]['id'] else '(none)' if s else '(unmatched)',
        'Proposed passive 2':p2 or '(unspecified)', 'Review':review,
        'Notes':'; '.join(note), 'Matched species':s['symbol'] if s else '',
        'Form key':s['formKey'] or '(base)' if s else '', 'Form index':s['formIndex'] if s else '',
        'Primary ability status':proposed[0]['status'] if proposed[0] else 'Unresolved',
        'Secondary ability status':proposed[1]['status'] if proposed[1] else 'Unspecified' if not p2 else 'Unresolved',
        'Match method':match_method if s else 'Unresolved', 'Definition':locations.get(s['symbol'], '') if s else '',
    })
counts = dict(Counter(r['Category'] for r in rows))
unlisted = [{'Species':s['symbol'], 'Form':s['formName'] or '(base)', 'Form key':s['formKey'] or '(base)', 'Current passive 1':abilities.get(s['passives'][0],{}).get('name','(none)') if s['passives'] else '(none)', 'Current passive 2':abilities.get(s['passives'][1],{}).get('name','(none)') if len(s['passives'])>1 else '(none)', 'Action':'Preserve; not specified in supplied list', 'Definition':locations.get(s['symbol'],'')} for s in species if (s['id'],s['formIndex']) not in matched_keys]
assert sum(counts.values()) == len(source_rows) == 1463
assert len(rows) == len({r['Source row'] for r in rows})
assert all(r['Definition'] for r in rows if r['Matched species'])
(HERE/'report-data.json').write_text(json.dumps({'rows':rows,'counts':counts,'unmatched':unmatched,'unlisted':unlisted}, ensure_ascii=False, indent=2),encoding='utf-8')
for suffix, delimiter in [('tsv','\t'),('csv',',')]:
    with (HERE/f'passive-comparison.{suffix}').open('w',encoding='utf-8-sig',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=list(rows[0]),delimiter=delimiter)
        writer.writeheader()
        writer.writerows(rows)
print(json.dumps({'counts':counts,'unmatched':unmatched,'unknownAbilities':sorted({r[k] for r in rows for k,stat in [('Proposed passive 1','Primary ability status'),('Proposed passive 2','Secondary ability status')] if r[stat]=='Unresolved'})},ensure_ascii=False,indent=2))
