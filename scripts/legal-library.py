#!/usr/bin/env python3
# Rebuilds the verbatim law files in docs/legal/ from Lovdata's free public data
# (current laws and central regulations, refreshed nightly). index.md and
# statens-vegvesen.md are written by hand and left alone.
#
#   pnpm legal:refresh
#
# Needs python3 with beautifulsoup4 and lxml.
import io
import re
import sys
import tarfile
import urllib.request
from datetime import date
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString, Tag

API = 'https://api.lovdata.no/v1/publicData/get/'
OUT = Path(__file__).resolve().parent.parent / 'docs' / 'legal'

SOURCES = [
    {
        'out': 'trafikkopplaeringsforskriften.md',
        'archive': 'gjeldende-sentrale-forskrifter',
        'member': 'sf/sf-20041001-1339.xml',
        'heading': 'Trafikkopplæringsforskriften: kapittel 1 til 7 og 32',
        'sections': ['kap1', 'kap2', 'kap3', 'kap4', 'kap5', 'kap6', 'kap7', 'kap32'],
        'note': 'The school, the faglig leder, teaching staff, general rules on training content, and personal data. Chapters 8 to 31 (classes, courses, the driving test) are in trafikkopplaeringsforskriften-kurs.md.',
    },
    {
        'out': 'trafikkopplaeringsforskriften-kurs.md',
        'archive': 'gjeldende-sentrale-forskrifter',
        'member': 'sf/sf-20041001-1339.xml',
        'heading': 'Trafikkopplæringsforskriften: kapittel 8 til 31',
        'sections': [f'kap{n}' for n in range(8, 30)] + ['kap30', 'kap30A', 'kap31'],
        'note': 'Stages (trinn), courses and course goals for each class, the driving test, and transitional rules. Use the outline below to find a class or course, then grep for its §.',
        'outline': True,
    },
    {
        'out': 'trafikklaererforskriften.md',
        'archive': 'gjeldende-sentrale-forskrifter',
        'member': 'sf/sf-20241015-2556.xml',
        'heading': 'Trafikklærerforskriften (full text)',
        'note': 'Approval of trafikklærere and faglige ledere, special education per class, continuing education (etterutdanning) and reapproval every five years.',
    },
    {
        'out': 'forerkortforskriften.md',
        'archive': 'gjeldende-sentrale-forskrifter',
        'member': 'sf/sf-20040119-0298.xml',
        'heading': 'Førerkortforskriften: kapittel 1 til 4',
        'sections': ['kap1', 'kap2', 'kap3', 'kap4'],
        'note': 'Definitions, licence classes and minimum ages, codes (78 automatic, 96), validity and limits. The rest (applications, foreign licences, health requirements in vedlegg 1) is only on Lovdata.',
    },
    {
        'out': 'vegtrafikkloven.md',
        'archive': 'gjeldende-lover',
        'member': 'nl/nl-19650618-004.xml',
        'heading': 'Vegtrafikkloven: § 24 to § 29 a',
        'articles': ['§24', '§24a', '§25', '§26', '§27', '§28', '§29', '§29a'],
        'note': 'The statutory basis for driving licences and driver training, including the police certificate (politiattest) for trafikklærere in § 27.',
    },
    {
        'out': 'personopplysningsloven.md',
        'archive': 'gjeldende-lover',
        'member': 'nl/nl-20180615-038.xml',
        'heading': 'Personopplysningsloven (the Norwegian law, without the GDPR text)',
        'sections': [f'kap{n}' for n in range(1, 10)],
        'note': 'Norwegian additions and exceptions to the GDPR. § 1 makes the GDPR Norwegian law; its text is in gdpr.md.',
    },
    {
        'out': 'gdpr.md',
        'archive': 'gjeldende-lover',
        'member': 'nl/nl-20180615-038.xml',
        'heading': 'Personvernforordningen (GDPR), Norwegian text',
        'sections': ['gdpr'],
        'note': 'The GDPR as incorporated by personopplysningsloven § 1. Articles only, cited as "artikkel 9 nr. 2 bokstav b".',
    },
]


def clean(s):
    return re.sub(r'\s+', ' ', s).strip()


def classes(node):
    return node.get('class') or []


def inline(node):
    out = []
    for c in node.children:
        if isinstance(c, NavigableString):
            out.append(str(c))
        elif c.name in ('ol', 'ul', 'table') or 'changesToParent' in classes(c):
            continue
        elif c.name == 'i':
            out.append('*' + clean(c.get_text()) + '*')
        else:
            out.append(inline(c))
    return clean(''.join(out))


def render_list(lst, depth):
    lines = []
    for li in lst.find_all('li', recursive=False):
        label = li.get('data-name') or '-'
        parts = [
            inline(p)
            for p in li.find_all('article', class_='legalP')
            if p.find_parent('li') is li
        ]
        text = ' '.join(x for x in parts if x) or inline(li)
        lines.append('  ' * depth + ('- ' if label == '-' else f'- {label} ') + text)
        for sub in li.find_all(['ol', 'ul']):
            if sub.find_parent('li') is li:
                lines.extend(render_list(sub, depth + 1))
    return lines


def render_table(t):
    rows = []
    for tr in t.find_all('tr'):
        cells = [clean(td.get_text(' ')) for td in tr.find_all(['td', 'th'])]
        rows.append('| ' + ' | '.join(cells) + ' |')
    if rows:
        rows.insert(1, '|' + '---|' * (rows[0].count('|') - 1))
    return rows


def render_article(a):
    lines = []
    h = a.find(['h3', 'h4', 'h5'], recursive=False)
    if h:
        lines += ['### ' + clean(h.get_text()), '']
    n = 0
    for c in a.children:
        if not isinstance(c, Tag):
            continue
        cls = classes(c)
        if 'legalP' in cls or 'numberedLegalP' in cls:
            n += 1
            prefix = '' if 'numberedLegalP' in cls else f'({n}) '
            lines.append(prefix + inline(c))
            for sub in c.find_all(['ol', 'ul'], recursive=False):
                lines.extend(render_list(sub, 0))
            for t in c.find_all('table'):
                lines.extend(render_table(t))
            lines.append('')
        elif c.name in ('ol', 'ul'):
            lines += render_list(c, 0) + ['']
        elif c.name == 'table':
            lines += render_table(c) + ['']
    return lines


def render_section(s, level):
    lines = []
    h = s.find(['h2', 'h3', 'h4'], recursive=False)
    if h:
        lines += ['#' * level + ' ' + clean(h.get_text()), '']
    for c in s.children:
        if not isinstance(c, Tag):
            continue
        if c.name == 'section':
            lines.extend(render_section(c, min(level + 1, 3)))
        elif 'legalArticle' in classes(c):
            lines.extend(render_article(c))
        elif 'legalP' in classes(c):
            lines += [inline(c), '']
    return lines


def meta(soup, cls):
    el = soup.find('dd', class_=cls)
    return clean(el.get_text(' ')) if el else ''


def lovdata_url(soup):
    dokid = meta(soup, 'dokid')
    return 'https://lovdata.no/dokument/' + dokid if dokid else ''


def build(src, html):
    soup = BeautifulSoup(html, 'lxml')
    main = soup.find('main')
    body = []
    if 'sections' in src:
        for name in src['sections']:
            sec = main.find('section', attrs={'data-name': name})
            if sec is None:
                sys.exit(f'{src["out"]}: section {name} not found; the source changed shape')
            body += render_section(sec, 2)
    elif 'articles' in src:
        for name in src['articles']:
            art = main.find('article', attrs={'data-name': name})
            if art is None:
                sys.exit(f'{src["out"]}: {name} not found; the source changed shape')
            body += render_article(art)
    else:
        for c in main.children:
            if isinstance(c, Tag) and c.name == 'section':
                body += render_section(c, 2)

    title = clean(soup.title.get_text())
    header = [
        f'# {src["heading"]}',
        '',
        f'**{title}** ({meta(soup, "legacyID")})',
        '',
        f'- Source: {lovdata_url(soup)}',
        f'- Last change in force: {meta(soup, "lastChangeInForce") or "none recorded"} ({meta(soup, "lastChangedBy")})',
        f'- Fetched from Lovdata public data on {date.today().isoformat()} by `scripts/legal-library.py`. Do not edit by hand; rerun `pnpm legal:refresh`.',
        '- Verbatim text. Each ledd is numbered (1), (2) in order, so "andre ledd" is (2). Change notes ("Endret ved ...") are left out.',
        '',
        src['note'],
        '',
    ]
    if src.get('outline'):
        header += ['## Outline', '']
        header += [
            ('  - ' if line.startswith('### ') else '- ') + line.lstrip('# ')
            for line in body
            if line.startswith('## ') or line.startswith('### ')
        ]
        header.append('')
    return '\n'.join(header + body).rstrip() + '\n'


def fetch(archive):
    with urllib.request.urlopen(API + archive + '.tar.bz2', timeout=180) as r:
        return tarfile.open(fileobj=io.BytesIO(r.read()), mode='r:bz2')


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    archives = {}
    for src in SOURCES:
        if src['archive'] not in archives:
            print(f'downloading {src["archive"]}')
            archives[src['archive']] = fetch(src['archive'])
        member = archives[src['archive']].extractfile(src['member'])
        text = build(src, member.read().decode('utf-8'))
        (OUT / src['out']).write_text(text, encoding='utf-8')
        print(f'wrote docs/legal/{src["out"]} ({len(text) // 1024} KB)')


main()
