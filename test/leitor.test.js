// Lê os PDFs reais com o pdf.js e roda o leitor. Uso: node test/leitor.test.js <pasta com os PDFs>
const fs = require('fs'), path = require('path'), vm = require('vm');
const pdfjs = require('/tmp/pj/node_modules/pdfjs-dist/legacy/build/pdf.js');
const ctx = vm.createContext({ console, Math, Date, JSON, String, Number, Array, Object, RegExp, isNaN, parseFloat });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../lib/leitor.js'), 'utf8'), ctx);
async function paginas(arq) {
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(arq)), verbosity: 0 }).promise, out = [];
  for (let i = 1; i <= pdf.numPages; i++) { const c = await (await pdf.getPage(i)).getTextContent(); out.push(c.items.map(it => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width }))); }
  return out;
}
(async () => {
  const dir = process.argv[2]; let falhas = 0;
  for (const f of fs.readdirSync(dir).filter(n => /Parecer_Tecnico_\d+\.pdf$/.test(n)).sort()) {
    const r = ctx.hPdfLerParecer(await paginas(path.join(dir, f))), m = r.meta;
    console.log(`${f.replace(/^[0-9a-f]+-/, '')}: CTAI ${m.numero}/${m.ano_parecer} | SEI ${m.sei_documento} | ${m.unidade} | ${m.trimestre}º/${m.ano} | ${r.apontamentos.length} apont. | total ${r.totais.total} | confere=${r.confere}`);
    r.problemas.forEach(p => console.log('   PROBLEMA: ' + p));
    if (!m.numero || !m.sei_documento || r.paginas_texto.length < 1) falhas++;
  }
  console.log(falhas ? 'FALHOU: ' + falhas : 'OK');
  process.exit(falhas ? 1 : 0);
})();
