// desc_panorama.js — Descontos > Panorama: visão geral do ano (padrão 2025) a partir dos pareceres CTAI já guardados no banco.
// Só lê (historico/listar, acervo/listar e, se pedido, historico/obter). Não grava nada.
// Usa de descontos.js: dEsc, brl, dCartao; de desc_banco.js: dbCarregar, DBANCO, dbNorm.
var DPAN = { ano: '2025', det: null, detAno: '', carregando: false, prog: 0, total: 0, vista: 'geral', ach: null, achAno: '', achCarregando: false, achErro: '', achMeta: null, f: { tri: '', tipo: '', oss: '', unid: '', ind: '', q: '' } };
var DPAN_COR = { azul: '#1c6dd0', laranja: '#d9560f', aqua: '#00967b', cinza: '#868e96' };
var DPAN_TIPO_COR = { HOSPITAL: DPAN_COR.azul, UPA: DPAN_COR.laranja, UPAE: DPAN_COR.aqua };

function dpanNum(x) { x = Number(x); return isFinite(x) ? x : 0; }
function dpanLista() { return (typeof DBANCO !== 'undefined' && DBANCO.lista) ? DBANCO.lista : []; }
function dpanAnos() {
  var s = {}; dpanLista().forEach(function (p) { if (p.ano) s[String(p.ano)] = 1; });
  var a = Object.keys(s).sort().reverse(); if (a.indexOf('2025') < 0) a.push('2025');
  return a.sort().reverse();
}
function dpanDoAno() { return dpanLista().filter(function (p) { return DPAN.ano === 'todos' || String(p.ano) === DPAN.ano; }); }
function dpanAgrupar(ls, chave) {
  var m = {}; ls.forEach(function (p) { var k = chave(p) || '—'; var g = m[k] = m[k] || { k: k, valor: 0, n: 0, unidades: {} }; g.valor += dpanNum(p.desc_total); g.n++; g.unidades[dbNorm(p.unidade)] = 1; });
  return Object.keys(m).map(function (k) { m[k].nu = Object.keys(m[k].unidades).length; return m[k]; });
}
function dpanPct(v, tot) { return tot > 0 ? (Math.round(v / tot * 1000) / 10).toString().replace('.', ',') + '%' : '—'; }

// Barras horizontais em HTML: rótulo, barra (ponta arredondada, ancorada na base) e valor ao lado. Passar o mouse mostra o detalhe.
function dpanBarras(itens, opc) {
  opc = opc || {}; var max = Math.max.apply(null, itens.map(function (i) { return i.valor; }).concat([1]));
  return '<div style="display:flex;flex-direction:column;gap:3px;">' + itens.map(function (i) {
    var w = Math.max(i.valor > 0 ? 1.5 : 0, i.valor / max * 100), cor = i.cor || opc.cor || DPAN_COR.azul, cl = i.det && i.valor > 0;
    return '<' + (cl ? 'button type="button" class="dpan-lin dpan-cl" data-det="' + dEsc(JSON.stringify(i.det)) + '"' : 'div class="dpan-lin"') + ' title="' + dEsc((i.dica || (i.rot + ': ' + brl(i.valor))) + (cl ? '. Clique para ver o detalhamento.' : '')) + '" style="grid-template-columns:minmax(0,min(' + (opc.larg || 150) + 'px,40%)) minmax(40px,1fr) 104px;">' +
      '<span class="dpan-rot">' + dEsc(i.rot) + (i.sub ? '<small>' + dEsc(i.sub) + '</small>' : '') + '</span>' +
      '<span class="dpan-trilho"><span style="width:' + w + '%;background:' + cor + ';"></span></span>' +
      '<span class="dpan-val">' + brl(i.valor) + '</span></' + (cl ? 'button' : 'div') + '>';
  }).join('') + '</div>';
}
function dpanKpi(rot, valor, nota, cor) {
  return '<div style="background:#fff;border:1px solid #dee2e6;border-radius:10px;padding:14px 16px;min-width:0;"><div style="font-size:0.72rem;letter-spacing:.4px;text-transform:uppercase;color:#6c757d;font-weight:700;">' + dEsc(rot) + '</div>' +
    '<div style="font-size:1.55rem;font-weight:800;line-height:1.2;margin-top:4px;color:' + (cor || '#212529') + ';font-variant-numeric:tabular-nums;">' + valor + '</div>' +
    (nota ? '<div style="font-size:0.76rem;color:#6c757d;margin-top:2px;">' + nota + '</div>' : '') + '</div>';
}

function dpanPills() {
  return '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:14px;"><span style="font-size:0.8rem;color:#6c757d;margin-right:4px;">Ano:</span>' +
    dpanAnos().concat(['todos']).map(function (a) { var at = DPAN.ano === a; return '<button class="btn btn-sm ' + (at ? 'btn-primary' : 'btn-secondary') + '" onclick="dpanAno(\'' + a + '\')">' + (a === 'todos' ? 'Todos os anos' : a) + '</button>'; }).join('') + '</div>';
}
function dpanAbas() {
  var ab = [['geral', 'Visão geral', 'ti-layout-dashboard'], ['achados', 'Achados (descontos)', 'ti-list-search']];
  return '<div style="display:flex;gap:4px;border-bottom:1px solid #dee2e6;margin-bottom:14px;">' + ab.map(function (a) { var at = DPAN.vista === a[0]; return '<button onclick="dpanVista(\'' + a[0] + '\')" style="border:0;background:' + (at ? '#fff' : 'transparent') + ';border-bottom:3px solid ' + (at ? DPAN_COR.azul : 'transparent') + ';padding:8px 14px;font-weight:' + (at ? '700' : '500') + ';color:' + (at ? '#212529' : '#6c757d') + ';cursor:pointer;font-size:0.88rem;"><i class="ti ' + a[2] + '"></i> ' + a[1] + '</button>'; }).join('') + '</div>';
}
function dpanHtml() { return dpanAbas() + (DPAN.vista === 'achados' ? dpanAchadosHtml() : dpanHtmlGeral()); }
function dpanVal(p) { var n = DPAN.f.ind; return dpanNum(n === 'producao' ? p.desc_producao : n === 'qualidade' ? p.desc_qualidade : p.desc_total); }
function dpanPassa(p, menos) {
  var f = DPAN.f;
  return (menos === 'tri' || !f.tri || String(p.trimestre) === f.tri) && (menos === 'tipo' || !f.tipo || p.tipo_unidade === f.tipo) &&
    (menos === 'oss' || !f.oss || dbNorm(p.oss || 'OSS não informada') === dbNorm(f.oss)) && (menos === 'unid' || !f.unid || dbNorm(p.unidade) === dbNorm(f.unid));
}
// Barra de filtros, a mesma nas duas abas. As opções se ajustam: escolhida uma OSS, só aparecem as unidades dela.
function dpanFiltrosHtml(busca) {
  var ops = function (campo, fnv) { var m = {}; dpanDoAno().filter(function (p) { var f = DPAN.f; return (campo === 'oss' || !f.oss || dbNorm(p.oss || 'OSS não informada') === dbNorm(f.oss)) && (campo === 'tipo' || !f.tipo || p.tipo_unidade === f.tipo); }).forEach(function (p) { var v = fnv(p); if (v && !m[dbNorm(v)]) m[dbNorm(v)] = v; }); var at = DPAN.f[campo]; if (at && !m[dbNorm(at)]) m[dbNorm(at)] = at; return Object.keys(m).sort().map(function (k) { return [k === dbNorm(at) ? at : m[k], m[k]]; }); };
  var f = DPAN.f, ativo = f.tri || f.tipo || f.oss || f.unid || f.ind || (busca && f.q);
  return '<div class="dpan-filtros">' +
    dpanSelect('oss', 'OSS', [['', 'Todas']].concat(ops('oss', function (p) { return p.oss || 'OSS não informada'; }))) +
    dpanSelect('unid', 'Unidade', [['', 'Todas']].concat(ops('unid', function (p) { return p.unidade; }))) +
    dpanSelect('tipo', 'Tipo de unidade', [['', 'Todos']].concat(ops('tipo', function (p) { return p.tipo_unidade; }))) +
    dpanSelect('tri', 'Trimestre', [['', 'Todos']].concat([1, 2, 3, 4].map(function (t) { return [String(t), t + 'º trimestre']; }))) +
    dpanSelect('ind', 'Natureza', [['', 'Produção e qualidade'], ['producao', 'Só produção'], ['qualidade', 'Só qualidade']]) +
    (busca ? '<label style="flex:1;min-width:160px;">Buscar<input value="' + dEsc(f.q) + '" placeholder="indicador, unidade, nº do SEI…" onchange="dpanFiltro(\'q\',this.value)"></label>' : '') +
    (ativo ? '<button class="btn btn-sm btn-secondary" onclick="dpanFiltroLimpar()"><i class="ti ti-filter-off"></i> Limpar filtros</button>' : '') +
    '<button class="btn btn-sm btn-primary" style="margin-left:auto;" onclick="relAbrir(false)"><i class="ti ti-file-type-pdf"></i> Gerar relatório</button>' +
    (busca ? '<button class="btn btn-sm btn-secondary" onclick="dpanImprimirAchados()"><i class="ti ti-checkbox"></i> Imprimir folha de conferência</button>' : '') + '</div>';
}
function dpanUnidades(ls) {
  var un = {}; ls.forEach(function (p) { var k = dbNorm(p.unidade), u = un[k] = un[k] || { nome: p.unidade, tipo: p.tipo_unidade, oss: p.oss, valor: 0, tri: {} }; u.valor += dpanVal(p); u.tri[p.ano + '-' + p.trimestre] = (u.tri[p.ano + '-' + p.trimestre] || 0) + dpanVal(p); });
  return Object.keys(un).map(function (k) { return un[k]; });
}
function dpanHtmlGeral() {
  var pills = dpanPills(), todos = dpanDoAno();
  if (!todos.length) return pills + '<div style="background:#fff;border:1px dashed #ced4da;border-radius:10px;padding:30px;text-align:center;color:#6c757d;">Ainda não há pareceres CTAI de ' + (DPAN.ano === 'todos' ? 'nenhum ano' : DPAN.ano) + ' no banco. Carregue-os na aba <strong>Pareceres CTAI</strong> e volte aqui.</div>';
  pills += dpanFiltrosHtml(false);
  var ls = todos.filter(function (p) { return dpanPassa(p); });
  if (!ls.length) return pills + '<div style="background:#fff;border:1px dashed #ced4da;border-radius:10px;padding:30px;text-align:center;color:#6c757d;">Nenhum parecer lido com esses filtros. Isso não quer dizer que não houve desconto: o parecer pode ainda não ter sido carregado.</div>';
  var tot = ls.reduce(function (s, p) { return s + dpanVal(p); }, 0), us = dpanUnidades(ls);
  var comDesc = us.filter(function (u) { return u.valor > 0; }).length, semConf = ls.filter(function (p) { return p.confere && p.confere !== 'sim'; }).length;
  var kpis = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-bottom:16px;">' +
    dpanKpi('Total apontado', brl(tot), (DPAN.ano === 'todos' ? 'em todos os anos' : 'no ano de ' + DPAN.ano) + (dpanFiltroTxt().length ? ', com os filtros' : ''), '#842029') +
    dpanKpi('Pareceres lidos', String(ls.length), 'pareceres técnicos CTAI') +
    dpanKpi('Unidades', String(us.length), comDesc + ' com desconto apontado') +
    dpanKpi('Média por unidade', brl(us.length ? tot / us.length : 0), 'só unidades com parecer lido') +
    dpanKpi('Soma não confere', String(semConf), semConf ? 'abra na aba Pareceres CTAI' : 'tudo conferido', semConf ? '#b35c00' : '#0f5132') + '</div>';
  var grupo = function (fnc) { return dpanAgrupar(ls.map(function (p) { return { unidade: p.unidade, desc_total: dpanVal(p), k: fnc(p) }; }), function (x) { return x.k; }); };
  var desc = function (a, b) { return b.valor - a.valor; };
  var porT = DPAN.ano === 'todos' ? grupo(function (p) { return String(p.ano); }).sort(function (a, b) { return a.k < b.k ? -1 : 1; }).map(function (g) { g.det = { ano: g.k }; return g; })
    : [1, 2, 3, 4].filter(function (t) { return !DPAN.f.tri || DPAN.f.tri === String(t); }).map(function (t) { var g = grupo(function (p) { return String(p.trimestre); }).find(function (x) { return x.k === String(t); }) || { valor: 0, n: 0, nu: 0 }; return { k: t + 'º trimestre', valor: g.valor, n: g.n, nu: g.nu, det: { tri: String(t) } }; });
  var cT = dpanCard(DPAN.ano === 'todos' ? 'Quanto foi apontado, ano a ano' : 'Quanto foi apontado em cada trimestre', dpanBarras(porT.map(function (g) {
    return { rot: g.k, sub: g.n ? g.n + ' parecer(es) · ' + g.nu + ' unidade(s)' : 'nenhum parecer lido', valor: g.valor, det: g.det, dica: g.k + ': ' + brl(g.valor) + ' em ' + g.n + ' parecer(es), ' + dpanPct(g.valor, tot) + ' do total' };
  }), { larg: 170 }), 'Cada barra soma os descontos que o parecer técnico da CTAI apontou. Trimestre sem parecer lido aparece zerado, não como "sem desconto".');
  var cTipo = dpanCard('Por tipo de unidade', dpanBarras(grupo(function (p) { return p.tipo_unidade; }).sort(desc).map(function (g) { return { rot: g.k, sub: g.nu + ' unidade(s)', valor: g.valor, det: { tipo: g.k }, cor: DPAN_TIPO_COR[g.k] || DPAN_COR.cinza, dica: g.k + ': ' + brl(g.valor) + ' (' + dpanPct(g.valor, tot) + ' do total), ' + g.nu + ' unidade(s)' }; }), { larg: 110 }));
  var porOss = grupo(function (p) { return p.oss || 'OSS não informada'; }).sort(desc);
  var cOss = dpanCard('Por organização social (OSS)', dpanBarras(dpanLimite('oss', porOss).map(function (g) { return { rot: g.k, sub: g.nu + ' unidade(s)', valor: g.valor, det: { oss: g.k }, dica: g.k + ': ' + brl(g.valor) + ' (' + dpanPct(g.valor, tot) + ' do total)' }; }), { larg: 220 }) + dpanMais('oss', porOss.length, 'OSS'));
  var rank = us.slice().sort(desc).filter(function (u) { return u.valor > 0; });
  var cRank = dpanCard('Unidades com mais desconto apontado', rank.length ? dpanBarras(dpanLimite('unid', rank).map(function (u) { return { rot: u.nome, sub: (u.tipo || '') + (u.oss ? ' · ' + u.oss : ''), valor: u.valor, det: { unid: u.nome }, cor: DPAN_TIPO_COR[u.tipo] || DPAN_COR.cinza, dica: u.nome + ': ' + brl(u.valor) + ' (' + dpanPct(u.valor, tot) + ' do total)' }; }), { larg: 220 }) + dpanMais('unid', rank.length, 'unidades') : '<p style="color:#6c757d;font-size:0.85rem;">Nenhuma unidade com desconto apontado.</p>', 'A cor da barra é o tipo da unidade: azul hospital, laranja UPA, verde UPAE.');
  return pills + kpis + '<p class="dpan-dica"><i class="ti ti-hand-click"></i> Clique em qualquer barra ou valor para ver de quais pareceres ele vem.</p>' + dpanGrade2(cT, cTipo) + dpanGrade2(cRank, cOss) + dpanIndicadores() + dpanHeat(us) + dpanCobertura(dpanUnidades(todos.filter(function (p) { return dpanPassa(p, 'tri'); })));
}
function dpanLimite(k, l) { return DPAN.todos && DPAN.todos[k] ? l : l.slice(0, 10); }
function dpanMais(k, n, nome) { return n > 10 ? '<button class="btn btn-sm btn-secondary" style="margin-top:10px;" onclick="DPAN.todos=DPAN.todos||{};DPAN.todos.' + k + '=!DPAN.todos.' + k + ';dpanRedesenhar()">' + (DPAN.todos && DPAN.todos[k] ? 'Mostrar só as 10 primeiras posições' : 'Ver a lista completa (' + n + ' ' + nome + ')') + '</button>' : ''; }
function dpanCard(tit, corpo, nota) { return dCartao(tit, corpo + (nota ? '<div style="font-size:0.74rem;color:#6c757d;margin-top:10px;">' + nota + '</div>' : ''), 'margin-bottom:0;'); }
function dpanGrade2(a, b) { return '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:14px;margin-bottom:14px;">' + a + b + '</div>'; }

// mapa de calor unidade × trimestre (só para um ano)
function dpanHeat(us) {
  if (DPAN.ano === 'todos') return '';
  var ts = [1, 2, 3, 4].filter(function (t) { return !DPAN.f.tri || DPAN.f.tri === String(t); }), cols = ts.map(function (t) { return DPAN.ano + '-' + t; });
  var max = 1; us.forEach(function (u) { cols.forEach(function (c) { if (u.tri[c] > max) max = u.tri[c]; }); });
  var linhas = us.slice().sort(function (a, b) { return b.valor - a.valor; }).map(function (u) {
    return '<tr><td style="padding:5px 8px;white-space:nowrap;"><strong>' + dEsc(u.nome) + '</strong><span style="color:#6c757d;font-size:0.7rem;"> ' + dEsc(u.tipo || '') + '</span></td>' + cols.map(function (c) {
      var v = u.tri[c];
      if (v === undefined) return '<td title="Sem parecer lido neste trimestre" style="padding:5px 8px;text-align:center;color:#adb5bd;background:repeating-linear-gradient(135deg,#f8f9fa 0 6px,#fff 6px 12px);">sem parecer</td>';
      var a = v > 0 ? 0.12 + 0.78 * (v / max) : 0;
      return '<td title="' + dEsc(u.nome + ' · ' + c.split('-')[1] + 'º tri: ' + brl(v)) + '" style="padding:5px 8px;text-align:right;font-variant-numeric:tabular-nums;background:rgba(28,109,208,' + a.toFixed(2) + ');color:' + (a > 0.55 ? '#fff' : '#212529') + ';">' + (v > 0 ? '<button type="button" class="dpan-cel" data-det="' + dEsc(JSON.stringify({ unid: u.nome, tri: c.split('-')[1] })) + '">' + brl(v) + '</button>' : 'sem desconto') + '</td>';
    }).join('') + '<td style="padding:5px 8px;text-align:right;font-weight:700;font-variant-numeric:tabular-nums;">' + brl(u.valor) + '</td></tr>';
  }).join('');
  return '<div style="margin-bottom:14px;">' + dCartao('Unidade por trimestre', '<div style="overflow-x:auto;"><table style="width:100%;border-collapse:separate;border-spacing:2px;font-size:0.8rem;"><thead><tr style="text-align:left;color:#6c757d;font-size:0.72rem;text-transform:uppercase;"><th style="padding:4px 8px;">Unidade</th>' + ts.map(function (t) { return '<th style="padding:4px 8px;text-align:center;">' + t + 'º tri</th>'; }).join('') + '<th style="padding:4px 8px;text-align:right;">' + (DPAN.f.tri ? 'Total' : 'Ano') + '</th></tr></thead><tbody>' + linhas + '</tbody></table></div>' +
    '<div style="font-size:0.74rem;color:#6c757d;margin-top:10px;">Quanto mais escuro, maior o desconto apontado. Hachurado = ainda não há parecer lido para aquele trimestre, então não dá para dizer se houve desconto.</div>', 'margin-bottom:0;') + '</div>';
}

// o que falta ler
function dpanCobertura(us) {
  if (DPAN.ano === 'todos') return '';
  var falta = [];
  us.forEach(function (u) { var q = [1, 2, 3, 4].filter(function (t) { return u.tri[DPAN.ano + '-' + t] === undefined; }); if (q.length) falta.push({ u: u, q: q }); });
  var corpo = falta.length ? '<ul style="margin:0;padding-left:18px;font-size:0.84rem;line-height:1.7;">' + falta.sort(function (a, b) { return b.q.length - a.q.length; }).map(function (f) { return '<li><strong>' + dEsc(f.u.nome) + '</strong>: falta ' + f.q.map(function (t) { return t + 'º tri'; }).join(', ') + '</li>'; }).join('') + '</ul>' : '<p style="margin:0;font-size:0.85rem;color:#0f5132;">Todas as unidades que aparecem em ' + DPAN.ano + ' têm os quatro trimestres lidos.</p>';
  return '<div style="margin-bottom:14px;">' + dCartao('O que ainda falta carregar em ' + DPAN.ano, corpo + '<div style="font-size:0.74rem;color:#6c757d;margin-top:8px;">A lista parte das unidades que já têm pelo menos um parecer de ' + DPAN.ano + ' no banco. Unidade sem nenhum parecer não aparece aqui.</div>', 'margin-bottom:0;') + '</div>';
}

// por indicador: exige abrir cada parecer; só quando a pessoa pedir
function dpanIndicadores() {
  if (DPAN.achErro) return '<div style="background:#fff3cd;padding:12px;border-radius:8px;margin-bottom:14px;">' + dEsc(DPAN.achErro) + '</div>';
  if (!DPAN.ach) return '<div style="margin-bottom:14px;">' + dCartao('Por indicador', '<p style="margin:0;color:#6c757d;">Carregando…</p>', 'margin-bottom:0;') + '</div>';
  var rows = dpanAchFiltrados(true), t = dpanSoma(rows), prod = dpanSoma(rows.filter(function (a) { return a.tipo === 'producao'; })), qual = t - prod;
  var dois = dpanBarras([{ rot: 'Produção', valor: prod, cor: DPAN_COR.azul, det: { nat: 'producao' }, dica: 'Produção: ' + brl(prod) + ' (' + dpanPct(prod, t) + ')' }, { rot: 'Qualidade', valor: qual, cor: DPAN_COR.laranja, det: { nat: 'qualidade' }, dica: 'Qualidade: ' + brl(qual) + ' (' + dpanPct(qual, t) + ')' }], { larg: 90 });
  var l = dpanPorIndicador(rows);
  return dpanGrade2(dpanCard('Indicadores que mais geraram desconto', l.length ? dpanBarras(dpanLimite('indic', l), { larg: 280 }) + dpanMais('indic', l.length, 'indicadores') : '<p style="color:#6c757d;font-size:0.85rem;">Nenhum desconto com esses filtros.</p>', 'O nome do indicador é o que está escrito no parecer. O mesmo indicador escrito de dois jeitos aparece em duas linhas.'), dpanCard('Produção ou qualidade', dois, 'Soma dos apontamentos lidos nos pareceres. Pode diferir um pouco do total do parecer quando a soma dele não confere.'));
}
function dpanSoma(rows) { return Math.round(rows.reduce(function (s, a) { return s + dpanNum(a.valor); }, 0) * 100) / 100; }
function dpanPorIndicador(rows) {
  var g = {}; rows.forEach(function (a) { var k = a.tipo + '|' + dbNorm(a.indicador), x = g[k] = g[k] || { rot: a.indicador, tipo: a.tipo, valor: 0, un: {}, det: { indic: k, rot: a.indicador } }; x.valor += dpanNum(a.valor); x.un[dbNorm(a.unidade)] = 1; });
  return Object.keys(g).map(function (k) { var x = g[k], n = Object.keys(x.un).length; x.sub = (x.tipo === 'producao' ? 'Produção' : 'Qualidade') + ' · ' + n + ' unidade(s)'; x.cor = x.tipo === 'producao' ? DPAN_COR.azul : DPAN_COR.laranja; return x; }).sort(function (a, b) { return b.valor - a.valor; });
}

// ---------- DETALHAMENTO: painel que abre ao clicar numa barra. Cada clique dentro dele aprofunda; "Voltar" desfaz. ----------
var DPAN_DET = { pilha: [], foco: null };
function dpanDetRecorte() { return DPAN_DET.pilha.reduce(function (o, x) { return Object.assign(o, x); }, {}); }
function dpanDetRows(d) {
  return dpanAchFiltrados(true).filter(function (a) {
    return (!d.unid || dbNorm(a.unidade) === dbNorm(d.unid)) && (!d.oss || dbNorm(a.oss || 'OSS não informada') === dbNorm(d.oss)) && (!d.tipo || a.tipo_unidade === d.tipo) && (!d.tri || String(a.trimestre) === d.tri) &&
      (!d.ano || String(a.ano) === d.ano) && (!d.nat || a.tipo === d.nat) && (!d.indic || a.tipo + '|' + dbNorm(a.indicador) === d.indic);
  });
}
function dpanDetNome(x) { var o = []; if (x.indic) o.push(x.rot); if (x.unid) o.push(x.unid); if (x.oss) o.push(x.oss); if (x.tipo) o.push('Tipo ' + x.tipo); if (x.nat) o.push(x.nat === 'producao' ? 'Produção' : 'Qualidade'); if (x.tri) o.push(x.tri + 'º trimestre'); if (x.ano) o.push('Ano ' + x.ano); return o.join(' · '); }
function dpanDetAbrir(x) { if (!DPAN.ach) { mostrarToast('Os detalhes ainda estão carregando. Tente em alguns segundos.'); return; } if (!DPAN_DET.pilha.length) DPAN_DET.foco = document.activeElement; DPAN_DET.pilha.push(x); dpanDetDesenhar(); }
function dpanDetVoltar() { DPAN_DET.pilha.pop(); if (DPAN_DET.pilha.length) dpanDetDesenhar(); else dpanDetFechar(); }
function dpanDetFechar() { DPAN_DET.pilha = []; var e = document.getElementById('dpan-det'); if (e) e.remove(); if (DPAN_DET.foco && DPAN_DET.foco.isConnected) DPAN_DET.foco.focus(); DPAN_DET.foco = null; }
function dpanDetFiltrar() { var d = dpanDetRecorte(); ['unid', 'oss', 'tipo', 'tri'].forEach(function (k) { if (d[k]) DPAN.f[k] = d[k]; }); if (d.nat) DPAN.f.ind = d.nat; if (d.ano) { DPAN.ano = d.ano; } dpanDetFechar(); if (DPAN.achAno !== DPAN.ano) dpanAchCarregar(); else dpanRedesenhar(); }
function dpanDetDesenhar() {
  var d = dpanDetRecorte(), rows = dpanDetRows(d), gr = dpanAchAgrupar(rows), tot = dpanSoma(rows), base = dpanSoma(dpanAchFiltrados(true)), un = {}, tri = {}, os = {};
  rows.forEach(function (a) {
    var v = dpanNum(a.valor), u = un[dbNorm(a.unidade)] = un[dbNorm(a.unidade)] || { rot: a.unidade, sub: a.oss, valor: 0, det: { unid: a.unidade }, cor: DPAN_TIPO_COR[a.tipo_unidade] || DPAN_COR.cinza }; u.valor += v;
    var tk = a.ano + '-' + a.trimestre, t = tri[tk] = tri[tk] || { k: tk, rot: a.trimestre + 'º trimestre de ' + a.ano, valor: 0, det: { tri: String(a.trimestre), ano: String(a.ano) } }; t.valor += v;
    var on = a.oss || 'OSS não informada', o = os[dbNorm(on)] = os[dbNorm(on)] || { rot: on, valor: 0, det: { oss: on } }; o.valor += v;
  });
  var arr = function (m) { return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return b.valor - a.valor; }); }, bloco = function (tit, l, larg) { return l.length > 1 ? '<h4>' + tit + '</h4>' + dpanBarras(l, { larg: larg || 230 }) : ''; };
  var nAch = gr.reduce(function (s, g) { return s + g.lista.length; }, 0), duv = gr.filter(function (g) { return g.a.confere !== 'sim'; }).length, podeFiltrar = d.unid || d.oss || d.tipo || d.tri || d.nat || d.ano;
  var ft = dpanFiltroTxt(), e = document.getElementById('dpan-det');
  if (!e) { e = document.createElement('div'); e.id = 'dpan-det'; document.body.appendChild(e); }
  e.innerHTML = '<div class="dpan-fundo" onclick="dpanDetFechar()"></div><aside role="dialog" aria-modal="true" aria-label="Detalhamento do desconto" tabindex="-1">' +
    '<div class="dpan-det-topo">' + (DPAN_DET.pilha.length > 1 ? '<button class="btn btn-sm btn-secondary" onclick="dpanDetVoltar()"><i class="ti ti-arrow-left"></i> Voltar</button>' : '<span></span>') + '<button class="btn btn-sm btn-secondary" onclick="dpanDetFechar()"><i class="ti ti-x"></i> Fechar</button></div>' +
    '<div class="dpan-det-corpo"><h3>' + DPAN_DET.pilha.map(function (x, i) { return (i ? '<i class="ti ti-chevron-right"></i> ' : '') + dEsc(dpanDetNome(x)); }).join(' ') + '</h3><p class="dpan-det-sub">' + (DPAN.ano === 'todos' ? 'Todos os anos' : 'Ano de ' + DPAN.ano) + (ft.length ? ' · filtros do painel: ' + dEsc(ft.join(', ')) : '') + '</p>' +
    '<div class="dpan-det-num"><div><strong style="color:#842029;">' + brl(tot) + '</strong><span>apontado · ' + dpanPct(tot, base) + ' do painel</span></div><div><strong>' + nAch + '</strong><span>desconto(s) em ' + gr.length + ' parecer(es)</span></div><div><strong>' + Object.keys(un).length + '</strong><span>unidade(s)</span></div></div>' +
    (duv ? '<div style="background:#fff3cd;color:#664d03;border-radius:6px;padding:9px 12px;font-size:0.82rem;margin-bottom:10px;">' + (duv === 1 ? '1 destes pareceres tem' : duv + ' destes pareceres têm') + ' conta que não confere. O total aqui soma as linhas da tabela e pode diferir do total escrito no parecer. Confira no SEI antes de usar o valor.</div>' : '') +
    '<div style="display:flex;gap:8px;flex-wrap:wrap;">' + (podeFiltrar ? '<button class="btn btn-sm btn-secondary" onclick="dpanDetFiltrar()"><i class="ti ti-filter"></i> Filtrar o painel por isto</button>' : '') + (gr.length ? '<button class="btn btn-sm btn-primary" onclick="relAbrir(true)"><i class="ti ti-file-type-pdf"></i> Gerar relatório</button>' : '') + '</div>' +
    (d.unid ? '' : bloco('Por unidade', arr(un))) + (d.oss || d.unid ? '' : bloco('Por OSS', arr(os))) + bloco('Por trimestre', Object.keys(tri).sort().map(function (k) { return tri[k]; }), 170) + (d.indic ? '' : bloco('Por indicador', dpanPorIndicador(rows), 280)) +
    '<h4>Pareceres de onde vem este valor</h4>' + (gr.length ? gr.map(dpanCartaoParecer).join('') : '<p style="color:#6c757d;font-size:0.85rem;">O parecer informa um total, mas nenhuma linha de desconto foi lida nele. Abra o parecer na aba Pareceres CTAI para conferir.</p>') + '</div></aside>';
  e.querySelector('aside').focus(); e.querySelector('.dpan-det-corpo').scrollTop = 0;
}
document.addEventListener('click', function (ev) { var b = ev.target.closest && ev.target.closest('[data-det]'); if (b) dpanDetAbrir(JSON.parse(b.dataset.det)); });
document.addEventListener('keydown', function (ev) {
  var e = document.getElementById('dpan-det'); if (!e) return;
  if (ev.key === 'Escape') dpanDetFechar();
  if (ev.key === 'Tab') { var fs = e.querySelectorAll('button,a[href]'), a = fs[0], z = fs[fs.length - 1]; if (ev.shiftKey && (document.activeElement === a || document.activeElement === e.querySelector('aside'))) { ev.preventDefault(); z.focus(); } else if (!ev.shiftKey && document.activeElement === z) { ev.preventDefault(); a.focus(); } }
});

function dpanAno(a) { DPAN.ano = a; dpanAchCarregar(); }
function dpanRedesenhar() { var el = document.getElementById('dpan-corpo'); if (el) el.innerHTML = dpanHtml(); }
function dpanTitulo() { return '<div style="margin-bottom:12px;"><h2 style="margin:0;font-size:1.15rem;">Painel Geral dos descontos</h2><div style="font-size:0.82rem;color:#6c757d;">O que os pareceres técnicos da CTAI apontaram. Valores apontados, ainda não os efetivamente descontados.</div></div>'; }
async function dpanHtmlCompleto() {
  var ok = typeof dbCarregar === 'function' ? await dbCarregar(false) : false;
  if (!ok) return dpanTitulo() + '<div style="background:#fff3cd;padding:14px;border-radius:6px;">Não consegui abrir o banco de pareceres CTAI. Recarregue a página e tente de novo.</div>';
  if (!DPAN.ach || DPAN.achAno !== DPAN.ano) await dpanAchCarregar();
  return dpanTitulo() + '<div id="dpan-corpo">' + dpanHtml() + '</div>';
}


// ===================== ABA "ACHADOS (DESCONTOS)" =====================
// Achado = um apontamento de desconto lido de um parecer técnico da CTAI. Cada um mostra o parecer, o ID do documento e o processo SEI.
function dpanVista(v) { DPAN.vista = v; if (DPAN.achAno !== DPAN.ano || !DPAN.ach) dpanAchCarregar(); else dpanRedesenhar(); }
async function dpanAchCarregar() {
  var ano = DPAN.ano; DPAN.achCarregando = true; DPAN.achErro = ''; DPAN.ach = null; dpanRedesenhar();
  try {
    var r = await api('historico/achados', { ano: ano });
    if (ano !== DPAN.ano) return; // a pessoa já trocou de ano: vale a busca mais nova
    if (!r || r.ok === false) { DPAN.achErro = (r && r.erro) || 'Não consegui buscar os achados.'; DPAN.ach = null; }
    else { DPAN.ach = r.achados || []; DPAN.achMeta = { semSei: r.pareceres_sem_sei || 0, noAno: r.pareceres_no_ano || 0 }; DPAN.achAno = DPAN.ano; }
  } catch (e) { DPAN.achErro = 'Não consegui buscar os achados agora. Recarregue a página e tente de novo.'; DPAN.ach = null; }
  DPAN.achCarregando = false; dpanRedesenhar();
}
function dpanFiltro(k, v) {
  DPAN.f[k] = v;
  if ((k === 'oss' || k === 'tipo') && DPAN.f.unid && !dpanDoAno().some(function (p) { return dbNorm(p.unidade) === dbNorm(DPAN.f.unid) && dpanPassa(p, 'tri'); })) DPAN.f.unid = ''; // a unidade escolhida não é dessa OSS ou tipo
  dpanRedesenhar();
}
function dpanFiltroTxt() { var f = DPAN.f, o = []; if (f.oss) o.push('OSS ' + f.oss); if (f.unid) o.push(f.unid); if (f.tipo) o.push('tipo ' + f.tipo); if (f.tri) o.push(f.tri + 'º trimestre'); if (f.ind) o.push(f.ind === 'producao' ? 'só produção' : 'só qualidade'); return o; }
function dpanFiltroLimpar() { DPAN.f = { tri: '', tipo: '', oss: '', unid: '', ind: '', q: '' }; dpanRedesenhar(); }
function dpanPctTxt(x) { return x === '' || x === null || x === undefined ? '' : String(x).replace('.', ',') + '%'; }
function dpanMesTxt(m) { m = String(m || ''); if (m === 'marco') m = 'março'; return m ? m.charAt(0).toUpperCase() + m.slice(1) : '—'; }
function dpanParTxt(a) { return 'Parecer Técnico CTAI nº ' + (a.numero || '?') + '/' + (a.ano_parecer || '?'); }
function dpanSeiTxt(a) { return a.sei_documento ? 'Documento SEI ' + a.sei_documento + (a.sei_documento_numero ? ' (Parecer Técnico ' + a.sei_documento_numero + ')' : '') : 'Documento SEI não informado'; }
function dpanProcTxt(a) { return a.sei_processo ? 'Processo SEI ' + a.sei_processo : 'Processo SEI não informado'; }

function dpanAchFiltrados(semBusca) {
  var f = DPAN.f, q = semBusca ? '' : dbNorm(f.q);
  return (DPAN.ach || []).filter(function (a) {
    if (f.tri && String(a.trimestre) !== f.tri) return false;
    if (f.tipo && a.tipo_unidade !== f.tipo) return false;
    if (f.oss && dbNorm(a.oss || 'OSS não informada') !== dbNorm(f.oss)) return false;
    if (f.unid && dbNorm(a.unidade) !== dbNorm(f.unid)) return false;
    if (f.ind && a.tipo !== f.ind) return false;
    if (q && dbNorm([a.unidade, a.indicador, a.oss, a.contrato, a.sei_documento, a.sei_processo, a.numero + '/' + a.ano_parecer].join(' ')).indexOf(q) < 0) return false;
    return true;
  });
}
// junta as linhas mensais: um achado = um indicador dentro de um parecer
function dpanAchAgrupar(rows) {
  var pars = {}, ordem = [];
  rows.forEach(function (a) {
    var pk = String(a.parecer_id), g = pars[pk];
    if (!g) { g = pars[pk] = { a: a, itens: {}, ordemI: [], valor: 0 }; ordem.push(pk); }
    var ik = a.tabela + '|' + a.tipo + '|' + dbNorm(a.indicador), it = g.itens[ik];
    if (!it) { it = g.itens[ik] = { indicador: a.indicador, tipo: a.tipo, meses: [], valor: 0 }; g.ordemI.push(ik); }
    it.meses.push({ periodo: a.periodo, pct: a.pct_desconto, valor: Number(a.valor) }); it.valor += Number(a.valor); g.valor += Number(a.valor);
  });
  return ordem.map(function (k) { var g = pars[k]; g.lista = g.ordemI.map(function (i) { return g.itens[i]; }); return g; })
    .sort(function (x, y) { return (dbNorm(x.a.unidade) < dbNorm(y.a.unidade) ? -1 : dbNorm(x.a.unidade) > dbNorm(y.a.unidade) ? 1 : (Number(x.a.ano) * 10 + Number(x.a.trimestre)) - (Number(y.a.ano) * 10 + Number(y.a.trimestre))); });
}
function dpanMesesTxt(it) { return it.meses.map(function (m) { return dpanMesTxt(m.periodo) + (m.pct !== '' && m.pct !== null && m.pct !== undefined ? ' ' + dpanPctTxt(m.pct) : '') + ' = ' + brl(m.valor); }).join(' · '); }
function dpanSelect(k, rot, opcoes) {
  return '<label >' + rot + '<select onchange="dpanFiltro(\'' + k + '\',this.value)">' + opcoes.map(function (o) { return '<option value="' + dEsc(o[0]) + '"' + (DPAN.f[k] === o[0] ? ' selected' : '') + '>' + dEsc(o[1]) + '</option>'; }).join('') + '</select></label>';
}
function dpanCartaoParecer(g) {
    var a = g.a, ok = a.confere === 'sim';
    var cab = '<div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:baseline;"><div><strong style="font-size:0.95rem;">' + dEsc(a.unidade) + '</strong> <span style="color:#6c757d;font-size:0.78rem;">' + dEsc(a.tipo_unidade || '') + ' · ' + dEsc(a.trimestre) + 'º trimestre de ' + dEsc(a.ano) + '</span>' + (ok ? '' : ' <span title="' + dEsc(a.problemas || '') + '" style="background:#fff3cd;color:#664d03;border-radius:10px;padding:1px 8px;font-size:0.7rem;font-weight:700;">Conta não confere</span>') + '</div><div style="font-weight:800;font-variant-numeric:tabular-nums;">' + brl(g.valor) + '</div></div>' +
      '<div style="font-size:0.76rem;color:#495057;margin:3px 0 8px;line-height:1.5;">' + dEsc(dpanParTxt(a)) + ' · <strong>' + dEsc(dpanSeiTxt(a)) + '</strong> · <strong>' + dEsc(dpanProcTxt(a)) + '</strong>' + (a.contrato ? ' · Contrato de Gestão ' + dEsc(a.contrato) : '') + (a.oss ? ' · ' + dEsc(a.oss) : '') + (a.pdf_drive_url ? ' · <a href="' + dEsc(a.pdf_drive_url) + '" target="_blank" rel="noopener">abrir o PDF</a>' : '') + '</div>';
    var itens = '<table style="width:100%;border-collapse:collapse;font-size:0.8rem;"><thead><tr style="text-align:left;color:#6c757d;font-size:0.7rem;text-transform:uppercase;"><th style="padding:4px 6px;">Indicador</th><th style="padding:4px 6px;">Natureza</th><th style="padding:4px 6px;">Meses e percentuais</th><th style="padding:4px 6px;text-align:right;">Valor</th></tr></thead><tbody>' + g.lista.map(function (it) {
      return '<tr style="border-top:1px solid #f1f3f5;"><td style="padding:5px 6px;">' + dEsc(it.indicador) + '</td><td style="padding:5px 6px;">' + (it.tipo === 'producao' ? 'Produção' : 'Qualidade') + '</td><td style="padding:5px 6px;color:#495057;">' + dEsc(dpanMesesTxt(it)) + '</td><td style="padding:5px 6px;text-align:right;font-variant-numeric:tabular-nums;font-weight:600;">' + brl(it.valor) + '</td></tr>'; }).join('') + '</tbody></table>';
    return '<div style="background:#fff;border:1px solid ' + (ok ? '#dee2e6' : '#f1d27a') + ';border-radius:10px;padding:12px 14px;margin-bottom:10px;">' + cab + itens + '</div>';
}
function dpanAchadosHtml() {
  var topo = dpanPills();
  if (DPAN.achCarregando) return topo + '<div style="padding:24px;text-align:center;color:#6c757d;">Buscando os achados…</div>';
  if (DPAN.achErro) return topo + '<div style="background:#fff3cd;padding:14px;border-radius:6px;">' + dEsc(DPAN.achErro) + '</div>';
  if (!DPAN.ach) return topo + '<div style="padding:24px;text-align:center;color:#6c757d;">Abrindo…</div>';
  var todos = DPAN.ach;
  if (!todos.length) return topo + '<div style="background:#fff;border:1px dashed #ced4da;border-radius:10px;padding:30px;text-align:center;color:#6c757d;">Não há desconto apontado nos pareceres de ' + (DPAN.ano === 'todos' ? 'nenhum ano' : DPAN.ano) + ' que estão no banco' + (DPAN.achMeta && DPAN.achMeta.noAno ? ' (' + DPAN.achMeta.noAno + ' parecer(es) lido(s))' : '') + '. Importe os pareceres na aba <strong>Pareceres CTAI</strong>.</div>';
  var rows = dpanAchFiltrados(), gr = dpanAchAgrupar(rows);
  var total = rows.reduce(function (s, a) { return s + Number(a.valor); }, 0), nAch = gr.reduce(function (s, g) { return s + g.lista.length; }, 0);
  var prod = rows.filter(function (a) { return a.tipo === 'producao'; }).reduce(function (s, a) { return s + Number(a.valor); }, 0), qual = total - prod;
  var duvida = gr.filter(function (g) { return g.a.confere !== 'sim'; }), vDuv = duvida.reduce(function (s, g) { return s + g.valor; }, 0);
  var unids = {}; gr.forEach(function (g) { unids[dbNorm(g.a.unidade)] = 1; });
  var semSei = gr.filter(function (g) { return !g.a.sei_documento; }).length;
  var kpis = '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-bottom:14px;">' +
    dpanKpi('Valor total dos achados', brl(total), 'soma dos descontos apontados', '#842029') +
    dpanKpi('Achados', String(nAch), 'em ' + gr.length + ' parecer(es) de ' + Object.keys(unids).length + ' unidade(s)') +
    dpanKpi('Produção', brl(prod), dpanPct(prod, total) + ' do total') +
    dpanKpi('Qualidade', brl(qual), dpanPct(qual, total) + ' do total') + '</div>';
  var avisos = '';
  if (duvida.length) avisos += '<div style="background:#fff3cd;color:#664d03;border-radius:6px;padding:9px 12px;font-size:0.82rem;margin-bottom:10px;"><strong>Atenção:</strong> ' + duvida.length + ' parecer(es) com a conta que não confere somam ' + brl(vDuv) + ' do total acima. Eles aparecem marcados na lista; vale conferir no documento do SEI antes de usar o valor.</div>';
  if (semSei) avisos += '<div style="background:#e7f1ff;color:#084298;border-radius:6px;padding:9px 12px;font-size:0.82rem;margin-bottom:10px;">' + semSei + ' parecer(es) foram importados antes do leitor de PDF e não têm o número do documento no SEI. Importe-os de novo pelo PDF para registrar.</div>';
  var filtros = dpanFiltrosHtml(true);
  var lista = gr.length ? gr.map(dpanCartaoParecer).join('') : '<div style="padding:20px;text-align:center;color:#6c757d;">Nenhum achado com esses filtros.</div>';
  return topo + kpis + avisos + filtros + lista + '<div style="font-size:0.74rem;color:#6c757d;margin-top:6px;">Valores apontados pela CTAI nos pareceres técnicos, não necessariamente descontados. Um achado é um indicador com desconto dentro de um parecer.</div>';
}

// PDF para conferência manual: abre a impressão do navegador (escolha "Salvar como PDF" ou imprima).
function dpanImprimirAchados(recorte, nome) {
  var rows = recorte || dpanAchFiltrados(), gr = dpanAchAgrupar(rows); if (!gr.length) return;
  var f = DPAN.f, filtroTxt = ['Ano: ' + (DPAN.ano === 'todos' ? 'todos' : DPAN.ano)];
  if (f.tri) filtroTxt.push(f.tri + 'º trimestre'); if (f.tipo) filtroTxt.push(f.tipo); if (f.oss) filtroTxt.push('OSS: ' + f.oss); if (f.unid) filtroTxt.push('Unidade: ' + f.unid); if (f.ind) filtroTxt.push(f.ind === 'producao' ? 'só produção' : 'só qualidade'); if (nome) filtroTxt.push('Detalhamento: ' + nome); else if (f.q) filtroTxt.push('busca: "' + f.q + '"');
  var total = gr.reduce(function (s, g) { return s + g.valor; }, 0), nAch = gr.reduce(function (s, g) { return s + g.lista.length; }, 0);
  var prod = rows.filter(function (a) { return a.tipo === 'producao'; }).reduce(function (s, a) { return s + Number(a.valor); }, 0);
  var agora = new Date(), quem = (typeof usuarioAtual !== 'undefined' && usuarioAtual && (usuarioAtual.nome || usuarioAtual.email)) || '';
  var secoes = gr.map(function (g) {
    var a = g.a;
    return '<section><h3>' + dEsc(a.unidade) + ' <small>(' + dEsc(a.tipo_unidade || '') + ') · ' + dEsc(a.trimestre) + 'º trimestre de ' + dEsc(a.ano) + '</small></h3>' +
      '<p class="id"><b>' + dEsc(dpanParTxt(a)) + '</b> · <b>' + dEsc(dpanSeiTxt(a)) + '</b> · <b>' + dEsc(dpanProcTxt(a)) + '</b>' + (a.contrato ? ' · Contrato de Gestão ' + dEsc(a.contrato) : '') + (a.oss ? ' · ' + dEsc(a.oss) : '') + (a.confere === 'sim' ? '' : ' · <span class="av">ATENÇÃO: a conta deste parecer não confere (' + dEsc(a.problemas || '') + ')</span>') + '</p>' +
      '<table><thead><tr><th class="ck">Conferido</th><th>Indicador</th><th>Natureza</th><th>Meses, percentuais e valores</th><th class="v">Valor apontado</th><th class="obs">Observação da conferência</th></tr></thead><tbody>' +
      g.lista.map(function (it) { return '<tr><td class="ck">☐</td><td>' + dEsc(it.indicador) + '</td><td>' + (it.tipo === 'producao' ? 'Produção' : 'Qualidade') + '</td><td>' + dEsc(dpanMesesTxt(it)) + '</td><td class="v">' + brl(it.valor) + '</td><td class="obs"></td></tr>'; }).join('') +
      '<tr class="sub"><td colspan="4">Subtotal deste parecer (' + g.lista.length + ' achado(s))</td><td class="v">' + brl(g.valor) + '</td><td></td></tr></tbody></table></section>';
  }).join('');
  var html = '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Conferência dos descontos apontados</title><style>' +
    '@page{size:A4 landscape;margin:12mm 10mm 14mm;}*{box-sizing:border-box;}body{font-family:Arial,Helvetica,sans-serif;color:#111;font-size:10pt;margin:0;}' +
    'h1{font-size:15pt;margin:0 0 2px;}.sub1{color:#444;font-size:9pt;margin:0 0 8px;}.res{border:1px solid #999;padding:6px 10px;margin:8px 0 14px;font-size:10pt;}.res b{font-size:11pt;}' +
    'section{margin:0 0 14px;page-break-inside:avoid;}h3{font-size:11.5pt;margin:0 0 2px;border-bottom:1.5px solid #222;padding-bottom:2px;}h3 small{font-weight:normal;color:#444;font-size:9pt;}' +
    'p.id{margin:3px 0 5px;font-size:9pt;line-height:1.45;}.av{color:#a00;font-weight:bold;}table{width:100%;border-collapse:collapse;font-size:9pt;}th,td{border:1px solid #888;padding:3px 5px;vertical-align:top;}th{background:#eee;text-align:left;font-size:8.5pt;}' +
    '.ck{width:64px;text-align:center;font-size:12pt;}.v{width:96px;text-align:right;white-space:nowrap;}.obs{width:190px;}tr.sub td{font-weight:bold;background:#f5f5f5;}tr{page-break-inside:avoid;}' +
    '.ass{margin-top:22px;display:flex;gap:40px;font-size:10pt;}.ass div{flex:1;border-top:1px solid #000;padding-top:3px;}' +
    '</style></head><body><h1>Conferência dos descontos apontados nos pareceres técnicos da CTAI</h1>' +
    '<p class="sub1">' + dEsc(filtroTxt.join(' · ')) + ' — gerado em ' + dEsc(agora.toLocaleDateString('pt-BR') + ' às ' + agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })) + (quem ? ' por ' + dEsc(quem) : '') + '</p>' +
    '<div class="res"><b>Total apontado: ' + brl(total) + '</b> &nbsp;·&nbsp; ' + nAch + ' achado(s) em ' + gr.length + ' parecer(es) &nbsp;·&nbsp; Produção ' + brl(prod) + ' &nbsp;·&nbsp; Qualidade ' + brl(total - prod) + '<br><span style="font-size:8.5pt;color:#444;">Valores apontados pela CTAI, não necessariamente descontados. Confira cada linha com o documento indicado no SEI.</span></div>' +
    secoes + '<div class="ass"><div>Conferido por</div><div>Data</div><div>Observações gerais</div></div></body></html>';
  var fr = document.createElement('iframe'); fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  fr.onload = function () { try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e) { alert('Não consegui abrir a impressão. Tente de novo.'); } setTimeout(function () { fr.remove(); }, 120000); };
  document.body.appendChild(fr); fr.srcdoc = html;
}
