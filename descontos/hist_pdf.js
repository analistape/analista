// hist_pdf.js — leitor de PDF dos pareceres técnicos da CTAI (SEI) para o Histórico do Analista.
// Lê o PDF todo (texto, tabelas de desconto, totais), guarda o texto integral em Markdown e confere tudo por conta:
//   percentual x repasse = valor; soma dos meses = total da tabela; soma das tabelas = totais do parecer; período do título.
// Qualquer coisa que não conferir vai para "problemas" e o parecer NÃO entra no banco sem você marcar.
// Depende de historico.js (hNum, hMes, hSemAcento, hLimpa, hLerParecer). Não usa IA: só regras sobre o modelo do parecer.
// Entrada: paginas = [ [ { str, x, y, w } ... ], ... ]  (itens do pdf.js, uma lista por página)

var HPDF_MESES = 'JANEIRO|FEVEREIRO|MAR[CÇ]O|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO|NOVEMBRO|DEZEMBRO|TRIMESTRE';

// Junta os itens de uma página em linhas (de cima para baixo), cada linha com o texto na ordem da esquerda para a direita.
function hPdfLinhasDaPagina(items) {
  var uteis = items.filter(function (i) { return String(i.str || '').trim() !== ''; });
  uteis.sort(function (a, b) { return (b.y - a.y) || (a.x - b.x); });
  var linhas = [];
  uteis.forEach(function (it) {
    var l = linhas.length ? linhas[linhas.length - 1] : null;
    if (!l || Math.abs(l.y - it.y) > 2.5) { l = { y: it.y, itens: [] }; linhas.push(l); }
    l.itens.push(it);
  });
  return linhas.map(function (l) {
    l.itens.sort(function (a, b) { return a.x - b.x; });
    var t = '', fimAnt = null;
    l.itens.forEach(function (it) {
      var s = String(it.str).replace(/\s+/g, ' ').trim();
      if (fimAnt === null) t = s;
      else { var gap = it.x - fimAnt; t += (gap > 16 ? '  ' : ' ') + s; }
      fimAnt = it.x + (it.w || 0);
    });
    return { y: l.y, texto: t.replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl').trim() };
  }).filter(function (l) { return l.texto; });
}

var HPDF_RODAPE = /^GOVPE\s*-\s*Parecer T[ée]cnico\s+(\d+)\s*\((\d+)\)\s*SEI\s+([\d.\/-]+)\s*\/\s*pg\.\s*(\d+)/i;

// Texto de todas as páginas: devolve as linhas do corpo (sem o rodapé do SEI) e os dados do rodapé.
function hPdfTexto(paginas) {
  var corpo = [], paginasTxt = [], doc = { numero: '', id: '', processo: '' };
  paginas.forEach(function (items, p) {
    var ls = hPdfLinhasDaPagina(items), txt = [];
    ls.forEach(function (l) {
      var m = l.texto.match(HPDF_RODAPE);
      if (m) { doc.numero = m[1]; doc.id = m[2]; doc.processo = m[3]; return; }
      corpo.push({ y: l.y, texto: l.texto, pag: p + 1 });
      txt.push(l.texto);
    });
    paginasTxt.push(txt.join('\n'));
  });
  return { linhas: corpo, paginas: paginasTxt, doc: doc };
}

// Parágrafos (para reaproveitar a leitura de metadados do historico.js): quebra quando o espaço vertical é grande ou o rótulo muda.
function hPdfParagrafos(linhas) {
  var ps = [], atual = null, ult = null;
  var ROT = /^(Organiza[çc][ãa]o Social|CNPJ|Qualifica[çc][ãa]o|Contrato de gest[ãa]o|Vig[êe]ncia|Endere[çc]o|Per[ií]odo analisado|Perfil assistencial|Repasse financeiro|Objeto\s*:|\d{1,2}\.\s+[A-ZÀ-Ú]{2}|Tabela\s*\d|Quadro\s*\d|Fonte:)/i;
  linhas.forEach(function (l) {
    var novo = !atual || !ult || ult.pag !== l.pag || Math.abs(ult.y - l.y) > 12.5 || ROT.test(l.texto);
    if (novo) { atual = { t: 'p', text: l.texto }; ps.push(atual); } else atual.text += ' ' + l.texto;
    ult = l;
  });
  return ps;
}

function hPdfNorm(s) { return hSemAcento(String(s || '')).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
function hPdfR2(x) { return Math.round((Number(x) + 1e-9) * 100) / 100; }
function hPdfMes(s) { var t = hSemAcento(s).toLowerCase(); return t === 'trimestre' ? 'trimestre' : hMes(s); }
function hPdfMoeda(s) { var m = String(s || '').match(/R\$\s*([\d.]+,\d{2})/); return m ? hNum(m[1]) : null; }

// Lê as tabelas "Tabela NN - Apontamento de Desconto ..." do parecer.
function hPdfLerDescontos(linhas) {
  var tabelas = [], totais = null, probs = [];
  var RE_TIT = /^Tabela\s*0*(\d+)\s*-\s*Apontamento de Desconto/i;
  var RE_FIMTIT = /(?:20\d\d|trimestre\)?)\s*[.)]?\s*$/i;
  var i = 0;
  while (i < linhas.length) {
    var tx = linhas[i].texto, mt = tx.match(RE_TIT);
    if (!mt) { i++; continue; }
    // título pode quebrar em até 3 linhas
    var titulo = tx, j = i;
    while (!RE_FIMTIT.test(titulo) && j + 1 < linhas.length && j - i < 3) { j++; titulo += ' ' + linhas[j].texto; }
    titulo = titulo.replace(/\s+/g, ' ').trim();
    var corpoIni = j + 1, fim = corpoIni;
    while (fim < linhas.length && !RE_TIT.test(linhas[fim].texto) && !/^\d{1,2}\.\s+[A-ZÀ-Ú]{3}/.test(linhas[fim].texto) && !/^Considerando o disposto|^Quanto aos indicadores|^Base para c[áa]lculo\s*:.*$/i.test(linhas[fim].texto) && fim - corpoIni < 40) fim++;
    var bloco = linhas.slice(corpoIni, fim).map(function (l) { return l.texto; });
    var num = mt[1];
    var mi = titulo.match(/Indicador de (Qualidade|Produ[çc][ãa]o)\s*-\s*(.+)$/i);
    if (mi) {
      var tipo = /Qualidade/i.test(mi[1]) ? 'qualidade' : 'producao', resto = mi[2], k = -1, re = new RegExp('\\s-\\s*(?:' + HPDF_MESES.replace('TRIMESTRE', 'trimestre') + '|janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\\b', 'ig'), mm;
      while ((mm = re.exec(resto))) k = mm.index;
      var indicador = (k > 0 ? resto.slice(0, k) : resto).replace(/[\s\-–]+$/, '').trim();
      var t = { tabela: num, tipo: tipo, indicador: indicador, titulo: titulo, repasses: {}, itens: [], total: null, rotulos: [], bruto: bloco };
      var reMes = new RegExp('(?:^|\\s)(' + HPDF_MESES + ')\\s+(\\d+(?:[.,]\\d+)?)\\s*%\\s*R\\$\\s*([\\d.]+,\\d{2})\\s*$', 'i');
      bloco.forEach(function (ln) {
        var m;
        if ((m = ln.match(/VALOR DE REPASSE MENSAL\s*-\s*(\S+)\s*R\$\s*([\d.]+,\d{2})/i))) { t.repasses[hPdfMes(m[1])] = hNum(m[2]); return; }
        if (/^VALOR DE REPASSE TOTAL/i.test(ln)) { t.repasseTotal = hPdfMoeda(ln); return; }
        if ((m = ln.match(/TOTAL DE APONTAMENTO DESCONTO\s*:?\s*R\$\s*([\d.]+,\d{2})/i))) { t.total = hNum(m[1]); return; }
        if ((m = ln.match(reMes))) {
          var rot = ln.slice(0, m.index).trim(); if (rot) t.rotulos.push(rot);
          t.itens.push({ tabela: num, tipo: tipo, indicador: indicador, periodo: hPdfMes(m[1]), pct_desconto: hNum(m[2]), valor: hNum(m[3]) });
          return;
        }
        if (/^(INDICADOR|DESCONTOS|TOTAL DESCONTO|C[ÁA]LCULO DO APONTAMENTO|Base para c[áa]lculo)/i.test(ln) || /^[A-Za-zÀ-ú]+\s+[–-]\s+/.test(ln) && /20\d\d/.test(ln)) return;
        t.rotulos.push(ln);
      });
      tabelas.push(t);
    } else {
      // tabela de totais (Valor total apontado / Produção e Qualidade)
      var tot = { tabela: num, titulo: titulo, producao: null, qualidade: null, total: null };
      var bl = bloco.join('\n');
      var mp = bl.match(/PRODU[ÇC][ÃA]O\s*R\$\s*([\d.]*\d+,\d{2})/i), mq = bl.match(/QUALIDADE\s*R\$\s*([\d.]*\d+,\d{2})/i), mT = bl.match(/(?:^|\n|\s)TOTAL\s*R\$\s*([\d.]*\d+,\d{2})/i);
      if (mp) tot.producao = hNum(mp[1]); if (mq) tot.qualidade = hNum(mq[1]); if (mT) tot.total = hNum(mT[1]);
      if (tot.producao === null && tot.qualidade === null && tot.total === null) probs.push('Tabela ' + num + ' (totais): não consegui ler os valores.');
      else if (!totais) totais = tot; else probs.push('Há mais de uma tabela de totais de desconto (Tabela ' + totais.tabela + ' e Tabela ' + num + ').');
    }
    i = fim > i ? fim : i + 1;
  }
  return { tabelas: tabelas, totais: totais, problemas: probs };
}

// Confere o que foi lido. Devolve a lista de problemas (vazia = tudo conferido).
function hPdfConferir(d, meta) {
  var prob = d.problemas.slice(), TOL = 0.011;
  var mesesTri = null;
  if (meta.trimestre) { var t0 = (Number(meta.trimestre) - 1) * 3; mesesTri = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'].slice(t0, t0 + 3); }
  var soma = { producao: 0, qualidade: 0 };
  d.tabelas.forEach(function (t) {
    var rot = 'Tabela ' + t.tabela + ' (' + t.indicador + ')';
    if (!t.itens.length) prob.push(rot + ': não achei as linhas de desconto.');
    if (t.total === null) prob.push(rot + ': não achei a linha "Total de apontamento desconto".');
    var s = 0; t.itens.forEach(function (x) { s += x.valor || 0; });
    if (t.total !== null && Math.abs(hPdfR2(s) - t.total) > 0.035) prob.push(rot + ': a soma dos meses (' + hPdfR2(s).toFixed(2) + ') difere do total da tabela (' + t.total.toFixed(2) + ').');
    t.itens.forEach(function (x) {
      var rep = t.repasses[x.periodo];
      if (rep === undefined && x.periodo !== 'trimestre') prob.push(rot + ': não achei o valor de repasse de ' + x.periodo + '.');
      else if (rep !== undefined && x.pct_desconto !== null && x.valor !== null && Math.abs(hPdfR2(rep * x.pct_desconto / 100) - x.valor) > TOL) prob.push(rot + ', ' + x.periodo + ': ' + x.pct_desconto + '% de R$ ' + rep.toFixed(2) + ' dá R$ ' + hPdfR2(rep * x.pct_desconto / 100).toFixed(2) + ', mas o parecer traz R$ ' + x.valor.toFixed(2) + '.');
      if (mesesTri && x.periodo !== 'trimestre' && mesesTri.indexOf(x.periodo) < 0) prob.push(rot + ': o mês ' + x.periodo + ' não pertence ao ' + meta.trimestre + 'º trimestre.');
    });
    var nt = hPdfNorm(t.indicador);
    if (t.rotulos.length) { var achou = t.rotulos.some(function (r) { var nr = hPdfNorm(r); return nr && (nt.indexOf(nr) > -1 || nr.indexOf(nt) > -1); }); if (!achou) prob.push(rot + ': o nome do indicador dentro da tabela ("' + t.rotulos[0] + '") não bate com o do título.'); }
    soma[t.tipo] += (t.total !== null ? t.total : s);
  });
  if (d.totais) {
    if (d.totais.producao !== null && Math.abs(hPdfR2(soma.producao) - d.totais.producao) > 0.035) prob.push('Produção: as tabelas somam R$ ' + hPdfR2(soma.producao).toFixed(2) + ', mas a tabela de totais traz R$ ' + d.totais.producao.toFixed(2) + '.');
    if (d.totais.qualidade !== null && Math.abs(hPdfR2(soma.qualidade) - d.totais.qualidade) > 0.035) prob.push('Qualidade: as tabelas somam R$ ' + hPdfR2(soma.qualidade).toFixed(2) + ', mas a tabela de totais traz R$ ' + d.totais.qualidade.toFixed(2) + '.');
    if (d.totais.total !== null && d.totais.producao !== null && d.totais.qualidade !== null && Math.abs(hPdfR2(d.totais.producao + d.totais.qualidade) - d.totais.total) > 0.035) prob.push('Produção + qualidade (R$ ' + hPdfR2(d.totais.producao + d.totais.qualidade).toFixed(2) + ') difere do total do parecer (R$ ' + d.totais.total.toFixed(2) + ').');
  } else if (d.tabelas.length) prob.push('Não achei a tabela com os totais de desconto do parecer.');
  return { problemas: prob, soma: soma };
}

// Markdown do parecer: títulos, parágrafos e as tabelas de desconto já em forma de tabela. O resto vai como veio.
function hPdfMarkdown(texto, d, meta) {
  var out = ['# Parecer Técnico CTAI nº ' + (meta.numero || '?') + '/' + (meta.ano_parecer || '?') + ' — ' + (meta.unidade || '') + ' — ' + (meta.trimestre || '?') + 'º trimestre de ' + (meta.ano || '?'), ''];
  var ref = [];
  if (texto.doc.id) ref.push('Documento SEI ' + texto.doc.id + ' (Parecer Técnico ' + texto.doc.numero + ')');
  if (texto.doc.processo) ref.push('Processo SEI ' + texto.doc.processo);
  if (ref.length) out.push('_' + ref.join(' · ') + '_', '');
  texto.paginas.forEach(function (pg, i) {
    out.push('<!-- página ' + (i + 1) + ' -->');
    pg.split('\n').forEach(function (ln) {
      if (/^\d{1,2}\.\s+[A-ZÀ-Ú]{3}/.test(ln) && ln === ln.toUpperCase() && ln.length < 140) out.push('', '## ' + ln, '');
      else out.push(ln);
    });
    out.push('');
  });
  if (d.tabelas.length || d.totais) {
    out.push('## Descontos lidos (conferidos)', '');
    d.tabelas.forEach(function (t) {
      out.push('Tabela ' + t.tabela + ' — ' + t.tipo + ' — ' + t.indicador, '', '| Mês | % | Valor (R$) |', '| --- | --- | --- |');
      t.itens.forEach(function (x) { out.push('| ' + x.periodo + ' | ' + (x.pct_desconto === null ? '' : x.pct_desconto + '%') + ' | ' + (x.valor === null ? '' : x.valor.toFixed(2)) + ' |'); });
      out.push('| **Total** | | **' + (t.total === null ? '' : t.total.toFixed(2)) + '** |', '');
    });
    if (d.totais) out.push('Totais do parecer: produção R$ ' + (d.totais.producao === null ? '?' : d.totais.producao.toFixed(2)) + ' · qualidade R$ ' + (d.totais.qualidade === null ? '?' : d.totais.qualidade.toFixed(2)) + ' · total R$ ' + (d.totais.total === null ? '?' : d.totais.total.toFixed(2)), '');
  }
  return out.join('\n');
}

// Ponto de entrada: lê o parecer inteiro. Devolve o mesmo formato do hLerParecer, mais texto_md e dados do documento SEI.
function hPdfLerParecer(paginas) {
  var texto = hPdfTexto(paginas);
  var ps = hPdfParagrafos(texto.linhas);
  var base = hLerParecer(ps);                       // metadados e observações (mesmas regras dos pareceres em Word)
  var meta = base.meta, d = hPdfLerDescontos(texto.linhas);
  var cf = hPdfConferir(d, meta);
  var prob = [];
  if (!meta.numero) prob.push('Não achei o número do parecer.'); if (!meta.unidade) prob.push('Não achei o nome da unidade.'); if (!meta.trimestre) prob.push('Não achei o trimestre.'); if (!meta.contrato) prob.push('Não achei o número do contrato de gestão.'); if (!meta.oss) prob.push('Não achei o nome da OSS.');
  if (!texto.doc.id) prob.push('Não achei o número do documento no rodapé do SEI.');
  if (!d.tabelas.length) {
    var tudo = texto.paginas.join(' '), afirma = false, re = /(incidir[áa]|incidirão|sofrer[áa]|haver[áa]|incidem|incide)\s+(?:o\s+|os\s+)?apontamentos?/ig, mm;
    while ((mm = re.exec(tudo))) { if (!/n[ãa]o\s+$/i.test(tudo.slice(Math.max(0, mm.index - 8), mm.index))) afirma = true; }
    if (afirma || /conforme\s+(?:a\s+|as\s+)?Tabelas?\s+0?\d/i.test(tudo)) prob.push('O texto fala em apontamento de desconto (ou cita tabelas), mas não achei as tabelas de desconto.');
    else if (!/cumpr\w+\s+(integralmente\s+)?(a\s+|as\s+)?(meta|todas)|n[ãa]o\s+(incidir[áa]|haver[áa]|incid\w+)\s+apontamento|n[ãa]o\s+h[áa]\s+apontamento|sem apontamento/i.test(tudo)) prob.push('Não achei tabelas de desconto nem a frase dizendo que não houve desconto.');
  }
  prob = prob.concat(cf.problemas);
  var apont = []; d.tabelas.forEach(function (t) { t.itens.forEach(function (x) { apont.push({ tabela: x.tabela, tipo: x.tipo, indicador: x.indicador, periodo: x.periodo, pct_desconto: x.pct_desconto, valor: x.valor }); }); });
  var tot = d.totais || { producao: cf.soma.producao, qualidade: cf.soma.qualidade, total: cf.soma.producao + cf.soma.qualidade };
  if (meta.repasse_mensal === null) { var rr = null; d.tabelas.some(function (t) { var k = Object.keys(t.repasses)[0]; if (k) { rr = t.repasses[k]; return true; } return false; }); if (rr !== null) meta.repasse_mensal = rr; }
  meta.sei_documento = texto.doc.id; meta.sei_documento_numero = texto.doc.numero; meta.sei_processo = texto.doc.processo;
  var r = {
    meta: meta, resultados: [], apontamentos: apont, notas: base.notas,
    totais: { producao: tot.producao === null ? 0 : tot.producao, qualidade: tot.qualidade === null ? 0 : tot.qualidade, total: tot.total === null ? (cf.soma.producao + cf.soma.qualidade) : tot.total, soma_producao: cf.soma.producao, soma_qualidade: cf.soma.qualidade },
    confere: prob.length === 0, estrutura_ok: !!(meta.numero && meta.unidade && meta.trimestre && meta.ano), problemas: prob, sem_desconto: apont.length === 0,
    origem: 'pdf', paginas_texto: texto.paginas
  };
  r.texto_md = hPdfMarkdown(texto, d, meta);
  return r;
}

if (typeof module !== 'undefined' && module.exports) module.exports = { hPdfLerParecer: hPdfLerParecer, hPdfLinhasDaPagina: hPdfLinhasDaPagina, hPdfTexto: hPdfTexto };
