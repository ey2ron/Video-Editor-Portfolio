import json
import pathlib
import re
import urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = '1gNTgXp9SdoNsgOjoc-vtchneeWukES4p'
OUT = pathlib.Path('drive-scrape')
OUT.mkdir(exist_ok=True)

def scrape(folder):
    folder_id, folder_path = folder
    if folder_id == ROOT:
        source = pathlib.Path('drive-folder-source.html').read_text(encoding='utf-8-sig')
    else:
        request = urllib.request.Request('https://drive.google.com/drive/folders/' + folder_id,
                                         headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(request, timeout=60) as response:
            source = response.read().decode('utf-8')
    match = re.search(r"window\['_DRIVE_ivd'\] = '(.*?)';", source)
    if not match:
        raise RuntimeError('No folder listing: ' + folder_path)
    decoded = re.sub(r'\\x([0-9a-fA-F]{2})', lambda m: chr(int(m[1], 16)), match[1])
    data = json.loads(decoded.replace(r'\/', '/'))
    (OUT / (folder_id + '.json')).write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
    rows, children = [], []
    for item in data[0] or []:
        item_id, name, mime = item[0], item[2], item[3]
        is_folder = mime == 'application/vnd.google-apps.folder'
        path = folder_path + '/' + name
        rows.append(dict(id=item_id, name=name, path=path, mime_type=mime,
                         parent_id=folder_id, is_folder=is_folder,
                         url=('https://drive.google.com/drive/folders/' if is_folder else 'https://drive.google.com/file/d/') + item_id + ('' if is_folder else '/view')))
        if is_folder:
            children.append((item_id, path))
    print(folder_path + ': ' + str(len(rows)) + ' entries', flush=True)
    return rows, children

pending = [(ROOT, 'PORTFOLIO ASSETS')]
seen, records, errors = set(), [], []
with ThreadPoolExecutor(max_workers=4) as pool:
    while pending:
        batch = [x for x in pending if x[0] not in seen]
        pending = []
        seen.update(x[0] for x in batch)
        futures = [(folder, pool.submit(scrape, folder)) for folder in batch]
        for folder, future in futures:
            try:
                rows, children = future.result()
                records.extend(rows)
                pending.extend(children)
            except Exception as error:
                errors.append(dict(path=folder[1], error=str(error)))
result = dict(source='https://drive.google.com/drive/folders/' + ROOT,
              root_name='PORTFOLIO ASSETS', entries=records, errors=errors)
(OUT / 'inventory.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
lines = ['PORTFOLIO ASSETS', '']
for row in sorted(records, key=lambda r: r['path']):
    lines.append(row['path'] + ('/' if row['is_folder'] else '') + '\n  ' + row['url'])
if errors:
    lines.extend(['', 'ERRORS', json.dumps(errors, indent=2)])
(OUT / 'inventory.txt').write_text('\n'.join(lines) + '\n', encoding='utf-8')
print(json.dumps(dict(entries=len(records), folders=sum(r['is_folder'] for r in records), files=sum(not r['is_folder'] for r in records), errors=errors)), flush=True)
