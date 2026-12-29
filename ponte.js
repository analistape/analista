// ponte.js — faz o papel do antigo servidor do Google. As telas de Descontos e de Pareceres CTAI pedem dados com api('rota', {...});
// aqui cada pedido vira uma leitura ou gravação no Supabase, e a resposta sai no mesmo formato de antes.
var usuarioAtual = null;

function escHtml(s) { return String(s === null || s === undefined ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function mostrarToast(mensagem, ms) {
  var c = document.getElementById('toast-container');
  if (!c) { c = document.createElement('div'); c.id = 'toast-container'; document.body.appendChild(c); }
  var t = document.createElement('div'); t.className = 'toast-chegada'; t.setAttribute('role', 'status');
  t.innerHTML = '<i class="ti ti-bell"></i><span>' + escHtml(mensagem) + '</span>'; c.appendChild(t);
  requestAnimationFrame(function () { t.classList.add('visivel'); });
  setTimeout(function () { t.classList.remove('visivel'); setTimeout(function () { t.remove(); }, 300); }, ms || 5000);
}
function pErro(e) {
  var m = (e && (e.message || e.error_description)) || String(e || 'erro desconhecido');
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Sem resposta do banco de dados. Confira a internet e tente de novo.';
  if (/row-level security|permission denied/i.test(m)) return 'Seu acesso não permite esta ação.';
  return m;
}
function pOk(r) { if (r.error) throw r.error; return r.data; }
// O banco devolve no máximo 1.000 linhas por vez: busca em blocos até acabar.
async function pTudo(montar) {
  var out = [], n = 1000;
  for (var i = 0; ; i += n) { var d = pOk(await montar().range(i, i + n - 1)); out = out.concat(d); if (d.length < n) return out; }
}
function pVazio(x) { return x === null || x === undefined ? '' : x; }
function pChave(p) { return [String(p.unidade).trim().toLowerCase(), Number(p.ano), Number(p.trimestre)].join('|'); }
var P_COLS = 'id,numero,ano_parecer,ano,trimestre,unidade,tipo_unidade,oss,contrato,sei_documento,sei_documento_numero,sei_processo,confere,problemas,sem_desconto,desc_producao,desc_qualidade,desc_total,arquivo,importado_em,perfis(nome)';
function pParecer(p) {
  var o = {}; Object.keys(p).forEach(function (k) { if (k !== 'perfis') o[k] = pVazio(p[k]); });
  o.confere = p.confere ? 'sim' : 'não'; o.importado_por = (p.perfis && p.perfis.nome) || ''; o.chave = pChave(p); o.ano_parecer = String(pVazio(p.ano_parecer));
  return o;
}
async function pSha(buf) { var h = await crypto.subtle.digest('SHA-256', buf); return Array.prototype.map.call(new Uint8Array(h), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
function pBytes(b64) { var s = atob(b64), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
function pParametros(linhas) {
  var m = {}; linhas.forEach(function (l) { m[l.chave] = l; });
  return Object.keys(DESC_PARAMETROS_PADRAO).map(function (k) { var d = DESC_PARAMETROS_PADRAO[k], l = m[k]; return { chave: k, valor: l ? l.valor : d.valor, confirmado: l ? l.confirmado : d.confirmado, nota: d.nota }; });
}
function pFichaCampos(salvos) {
  var m = {}; (salvos || []).forEach(function (c) { m[c.chave] = c; });
  return descFichaLocalPadrao().map(function (c) { var s = m[c.chave]; if (s) { c.valor = pVazio(s.valor); c.origem = pVazio(s.origem); c.confirmado = s.confirmado === 'sim' ? 'sim' : 'nao'; c.salvo = true; } return c; });
}
function pFichaMapa(campos) { return campos ? fichaMapa(campos) : fichaMapa([]); }
function pMeses(ano, tri) { return [1, 2, 3].map(function (k) { return ano + '-' + String((+tri - 1) * 3 + k).padStart(2, '0'); }); }
function pNorm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim(); }

var ROTAS = {
  // ---------- Pareceres da CTAI ----------
  'historico/listar': async function () {
    var ps = await pTudo(function () { return sb.from('pareceres').select(P_COLS).order('id'); });
    var er = await pTudo(function () { return sb.from('parecer_notas').select('texto,pareceres!inner(unidade,ano,trimestre,numero,ano_parecer)').eq('tipo', 'errata').order('id'); });
    return { pareceres: ps.map(pParecer), erratas: er.map(function (e) { return Object.assign({ texto: e.texto }, e.pareceres); }) };
  },
  'historico/obter': async function (b) {
    var p = pOk(await sb.from('pareceres').select(P_COLS + ',resultados').eq('id', b.id).single());
    var ap = await pTudo(function () { return sb.from('parecer_apontamentos').select('id,tabela,tipo,indicador,periodo,pct_desconto,valor').eq('parecer_id', b.id).order('id'); });
    var nt = await pTudo(function () { return sb.from('parecer_notas').select('tipo,texto').eq('parecer_id', b.id).order('id'); });
    return { parecer: pParecer(p), apontamentos: ap.map(function (a) { a.pct_desconto = pVazio(a.pct_desconto); return a; }), notas: nt, resultados: (p.resultados || []).map(function (r) { Object.keys(r).forEach(function (k) { r[k] = pVazio(r[k]); }); return r; }) };
  },
  'historico/achados': async function (b) {
    var filtro = function (q) { return b.ano && b.ano !== 'todos' ? q.eq('ano', Number(b.ano)) : q; };
    var ps = await pTudo(function () { return filtro(sb.from('pareceres').select(P_COLS)).order('id'); }), m = {}; ps.forEach(function (p) { m[p.id] = pParecer(p); });
    var ap = await pTudo(function () { var q = sb.from('parecer_apontamentos').select('id,parecer_id,tabela,tipo,indicador,periodo,pct_desconto,valor,pareceres!inner(ano)').gt('valor', 0); return (b.ano && b.ano !== 'todos' ? q.eq('pareceres.ano', Number(b.ano)) : q).order('id'); });
    return { pareceres_no_ano: ps.length, pareceres_sem_sei: ps.filter(function (p) { return !p.sei_documento || !p.sei_processo; }).length,
      achados: ap.filter(function (a) { return m[a.parecer_id]; }).map(function (a) { var p = m[a.parecer_id]; return { parecer_id: a.parecer_id, tabela: a.tabela, tipo: a.tipo, indicador: a.indicador, periodo: a.periodo, pct_desconto: pVazio(a.pct_desconto), valor: Number(a.valor), unidade: p.unidade, tipo_unidade: p.tipo_unidade, oss: p.oss, contrato: p.contrato, ano: p.ano, trimestre: p.trimestre, numero: p.numero, ano_parecer: p.ano_parecer, sei_documento: p.sei_documento, sei_documento_numero: p.sei_documento_numero, sei_processo: p.sei_processo, confere: p.confere }; }) };
  },
  'historico/importar': async function (b) {
    var novos = 0, subst = 0, rej = [];
    for (var i = 0; i < b.pareceres.length; i++) {
      var r = Object.assign({}, b.pareceres[i]), b64 = r.pdf_base64; delete r.pdf_base64; delete r.texto_md;
      if (b64) {
        var bytes = pBytes(b64), hash = await pSha(bytes), caminho = usuarioAtual.setor_id + '/' + hash + '.pdf';
        var ja = pOk(await sb.from('pareceres').select('unidade,numero,ano,trimestre,ano_parecer').eq('pdf_hash', hash).limit(1))[0];
        if (ja && (pNorm(ja.unidade) !== pNorm(r.meta.unidade) || Number(ja.ano) !== Number(r.meta.ano) || Number(ja.trimestre) !== Number(r.meta.trimestre))) { rej.push(r.arquivo + ': este mesmo PDF já está no banco como ' + ja.unidade + ', ' + ja.trimestre + 'º tri/' + ja.ano); continue; }
        var up = await sb.storage.from('pareceres-pdf').upload(caminho, new Blob([bytes], { type: 'application/pdf' }), { upsert: false, contentType: 'application/pdf' });
        if (up.error && !/exists|Duplicate/i.test(up.error.message)) throw up.error;
        r.pdf_path = caminho; r.pdf_hash = hash;
      }
      var g = pOk(await sb.rpc('guardar_parecer', { p: r }));
      if (g.rejeitado) rej.push(g.rejeitado); else if (g.novo) novos++; else subst++;
    }
    return { novos: novos, substituidos: subst, rejeitados: rej };
  },
  'historico/remover': async function (b) {
    var d = pOk(await sb.from('pareceres').delete().eq('id', b.id).select('id'));
    if (!d.length) throw new Error('Só o administrador remove pareceres do banco.');
    return { removido: true };
  },
  // ---------- Processo de desconto ----------
  'descontos/listar': async function () {
    var ds = await pTudo(function () { return sb.from('descontos').select('id,registro,itens').order('id'); });
    var pm = paramsMapa(pOk(await sb.from('desconto_parametros').select('chave,valor'))), fs = {};
    (await pTudo(function () { return sb.from('contrato_fichas').select('unidade_chave,campos').order('unidade_chave'); })).forEach(function (f) { fs[f.unidade_chave] = f.campos; });
    return { descontos: ds.map(function (d) {
      var r = Object.assign({}, d.registro, { id: d.id }), f = calcularFicha(r, d.itens, pm, null, pFichaMapa(fs[pNorm(r.unidade)]));
      r.resumo = { apontado: f.totais.apontado, a_descontar: f.a_descontar, proxima_acao: f.proxima_acao, prazo_defesa: f.prazos.prazo_defesa, alertas: f.alertas.filter(function (x) { return x.nivel !== 'info'; }).length, alertas_erro: f.alertas.filter(function (x) { return x.nivel === 'erro'; }).length };
      return r;
    }) };
  },
  'descontos/obter': async function (b) {
    var d = pOk(await sb.from('descontos').select('id,registro,itens,atualizado_em').eq('id', b.id).single());
    var ev = pOk(await sb.from('desconto_eventos').select('quando,usuario,evento,detalhe').eq('desconto_id', b.id).order('id', { ascending: false }).limit(200)).reverse();
    return { desconto: Object.assign({}, d.registro, { id: d.id, atualizado_em: d.atualizado_em }), itens: d.itens, eventos: ev.map(function (e) { e.quando = new Date(e.quando).toLocaleString('sv-SE').slice(0, 16); return e; }) };
  },
  'descontos/salvar': async function (b) {
    var itens = b.itens.map(function (it) { var o = {}; Object.keys(it).forEach(function (k) { if (k.charAt(0) !== '_') o[k] = it[k]; }); return o; });
    var r = pOk(await sb.rpc('salvar_desconto', { p_registro: b.registro, p_itens: itens }));
    b.registro.atualizado_em = r.atualizado_em; return { id: r.id };
  },
  'descontos/parametros': async function () { return { parametros: pParametros(pOk(await sb.from('desconto_parametros').select('chave,valor,confirmado'))) }; },
  'descontos/parametros-salvar': async function (b) {
    if (usuarioAtual.perfil !== 'admin') throw new Error('Só o administrador altera os parâmetros.');
    pOk(await sb.from('desconto_parametros').upsert(b.parametros.map(function (p) { return { chave: p.chave, valor: String(p.valor), confirmado: p.confirmado === 'sim' ? 'sim' : 'nao', atualizado_por: usuarioAtual.id, atualizado_em: new Date().toISOString() }; })).select('chave'));
    return ROTAS['descontos/parametros']();
  },
  'descontos/ficha-obter': async function (b) {
    var f = pOk(await sb.from('contrato_fichas').select('contrato,campos').eq('unidade_chave', pNorm(b.unidade)).maybeSingle());
    return { campos: pFichaCampos(f && f.campos), contrato: (f && f.contrato) || '' };
  },
  'descontos/ficha-salvar': async function (b) {
    pOk(await sb.from('contrato_fichas').upsert({ unidade_chave: pNorm(b.unidade), unidade: b.unidade, contrato: b.contrato || null, campos: b.campos, atualizado_por: usuarioAtual.id, atualizado_em: new Date().toISOString() }).select('unidade_chave'));
    return { campos: pFichaCampos(b.campos) };
  },
  // ---------- Fontes externas (CNES, SIH, SIA importados à mão) ----------
  'descontos/ref-resumo': async function () { return { resumo: await pTudo(function () { return sb.from('referencias_resumo').select('*').order('fonte').order('cnes'); }) }; },
  'descontos/ref-consultar': async function (b) { return { referencias: pOk(await sb.from('referencias_externas').select('competencia,valor').eq('cnes', String(b.cnes).trim()).eq('fonte', b.fonte).eq('chave', String(b.chave).trim()).in('competencia', b.competencias).order('competencia')) }; },
  'descontos/ref-importar': async function (b) {
    var m = {}, ig = 0;
    b.linhas.forEach(function (l) {
      var o = { fonte: String(l.fonte || '').trim(), cnes: String(l.cnes || '').trim(), competencia: String(l.competencia || '').trim(), chave: String(l.chave || '').trim() };
      if (!o.fonte || !o.cnes || !o.chave || !/^\d{4}-(0[1-9]|1[0-2])$/.test(o.competencia) || !/\d/.test(String(l.valor || ''))) { ig++; return; }
      o.valor = num(l.valor); o.arquivo = b.arquivo || null; o.importado_por = usuarioAtual.id; o.importado_em = new Date().toISOString(); m[[o.fonte, o.cnes, o.competencia, o.chave].join('|')] = o;
    });
    var ls = Object.keys(m).map(function (k) { return m[k]; }); if (!ls.length) return { novos: 0, atualizados: 0, ignoradas: ig };
    var antes = (await sb.from('referencias_externas').select('*', { count: 'exact', head: true })).count || 0;
    pOk(await sb.from('referencias_externas').upsert(ls).select('fonte'));
    var novos = ((await sb.from('referencias_externas').select('*', { count: 'exact', head: true })).count || 0) - antes;
    return { novos: novos, atualizados: ls.length - novos, ignoradas: ig };
  },
  'descontos/necessidades': async function () {
    var ds = await pTudo(function () { return sb.from('descontos').select('registro,itens').order('id'); }), falta = [];
    for (var i = 0; i < ds.length; i++) for (var k = 0; k < ds[i].itens.length; k++) {
      var r = ds[i].registro, it = ds[i].itens[k]; if (!it.fonte_externa || !it.chave_externa) continue;
      var comps = pMeses(r.ano, r.trimestre), tem = r.cnes ? (await ROTAS['descontos/ref-consultar']({ cnes: r.cnes, fonte: it.fonte_externa, chave: it.chave_externa, competencias: comps })).referencias.map(function (x) { return x.competencia; }) : [];
      var f = comps.filter(function (c) { return tem.indexOf(c) < 0; });
      if (f.length) falta.push({ unidade: r.unidade, ano: r.ano, trimestre: r.trimestre, fonte: it.fonte_externa, cnes: r.cnes, chave: it.chave_externa, competencias: f });
    }
    return { falta: falta };
  },
  'contratos/ler': async function () { throw new Error('A leitura automática do contrato no Drive ainda não está ligada nesta versão. Preencha a ficha à mão, com o contrato aberto.'); }
};
async function api(rota, corpo) {
  if (!ROTAS[rota]) return { ok: false, erro: 'Função ainda não disponível nesta versão (' + rota + ').' };
  try { return Object.assign({ ok: true }, await ROTAS[rota](corpo || {})); }
  catch (e) {
    if (typeof sb !== 'undefined' && usuarioAtual) { try { sb.from('erros').insert({ usuario_id: usuarioAtual.id, onde: rota, mensagem: pErro(e).slice(0, 300) }).then(function () {}, function () {}); } catch (x) { /* não atrapalha o uso */ } }
    return { ok: false, erro: pErro(e) };
  }
}
