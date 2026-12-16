"""Genera src/data/curriculo-madrid-primaria.json a partir de
github.com/docencio/virgulayapp-curriculos (comunidad-de-madrid/primaria),
que transcribe el Decreto 61/2022 de la Comunidad de Madrid.
Uso: python3 -I scripts/build-curriculo.py <ruta a comunidad-de-madrid/primaria> <salida>"""
import json, os, re, sys

src, out = sys.argv[1], sys.argv[2]
AREAS = [
    ('ciencias-de-la-naturaleza', 'Ciencias de la Naturaleza', 'CN'),
    ('ciencias-sociales', 'Ciencias Sociales', 'CS'),
    ('educacion-artistica', 'Educación Artística', 'EA'),
    ('educacion-fisica', 'Educación Física', 'EF'),
    ('lengua-castellana-y-literatura', 'Lengua Castellana y Literatura', 'LCL'),
    ('lengua-extranjera', 'Lengua Extranjera: Inglés', 'ING'),
    ('matematicas', 'Matemáticas', 'MAT'),
    ('segunda-lengua-extranjera', 'Segunda Lengua Extranjera', 'SLE'),
    ('tecnologia-y-robotica', 'Tecnología y Robótica', 'TR'),
    ('educacion-en-valores-civicos-y-eticos', 'Educación en Valores Cívicos y Éticos', 'EVCE'),
]

def load(p):
    s = open(p, encoding='utf-8').read()
    s = re.sub(r',(\s*[\]}])', r'\1', s)  # comas sobrantes
    return json.loads(s)

def clean(t):
    return re.sub(r'\s+', ' ', t).strip()

def split_num(t, pat):
    m = re.match(pat, t)
    return (m.group(1), clean(t[m.end():])) if m else (None, clean(t))

data = {
    'source': 'Decreto 61/2022, de 13 de julio, de la Comunidad de Madrid (Educación Primaria). '
              'Transcripción de github.com/docencio/virgulayapp-curriculos.',
    'areas': [],
}
for slug, name, short in AREAS:
    d = os.path.join(src, slug)
    ces = []
    for t in load(os.path.join(d, 'competencias-especificas.json'))['competenciasEspecificas']:
        n, txt = split_num(t, r'\s*(\d+)\.\s*')
        ces.append({'n': n, 'text': txt})
    courses = {}
    if slug == 'matematicas' and not any(c['n'] == '8' for c in ces):
        # La transcripción de Madrid no trae la CE 8 (sí sus criterios 8.1 y 8.2).
        # Se toma el texto del RD 157/2022 estatal y se marca para revisarlo.
        nat = load(os.path.join(src, '..', '..', 'nacional', 'primaria', 'matematicas', 'competencias-especificas.json'))
        t = [x for x in nat['competenciasEspecificas'] if x.startswith('8.')][0]
        n, txt = split_num(t, r'\s*(\d+)\.\s*')
        txt = re.sub(r'\s*\([A-Z0-9, ]+\)\.?$', '', txt).rstrip('.') + '.'
        ces.append({'n': n, 'text': txt, 'note': 'Texto del Real Decreto 157/2022 (estatal): comprobar con el Decreto 61/2022 de Madrid.'})
    for c in range(1, 7):
        f = os.path.join(d, str(c), 'saberes-criterios.json')
        if not os.path.exists(f):
            continue
        crit = []
        for t in load(f)['criteriosEvaluacion']:
            code, txt = split_num(t, r'\s*(\d+\.\d+)\.?\s*')
            if not code:
                print('sin código:', slug, c, t[:60], file=sys.stderr); continue
            crit.append({'code': code, 'text': txt})
        courses[str(c)] = crit
    data['areas'].append({'id': slug, 'name': name, 'short': short, 'competencias': ces, 'courses': courses})

json.dump(data, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
for a in data['areas']:
    print(a['short'], len(a['competencias']), {k: len(v) for k, v in a['courses'].items()})
