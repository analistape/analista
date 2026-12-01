// lib/leitor.js — leitor dos pareceres técnicos da CTAI (regras sobre o modelo do parecer; sem IA).
// historico.js — aba Histórico do Analista (tela + leitor dos pareceres). Carregado pelo index.html depois do descontos.js.
// ===== NÚCLEO DO HISTÓRICO: lê um parecer da CTAI (texto em blocos) e devolve os dados em tabela =====
// Entrada: blocos = [{t:'p', text}, {t:'tb', rows:[[células]]}]. Não usa IA: só regras sobre o modelo fixo do parecer.
var HIST_MESES = ['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
function hSemAcento(s) { return String(s === undefined || s === null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function hLimpa(s) { return String(s === undefined || s === null ? '' : s).replace(/\\([.\-_()#*])/g, '$1').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim(); }
function hNum(s) {
  var t = String(s === undefined || s === null ? '' : s).replace(/R\$|%|\s/g, '');
  if (!/\d/.test(t)) return null;
  if (t.indexOf(',') > -1) t = t.replace(/\./g, '').replace(',', '.'); else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  var n = parseFloat(t); return isNaN(n) ? null : n;
}
function hMes(s) { var t = hSemAcento(s).toLowerCase().trim(); return HIST_MESES.indexOf(t) > -1 ? t : ''; }
function hStatus(s) {
  var t = hSemAcento(s).toLowerCase();
  if (/impossibilitad/.test(t)) return 'impossibilitado';
  if (/meta nao cumprida/.test(t)) return 'nao_cumprida';
  if (/meta cumprida/.test(t)) return 'cumprida';
  if (/^sem ocorrencia/.test(t.trim())) return 'sem_ocorrencia';
  return '';
}
function hMdParaBlocos(texto) {
  var blocos = [], atual = null;
  String(texto || '').split(/\r?\n/).forEach(function (l) {
    var t = l.trim();
    if (t.charAt(0) === '|') {
      if (/^\|[\s:\-|]+\|?$/.test(t)) return;
      var cel = t.replace(/^\|/, '').replace(/\|$/, '').split('|').map(hLimpa);
      if (!atual) { atual = { t: 'tb', rows: [] }; blocos.push(atual); }
      atual.rows.push(cel);
    } else { atual = null; if (t) blocos.push({ t: 'p', text: hLimpa(t.replace(/^#+\s*/, '')) }); }
  });
  return blocos;
}
function hHtmlParaBlocos(html) {
  var doc = new DOMParser().parseFromString(html, 'text/html'), blocos = [];
  Array.prototype.forEach.call(doc.body.children, function (el) {
    var tag = el.tagName.toLowerCase();
    if (tag === 'table') {
      var rows = Array.prototype.map.call(el.querySelectorAll('tr'), function (tr) { return Array.prototype.map.call(tr.children, function (td) { return hLimpa(td.textContent); }); });
      blocos.push({ t: 'tb', rows: rows });
    } else if (tag === 'ul' || tag === 'ol') { Array.prototype.forEach.call(el.querySelectorAll('li'), function (li) { var x = hLimpa(li.textContent); if (x) blocos.push({ t: 'p', text: x }); }); }
    else { var x = hLimpa(el.textContent); if (x) blocos.push({ t: 'p', text: x }); }
  });
  return blocos;
}
function hRowVazia(c) { return c.every(function (x) { return !x; }); }
function hNaoVazios(c) { return c.filter(function (x) { return x !== ''; }); }

function hLerQuadro(rows) {
  var saida = [], quadro = '', grupo = '', cab = null, atual = null, pend = '';
  var m0 = (rows[0] || []).filter(Boolean)[0] || ''; var mq = m0.match(/Quadro\s*0*(\d+)/i); quadro = mq ? mq[1] : '';
  rows.forEach(function (c) {
    var ne = hNaoVazios(c); if (!ne.length) return;
    var p = c[0] || '';
    if (/^Quadro\s*\d+/i.test(p) && ne.length === 1) return;
    if (ne.length === 1 && /^\d+\.\s/.test(p)) { grupo = /N[ãa]o valorad|Sem valora/i.test(p) ? 'nao_valorada' : /Qualitativ|Qualidade/i.test(p) ? 'qualidade' : /Quantitativ|Produ[çc]/i.test(p) ? 'producao' : grupo; return; }
    if (/^N\s*\.?\s*[º°o]\.?$/i.test(p)) { cab = c; return; }
    if (/^Objeto$/i.test(p)) { cab = c.slice(1); return; }
    if (/^\d+\.\d+$/.test(p) && /^Per[ií]odo$/i.test(c[1] || '')) { cab = ['Nº'].concat(c.slice(1)); pend = p; return; }
    if (!/^\d+\.\d+$/.test(p) && /^\d+\.\d+$/.test(c[1] || '') && hMes(c[2])) { c = c.slice(1); p = c[0]; }
    if (pend && hMes(p)) { c = [pend].concat(c); p = pend; pend = ''; }
    if (/^\d+\.\d+$/.test(p)) {
      var mes = hMes(c[1]);
      var iMeta = -1, iProd = -1, iPct = -1, iSt = -1;
      (cab || []).forEach(function (h, i) {
        if (/^Meta/i.test(h) && iMeta < 0) iMeta = i;
        if (/^Produ[çc][ãa]o (mensal|alcan)/i.test(hSemAcento(h) === h ? h : h) && iProd < 0) iProd = i;
        if (/^%\s*(trimestral|mensal)/i.test(h) && iPct < 0) iPct = i;
        if (/^Status/i.test(h) && iSt < 0) iSt = i;
      });
      var numerico = iMeta > -1 && iProd > -1 && hNum(c[iMeta]) !== null && /^\d/.test(String(c[iMeta]).replace(/\s/g, ''));
      var lin = { quadro: quadro, grupo: grupo, num: p, indicador: c[2] || '', mes: mes, meta: null, resultado: null, pct: null, status: '', detalhe: '', _numerico: numerico, _filhos: [] };
      if (numerico) { lin.meta = hNum(c[iMeta]); lin.resultado = hNum(c[iProd]); lin.pct = iPct > -1 ? hNum(c[iPct]) : null; lin.status = hStatus(iSt > -1 ? c[iSt] : ''); }
      else { var rest = c.slice(3).filter(Boolean); lin.detalhe = rest.map(function (x) { return x.length > 120 ? x.slice(0, 120) + '…' : x; }).join(' | ').slice(0, 400); var st = rest.map(hStatus).filter(Boolean); lin.status = st.length ? st[st.length - 1] : ''; var pc = rest.filter(function (x) { return /^\d+([.,]\d+)?%$/.test(x); }); lin.pct = pc.length ? hNum(pc[pc.length - 1]) : null; }
      atual = lin; saida.push(lin); return;
    }
    if (hMes(p) && atual) {
      var resto = c.slice(1).filter(Boolean);
      var lin2 = { quadro: quadro, grupo: grupo, num: atual.num, indicador: atual.indicador, mes: hMes(p), meta: null, resultado: null, pct: null, status: '', detalhe: '', _numerico: atual._numerico };
      if (atual._numerico) { lin2.meta = hNum(resto[0]); lin2.resultado = hNum(resto[1]); }
      else { lin2.detalhe = resto.map(function (x) { return x.length > 120 ? x.slice(0, 120) + '…' : x; }).join(' | ').slice(0, 400); var st2 = resto.map(hStatus).filter(Boolean); lin2.status = st2.length ? st2[st2.length - 1] : ''; var pc2 = resto.filter(function (x) { return /^\d+([.,]\d+)?%$/.test(x); }); lin2.pct = pc2.length ? hNum(pc2[pc2.length - 1]) : null; }
      saida.push(lin2);
    }
  });
  // numéricos: o % e a situação são do trimestre (aparecem só na 1ª linha): repete para os 3 meses
  var primeira = {};
  saida.forEach(function (l) { if (l._numerico && l.pct !== null && !primeira[l.num + '|' + l.quadro]) primeira[l.num + '|' + l.quadro] = { pct: l.pct, status: l.status }; });
  saida.forEach(function (l) { if (l._numerico) { var f = primeira[l.num + '|' + l.quadro]; if (f) { l.pct = f.pct; l.status = f.status; } } delete l._numerico; });
  return saida;
}
function hLerApontamento(rows, titulo) {
  var tipo = /Qualidade/i.test(titulo) ? 'qualidade' : /Produ[çc][ãa]o/i.test(titulo) ? 'producao' : '';
  var mt = String(titulo).match(/Tabela\s*0*(\d+)/i), tab = mt ? mt[1] : '';
  var itens = [], total = null, repasse = null, indic = '', iniciou = false;
  rows.forEach(function (c) {
    var p = c[0] || '', ne = hNaoVazios(c);
    var mr = p.match(/REPASSE MENSAL/i); if (mr && repasse === null) repasse = hNum(c[1]);
    if (/^INDICADOR$/i.test(p)) { iniciou = true; return; }
    if (!iniciou) return;
    if (/^TOTAL DE APONTAMENTO/i.test(p)) { total = hNum(c[1]); return; }
    var mes = hMes(p), tri = /^TRIMESTRE$/i.test(hSemAcento(p));
    if (mes || tri) { itens.push({ tabela: tab, tipo: tipo, indicador: indic, periodo: tri ? 'trimestre' : mes, pct_desconto: hNum(ne[1]), valor: hNum(ne[2]) }); }
    else if (ne.length >= 3) { indic = p; var per = hMes(c[1]) || (/TRIMESTRE/i.test(c[1]) ? 'trimestre' : hSemAcento(c[1]).toLowerCase()); itens.push({ tabela: tab, tipo: tipo, indicador: indic, periodo: per, pct_desconto: hNum(c[2]), valor: hNum(c[3]) }); }
  });
  return { tabela: tab, tipo: tipo, itens: itens, total: total, repasse: repasse };
}
function hLerTabela07(rows) {
  var r = { producao: null, qualidade: null, total: null };
  rows.forEach(function (c) { var p = hSemAcento(c[0] || '').toUpperCase(); if (p === 'PRODUCAO') r.producao = hNum(c[1]); else if (p === 'QUALIDADE') r.qualidade = hNum(c[1]); else if (p === 'TOTAL') r.total = hNum(c[1]); });
  return r;
}
function hLerParecer(blocos) {
  var ps = blocos.filter(function (b) { return b.t === 'p'; }).map(function (b) { return b.text; });
  var meta = { numero: '', ano_parecer: '', unidade: '', tipo_unidade: '', trimestre: '', ano: '', contrato: '', oss: '', repasse_mensal: null };
  var iT = -1; ps.some(function (t, i) { var m = t.match(/PARECER T[ÉE]CNICO(?:\s+[A-Z]{2,4})?\s+CTAI\s*N\s*\.?\s*[º°o]?\s*\.?\s*(\d+)\s*\/\s*(\d{4})/i) || t.match(/PARECER T[ÉE]CNICO\s*(?:[A-Z]{2,4}\s+)?N\s*\.?\s*[º°o]?\s*\.?\s*(\d+)\s*\/\s*(\d{4})/i); if (m) { meta.numero = m[1]; meta.ano_parecer = m[2]; iT = i; return true; } return false; });
  var iO = -1; for (var i = iT + 1; i < ps.length; i++) if (/^Objeto\s*:/i.test(ps[i])) { iO = i; break; }
  if (iT > -1 && iO > iT) {
    var cab = ps.slice(iT + 1, iO).join(' ');
    var mt = cab.match(/(\d)\s*[º°o]?\s*TRIMESTRE\s+DE\s+(\d{4})/i); if (mt) { meta.trimestre = mt[1]; meta.ano = mt[2]; }
    var un = cab.replace(/[-–—]?\s*\d\s*[º°o]?\s*TRIMESTRE\s+DE\s+\d{4}/i, '').replace(/\s+/g, ' ').trim().replace(/[-–—]\s*$/, '').trim();
    var partes = un.split(/\s[-–—]\s/); meta.unidade = hLimpa(/^UNIDADE\b/i.test(un) ? partes[partes.length - 1] : un);
  }
  if (!meta.trimestre) { var all = ps.slice(0, 8).join(' '); var m2 = all.match(/(\d)\s*[º°o]?\s*TRIMESTRE\s+DE\s+(\d{4})/i); if (m2) { meta.trimestre = m2[1]; meta.ano = m2[2]; } }
  var u = hSemAcento(meta.unidade).toUpperCase();
  meta.tipo_unidade = /^UPAE\b/.test(u) ? 'UPAE' : /^UPA\b/.test(u) ? 'UPA' : /HOSPITAL|^HOSP\b|HMV|HGV|HREC/.test(u) ? 'HOSPITAL' : 'OUTRO';
  var obj = iO > -1 ? ps[iO] : ps.slice(0, 12).join(' ');
  var mc = obj.match(/Contrato de Gest[ãa]o\s*(?:Emergencial\s*)?n\s*\.?\s*[º°o]?\s*\.?\s*(\d{3}\/\d{4})/i); if (mc) meta.contrato = mc[1];
  ps.some(function (t) { var m = t.match(/^[-•\s]*Organiza[çc][ãa]o Social de Sa[úu]de(?:\s*\(OSS\))?\s*:\s*([^;]+?)\s*;?$/i); if (m) { meta.oss = hLimpa(m[1]); return true; } return false; });
  if (!meta.oss) { var mo = obj.match(/\(OSS\)\s+(.+?)(?:\.|$)/i); if (mo) meta.oss = hLimpa(mo[1]); }
  ps.some(function (t) { var m = t.match(/valor de repasse mensal atual [ée] de R\$\s*([\d.,]+)/i); if (m) { meta.repasse_mensal = hNum(m[1]); return true; } return false; });

  var resultados = [], apont = [], tab07 = null, totaisTab = [], repasseTab = null, ultimoP = '';
  blocos.forEach(function (b) {
    if (b.t === 'p') { ultimoP = b.text; return; }
    var rows = b.rows, primeira = (rows[0] || []).filter(Boolean)[0] || '';
    if (/^Quadro\s*\d+/i.test(primeira)) { hLerQuadro(rows).forEach(function (l) { resultados.push(l); }); return; }
    if (rows.some(function (c) { return /DESCONTOS TOTAIS/i.test(c[0] || ''); })) { tab07 = hLerTabela07(rows); return; }
    if (rows.some(function (c) { return /^INDICADOR$/i.test(c[0] || ''); })) {
      var a = hLerApontamento(rows, ultimoP); a.itens.forEach(function (x) { apont.push(x); }); totaisTab.push({ tabela: a.tabela, tipo: a.tipo, total: a.total, soma: a.itens.reduce(function (s, x) { return s + (x.valor || 0); }, 0) }); if (repasseTab === null) repasseTab = a.repasse;
    }
  });
  if (meta.repasse_mensal === null && repasseTab !== null) meta.repasse_mensal = repasseTab;

  var notas = [], secao = '', errCont = 0;
  ps.forEach(function (t) {
    var cabec = t.match(/^(\d{1,2})\.\s+\S/) && t.length < 170 && t.slice(0, 30) === t.slice(0, 30).toUpperCase() && /[A-ZÀ-Ú]{3}/.test(t);
    if (cabec) { secao = t.match(/^(\d{1,2})\./)[1]; return; }
    if (/^["“]?\s*\(?\.{0,3}\)?\s*Art\./i.test(t) || /^§/.test(t)) return;
    if (/^ERRATA\b/i.test(t) && t.length < 40) { errCont = 4; return; }
    if (errCont > 0 && t.length > 25) { errCont--; notas.push({ tipo: 'errata', texto: t.slice(0, 1200) }); return; }
    if (/\berrata\b|\bretifica(?:-se|mos|ç[ãa]o|r)\b/i.test(t) && t.length > 40) notas.push({ tipo: 'errata', texto: t.slice(0, 1200) });
    else if (/CTAI\s+notificar[áa]\s+a\s+contratada/i.test(t)) notas.push({ tipo: 'compensacao_15a', texto: t.slice(0, 1200) });
    else if (/gasto com pessoal/i.test(t) && /limite|70%|80%/i.test(t)) notas.push({ tipo: 'gasto_pessoal', texto: t.slice(0, 1200) });
    else if (secao === '8' && /^R\.\s/.test(t)) notas.push({ tipo: 'resposta_ctai', texto: t.slice(0, 1200) });
    else if (secao === '8' && /^0?\d{1,2}\.\s*\S/.test(t)) notas.push({ tipo: 'recomendacao_cma', texto: t.slice(0, 1200) });
    else if (secao === '8' && /^A CMA emitiu/i.test(t)) notas.push({ tipo: 'cma_sintese', texto: t.slice(0, 1200) });
    else if (secao === '9' && !/^Diante do exposto/i.test(t) && t.length > 30) notas.push({ tipo: 'orientacao_ctai', texto: t.slice(0, 1200) });
  });

  var soma = { producao: 0, qualidade: 0 };
  totaisTab.forEach(function (t) { if (t.tipo) soma[t.tipo] += (t.total !== null ? t.total : t.soma); });
  var prob = [];
  var tol = function (a, b) { return Math.abs((a || 0) - (b || 0)) <= 0.02; };
  if (!meta.numero) prob.push('Não achei o número do parecer.'); if (!meta.unidade) prob.push('Não achei o nome da unidade.'); if (!meta.trimestre) prob.push('Não achei o trimestre.');
  totaisTab.forEach(function (t) { if (t.total !== null && Math.abs(t.total - t.soma) > 0.035) prob.push('Tabela ' + t.tabela + ': soma das linhas (' + t.soma.toFixed(2) + ') difere do total da tabela (' + t.total.toFixed(2) + ').'); });
  if (tab07) {
    if (tab07.producao !== null && !tol(tab07.producao, soma.producao)) prob.push('Produção: soma dos apontamentos (' + soma.producao.toFixed(2) + ') difere da Tabela de totais (' + tab07.producao.toFixed(2) + ').');
    if (tab07.qualidade !== null && !tol(tab07.qualidade, soma.qualidade)) prob.push('Qualidade: soma dos apontamentos (' + soma.qualidade.toFixed(2) + ') difere da Tabela de totais (' + tab07.qualidade.toFixed(2) + ').');
  } else if (apont.length) prob.push('Não achei a tabela de totais dos descontos do parecer.');
  var totalParecer = tab07 && tab07.total !== null ? tab07.total : (soma.producao + soma.qualidade);
  return { meta: meta, resultados: resultados, apontamentos: apont, notas: notas, totais: { producao: tab07 ? tab07.producao : soma.producao, qualidade: tab07 ? tab07.qualidade : soma.qualidade, total: totalParecer, soma_producao: soma.producao, soma_qualidade: soma.qualidade },
    confere: prob.length === 0, estrutura_ok: !!(meta.numero && meta.unidade && meta.trimestre && meta.ano), problemas: prob, sem_desconto: apont.length === 0 };
}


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
