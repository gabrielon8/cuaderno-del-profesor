// Rehace src/model/profe20.json (temas de Profe 2.0 y sus enlaces). Hay que pasarlo si en Profe 2.0 cambian los temas:
//   node scripts/indice-profe20.cjs /ruta/a/profe-2-0
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  await p.route((u) => u.href.startsWith('http'), (r) => r.abort());
  await p.goto('file://' + path.resolve(process.argv[2], 'public/index.html'));
  await p.waitForTimeout(1500);
  const out = await p.evaluate(() => {
    const r = {};
    for (const a of ['lengua', 'mates', 'naturales', 'sociales', 'ingles']) for (const c of [1, 2, 3, 4, 5, 6])
      r[a + c] = exTemas(a, c).flatMap((g) => g.temas.map((t) => [g.nombre, t.t, t.d, t.bk, t.n]));
    return r;
  });
  fs.writeFileSync(path.join(__dirname, '../src/model/profe20.json'), JSON.stringify(out).replace(/\],\[/g, '],\n[').replace(/\]\],/g, ']],\n') + '\n');
  console.log(Object.entries(out).map(([k, v]) => k + ':' + v.length).join(' '));
  await b.close();
})();
