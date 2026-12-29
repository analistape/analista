// relatorio.js — relatório em PDF do Painel Geral ou de um detalhamento. Usa os mesmos dados e filtros que estão na tela.
// Os dois botões (Salvar PDF e Imprimir) usam o mesmo arquivo, então o que se imprime é igual ao que se salva.
var REL = { recorte: null, nome: '', partes: { graficos: true, tabela: true, lista: true, falta: true }, ocupado: false, foco: null };
var REL_LIBS = ['https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js', 'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js'];
function relScript(u) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = function () { s.remove(); no(new Error('Não consegui carregar o gerador de PDF. Confira a internet e tente de novo.')); }; document.head.appendChild(s); }); }
async function relCarregar() { if (!window.jspdf) await relScript(REL_LIBS[0]); if (!window.jspdf.jsPDF.API.autoTable) await relScript(REL_LIBS[1]); }

// recorte vazio = painel inteiro; com recorte = só o que está aberto no detalhamento
function relAbrir(doDetalhe) {
  if (!DPAN.ach) { mostrarToast('Os dados ainda estão carregando. Tente em alguns segundos.'); return; }
  REL.recorte = doDetalhe ? dpanDetRecorte() : null; REL.nome = doDetalhe ? dpanDetNome(REL.recorte) : ''; REL.foco = document.activeElement;
  relCarregar().catch(function () { /* o botão tenta de novo e avisa */ });
  var ft = dpanFiltroTxt(), op = function (k, t, d) { return '<label class="rel-op"><input type="checkbox" ' + (REL.partes[k] ? 'checked' : '') + ' onchange="REL.partes.' + k + '=this.checked"><span><strong>' + t + '</strong><small>' + d + '</small></span></label>'; };
  var e = document.createElement('div'); e.id = 'rel-cx';
  e.innerHTML = '<div class="dpan-fundo" style="z-index:2100;" onclick="relFechar()"></div><div class="rel-caixa" role="dialog" aria-modal="true" aria-labelledby="rel-t" tabindex="-1"><h3 id="rel-t">Gerar relatório</h3>' +
    '<p class="dpan-det-sub">' + (REL.nome ? 'Detalhamento: ' + dEsc(REL.nome) + ' · ' : 'Painel Geral · ') + (DPAN.ano === 'todos' ? 'todos os anos' : 'ano de ' + DPAN.ano) + (ft.length ? ' · filtros: ' + dEsc(ft.join(', ')) : '') + '</p>' +
    '<p style="font-size:0.84rem;margin-bottom:8px;">O resumo com os totais entra sempre. Escolha o que mais incluir:</p>' +
    op('graficos', 'Gráficos', 'por trimestre, unidade, OSS, indicador, produção e qualidade') + (REL.nome || DPAN.ano === 'todos' ? '' : op('tabela', 'Tabela por unidade e trimestre', 'quanto foi apontado em cada um')) +
    op('lista', 'Lista completa dos descontos', 'com o parecer, o documento e o processo SEI de cada um') + (REL.nome || DPAN.ano === 'todos' ? '' : op('falta', 'O que ainda falta carregar', 'trimestres sem parecer lido')) +
    '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:16px;"><button class="btn btn-primary" onclick="relSalvar()"><i class="ti ti-download"></i> Salvar PDF</button><button class="btn btn-secondary" onclick="relImprimir()"><i class="ti ti-printer"></i> Imprimir</button><button class="btn btn-secondary" onclick="relFechar()">Cancelar</button></div><p id="rel-st" role="status" style="font-size:0.82rem;margin-top:10px;color:#495057;"></p></div>';
  document.body.appendChild(e); e.querySelector('.rel-caixa').focus();
}
function relFechar() { var e = document.getElementById('rel-cx'); if (e) e.remove(); if (REL.foco && REL.foco.isConnected) REL.foco.focus(); }
document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && document.getElementById('rel-cx')) { ev.stopImmediatePropagation(); relFechar(); } }, true);
function relSt(t, erro) { var s = document.getElementById('rel-st'); if (s) { s.textContent = t; s.style.color = erro ? '#842029' : '#495057'; } }
function relNomeArquivo() {
  var f = DPAN.f, p = ['Descontos CTAI', DPAN.ano === 'todos' ? 'todos os anos' : DPAN.ano].concat(REL.nome ? [REL.nome] : [f.oss, f.unid, f.tipo, f.tri ? f.tri + 'o tri' : '', f.ind === 'producao' ? 'producao' : f.ind].filter(Boolean));
  return p.join(' - ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/º/g, 'o').replace(/[^\w .-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) + '.pdf';
}
async function relFazer(fim) {
  if (REL.ocupado) return; REL.ocupado = true;
  try { relSt('Montando o relatório…'); await relCarregar(); await fim(relMontar()); } catch (e) { if (e && e.name === 'AbortError') relSt('Não foi salvo.'); else relSt(pErro(e), true); } finally { REL.ocupado = false; }
}
function relSalvar() {
  relFazer(async function (doc) {
    var nome = relNomeArquivo(), blob = doc.output('blob');
    if (window.showSaveFilePicker) { // Chrome e Edge no computador: a pessoa escolhe a pasta
      var h = null; try { h = await window.showSaveFilePicker({ suggestedName: nome, types: [{ description: 'PDF', accept: { 'application/pdf': ['.pdf'] } }] }); } catch (e) { if (e.name === 'AbortError') throw e; }
      if (h) { var w = await h.createWritable(); await w.write(blob); await w.close(); relSt('Salvo como "' + h.name + '".'); return; }
    }
    var u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
    relSt('Arquivo "' + nome + '" enviado para a pasta de downloads.');
  });
}
function relImprimir() {
  relFazer(function (doc) {
    var u = URL.createObjectURL(doc.output('blob')), velho = document.getElementById('rel-print'); if (velho) velho.remove();
    var f = document.createElement('iframe'); f.id = 'rel-print'; f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;';
    var feito = false, outraAba = function () { if (feito) return; feito = true; if (window.open(u, '_blank')) relSt('O relatório abriu em outra aba. Use o botão de imprimir de lá.'); else relSt('Seu navegador não abriu a impressão. Use Salvar PDF e imprima o arquivo.', true); };
    f.onload = function () { setTimeout(function () { if (feito) return; try { f.contentWindow.focus(); f.contentWindow.print(); feito = true; relSt('Janela de impressão aberta.'); } catch (e) { outraAba(); } }, 300); };
    setTimeout(outraAba, 5000); // se o navegador não carregar o PDF dentro da página
    f.src = u; document.body.appendChild(f); setTimeout(function () { URL.revokeObjectURL(u); }, 600000);
  });
}

// ---------- Montagem do PDF ----------
function relMontar() {
  var d = REL.recorte, rows = d ? dpanDetRows(d) : dpanAchFiltrados(true), gr = dpanAchAgrupar(rows), somaLinhas = dpanSoma(rows);
  var ls = d ? null : dpanDoAno().filter(function (p) { return dpanPassa(p); }), tot = d ? somaLinhas : Math.round(ls.reduce(function (s, p) { return s + dpanVal(p); }, 0) * 100) / 100;
  var doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true }), W = 297, H = 210, M = 12, y = 14, U = W - 2 * M;
  var T = function (t) { return String(t).replace(/[\u2010-\u2012]/g, '-').replace(/\u00a0/g, ' ').replace(/[^\u0020-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2026]/g, ''); }; // a fonte do PDF só tem letras latinas
  var fonte = function (tam, neg, cor) { doc.setFont('helvetica', neg ? 'bold' : 'normal'); doc.setFontSize(tam); doc.setTextColor(cor || '#212529'); };
  var cabe = function (h) { if (y + h > H - 16) { doc.addPage(); y = 16; } };
  var titulo = function (t, h) { cabe((h || 14) + 9); y += 3; fonte(12, true); doc.text(T(t), M, y + 4); y += 8; };
  var par = function (t, tam, cor) { fonte(tam || 9, false, cor || '#495057'); var l = doc.splitTextToSize(T(t), U), a = (tam || 9) * 0.42; cabe(l.length * a + 1); doc.text(l, M, y + a * 0.8, { lineHeightFactor: 1.2 }); y += l.length * a + 2; };
  var agora = new Date(), ft = dpanFiltroTxt();
  // cabeçalho
  fonte(9, false, '#6c757d'); doc.text(T('Secretaria Estadual de Saúde de Pernambuco — DGMCG/GGPCG'), M, y); y += 7;
  fonte(17, true); doc.text(T('Descontos apontados pela CTAI'), M, y); y += 6;
  if (REL.nome) { fonte(12, true, '#495057'); var ln = doc.splitTextToSize(T(REL.nome), U); doc.text(ln, M, y); y += ln.length * 5; }
  par((DPAN.ano === 'todos' ? 'Todos os anos lidos' : 'Ano avaliado: ' + DPAN.ano) + (ft.length ? '. Filtros: ' + ft.join(', ') : '') + '. Gerado em ' + agora.toLocaleDateString('pt-BR') + ' às ' + agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + ' por ' + ((usuarioAtual && usuarioAtual.nome) || '') + '.');
  // números
  var prod = dpanSoma(rows.filter(function (a) { return a.tipo === 'producao'; })), un = {}, nAch = gr.reduce(function (s, g) { return s + g.lista.length; }, 0);
  (ls || rows).forEach(function (p) { un[dbNorm(p.unidade)] = 1; });
  var caixas = [['Total apontado', brl(tot)], ['Produção', brl(prod)], ['Qualidade', brl(somaLinhas - prod)], ['Descontos', nAch + ' em ' + gr.length + (gr.length === 1 ? ' parecer' : ' pareceres')], [d ? 'Unidades' : 'Unidades com parecer lido', String(Object.keys(un).length)]], cw = (U - 4 * 4) / 5;
  y += 2; caixas.forEach(function (c, i) { var x = M + i * (cw + 4); doc.setDrawColor('#ced4da'); doc.setFillColor('#f8f9fa'); doc.roundedRect(x, y, cw, 17, 1.5, 1.5, 'FD'); fonte(8, false, '#6c757d'); doc.text(T(c[0]), x + 3, y + 5.5); fonte(13, true, i ? '#212529' : '#842029'); doc.text(T(c[1]), x + 3, y + 12.8); }); y += 22;
  par('Valores apontados pela CTAI nos pareceres técnicos. Não são, necessariamente, os valores já descontados: a unidade pode compensar, apresentar defesa e recorrer.');
  var duv = d ? gr.filter(function (g) { return g.a.confere !== 'sim'; }).length : ls.filter(function (p) { return p.confere !== 'sim'; }).length;
  if (duv) par('Atenção: ' + (duv === 1 ? '1 parecer tem' : duv + ' pareceres têm') + ' conta que não confere. Confira no documento do SEI antes de usar o valor.' + (!d && Math.abs(tot - somaLinhas) > 0.01 ? ' O total declarado nos pareceres é ' + brl(tot) + ' e a soma das linhas de desconto é ' + brl(somaLinhas) + '.' : ''), 9, '#842029');
  if (!rows.length) par('Nenhuma linha de desconto foi lida neste recorte.');

  // gráficos de barras
  if (REL.partes.graficos && rows.length) {
    var grupo = function (kf, rf, sf, cf) { var m = {}; rows.forEach(function (a) { var k = kf(a), g = m[k] = m[k] || { k: k, rot: rf(a), sub: sf ? sf(a) : '', cor: cf ? cf(a) : DPAN_COR.azul, valor: 0 }; g.valor += dpanNum(a.valor); }); return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.valor - a.valor; }); };
    var barras = function (tit, l) {
      if (l.length < 2) return; var max = l[0].valor; l.forEach(function (i) { if (i.valor > max) max = i.valor; });
      titulo(tit, 12); var lr = 100, xb = M + lr + 4, wb = U - lr - 4 - 34;
      l.forEach(function (i) {
        fonte(9, false); var r = doc.splitTextToSize(T(i.rot), lr), h = r.length * 4 + (i.sub ? 3.4 : 0) + 2; cabe(h); fonte(9, false); doc.text(r, M, y + 3.2, { lineHeightFactor: 1.2 });
        if (i.sub) { fonte(7.5, false, '#6c757d'); doc.text(T(i.sub), M, y + 3.2 + r.length * 4 - 0.4); }
        doc.setFillColor('#eef0f2'); doc.rect(xb, y + 0.6, wb, 3.6, 'F'); doc.setFillColor(i.cor); doc.rect(xb, y + 0.6, Math.max(0.6, i.valor / max * wb), 3.6, 'F'); fonte(9, true); doc.text(brl(i.valor), W - M, y + 3.5, { align: 'right' }); y += h;
      }); y += 2;
    };
    var tc = function (a) { return DPAN_TIPO_COR[a.tipo_unidade] || DPAN_COR.cinza; }, nat = function (a) { return a.tipo === 'producao' ? DPAN_COR.azul : DPAN_COR.laranja; }, nn = function (a) { return a.tipo === 'producao' ? 'Produção' : 'Qualidade'; };
    barras('Por trimestre', grupo(function (a) { return a.ano + '-' + a.trimestre; }, function (a) { return a.trimestre + 'º trimestre de ' + a.ano; }).sort(function (a, b) { return a.k < b.k ? -1 : 1; }));
    barras('Produção e qualidade', grupo(nn, nn, null, nat));
    barras('Por tipo de unidade', grupo(function (a) { return a.tipo_unidade; }, function (a) { return a.tipo_unidade; }, null, tc));
    barras('Por unidade', grupo(function (a) { return dbNorm(a.unidade); }, function (a) { return a.unidade; }, function (a) { return a.tipo_unidade + (a.oss ? ' · ' + a.oss : ''); }, tc));
    barras('Por organização social (OSS)', grupo(function (a) { return dbNorm(a.oss); }, function (a) { return a.oss || 'OSS não informada'; }));
    barras('Por indicador', grupo(function (a) { return a.tipo + dbNorm(a.indicador); }, function (a) { return a.indicador; }, nn, nat));
  }
  var tabela = function (o) { doc.autoTable(Object.assign({ startY: y, margin: { left: M, right: M, top: 16, bottom: 16 }, styles: { font: 'helvetica', fontSize: 8, cellPadding: 1.6, textColor: '#212529', lineColor: '#ced4da', lineWidth: 0.1, overflow: 'linebreak' }, headStyles: { fillColor: '#e9ecef', textColor: '#212529', fontStyle: 'bold' }, rowPageBreak: 'avoid' }, o)); y = doc.lastAutoTable.finalY + 3; };
  if (!d && REL.partes.tabela && DPAN.ano !== 'todos' && ls.length) {
    var ts = [1, 2, 3, 4].filter(function (t) { return !DPAN.f.tri || DPAN.f.tri === String(t); }), us = dpanUnidades(ls).sort(function (a, b) { return b.valor - a.valor; }), s = ts.map(function () { return 0; });
    titulo('Unidade por trimestre', 20);
    tabela({ head: [['Unidade', 'Tipo', 'OSS'].concat(ts.map(function (t) { return t + 'º tri'; }), ['Total'])], body: us.map(function (u) { return [T(u.nome), T(u.tipo || ''), T(u.oss || 'não informada')].concat(ts.map(function (t, i) { var v = u.tri[DPAN.ano + '-' + t]; if (v === undefined) return 'sem parecer lido'; s[i] += v; return v > 0 ? brl(v) : 'sem desconto'; }), [brl(u.valor)]); }),
      foot: [['Total', '', ''].concat(s.map(brl), [brl(tot)])], showFoot: 'lastPage', footStyles: { fillColor: '#f8f9fa', textColor: '#212529', fontStyle: 'bold', halign: 'right' }, columnStyles: ts.concat([0]).reduce(function (o, _, i) { o[i + 3] = { halign: 'right', cellWidth: 27 }; return o; }, { 1: { cellWidth: 20 } }), didParseCell: function (c) { if (c.section === 'head' && c.column.index > 2) c.cell.styles.halign = 'right'; if (c.section === 'foot' && !c.column.index) c.cell.styles.halign = 'left'; if (/^sem /.test(c.cell.raw)) c.cell.styles.textColor = '#6c757d'; } });
  }
  if (REL.partes.lista && gr.length) {
    titulo('Lista dos descontos, por parecer', 30); var corpo = [];
    gr.forEach(function (g) {
      var a = g.a;
      corpo.push([{ content: T(a.unidade + ' — ' + a.trimestre + 'º trimestre de ' + a.ano) + '\n' + T([dpanParTxt(a), dpanSeiTxt(a), dpanProcTxt(a), a.contrato ? 'Contrato de Gestão ' + a.contrato : '', a.oss].filter(Boolean).join(' · ')) + (a.confere === 'sim' ? '' : '\nATENÇÃO: a conta deste parecer não confere.'), colSpan: 3, styles: { fontStyle: 'bold', fillColor: '#f1f3f5' } }, { content: brl(g.valor), styles: { fontStyle: 'bold', fillColor: '#f1f3f5', halign: 'right' } }]);
      g.lista.forEach(function (i) { corpo.push([T(i.indicador), i.tipo === 'producao' ? 'Produção' : 'Qualidade', T(dpanMesesTxt(i)), brl(i.valor)]); });
    });
    tabela({ head: [['Indicador', 'Natureza', 'Meses, percentuais e valores', { content: 'Valor', styles: { halign: 'right' } }]], body: corpo, foot: [['Soma das linhas de desconto', '', '', brl(somaLinhas)]], showFoot: 'lastPage', footStyles: { fillColor: '#e9ecef', textColor: '#212529', fontStyle: 'bold' }, columnStyles: { 0: { cellWidth: 95 }, 1: { cellWidth: 22 }, 3: { cellWidth: 30, halign: 'right' } }, didParseCell: function (c) { if (c.section === 'foot' && c.column.index === 3) c.cell.styles.halign = 'right'; } });
  }
  if (!d && REL.partes.falta && DPAN.ano !== 'todos') {
    var fl = dpanUnidades(dpanDoAno().filter(function (p) { return dpanPassa(p, 'tri'); })).map(function (u) { return { n: u.nome, q: [1, 2, 3, 4].filter(function (t) { return u.tri[DPAN.ano + '-' + t] === undefined; }) }; }).filter(function (x) { return x.q.length; });
    titulo('O que ainda falta carregar em ' + DPAN.ano, 10);
    if (fl.length) { par('Nestes trimestres não há parecer lido, então não dá para dizer se houve desconto. Unidade sem nenhum parecer no ano não aparece aqui.'); fl.forEach(function (x) { par(x.n + ': ' + x.q.map(function (t) { return t + 'º trimestre'; }).join(', '), 9, '#212529'); }); }
    else par('Todas as unidades que aparecem em ' + DPAN.ano + ' têm os quatro trimestres lidos. Unidade sem nenhum parecer no ano não aparece neste relatório.');
  }
  var n = doc.getNumberOfPages();
  for (var i = 1; i <= n; i++) { doc.setPage(i); doc.setDrawColor('#dee2e6'); doc.line(M, H - 11, W - M, H - 11); fonte(7.5, false, '#6c757d'); doc.text(T('© 2026 SES-PE — DGMCG/GGPCG. Desenvolvido por Cleuton Vieira. Colaboração: Yasmim Moraes.'), M, H - 7); doc.text(T('Página ' + i + ' de ' + n), W - M, H - 7, { align: 'right' }); }
  doc.setProperties({ title: 'Descontos apontados pela CTAI' + (REL.nome ? ' - ' + REL.nome : ''), author: 'Cleuton Vieira', creator: 'Analista' });
  return doc;
}
