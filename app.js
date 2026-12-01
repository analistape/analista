// app.js — Analista (app único). Login, Entrada de pareceres, Descontos (Painel Geral + Achados, Análise por unidade), Usuários.
// Dados no Supabase (projeto Analista HUB SP). A chave abaixo é pública por desenho: quem protege os dados é a segurança por linha do banco.
var SUPA_URL = 'https://fztodtncbdqwsasxskkm.supabase.co';
var SUPA_KEY = 'sb_publishable_Hkc9vJoWy4OQ6Ys-oo2dtA_kHY5jCPU';
var VERSAO = '0.1 (01/12/2026)';
var sb = window.__SB__ || supabase.createClient(SUPA_URL, SUPA_KEY);
if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';

var S = { user: null, perfil: null, rota: 'inicio', dados: null, carregando: false, aba: 'panorama', sub: 'geral', ano: '', parecerSel: '', fila: [], msg: '' };
var $app = document.getElementById('app');

// ---------- utilidades ----------
function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function brl(x) { return 'R$ ' + (Number(x) || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function r2(x) { return Math.round((Number(x) + 1e-9) * 100) / 100; }
function lerBR(t) { var s = String(t || '').trim().replace(/R\$\s*/i, '').replace(/\./g, '').replace(',', '.'); if (!/^\d+(\.\d{1,2})?$/.test(s)) return null; return Number(s); }
function mesBonito(m) { var t = String(m || ''); if (t === 'trimestre') return 'Trimestre'; if (t === 'marco') t = 'março'; return t ? t.charAt(0).toUpperCase() + t.slice(1) : '—'; }
function etq(txt, cor) { return '<span class="etq e-' + cor + '">' + esc(txt) + '</span>'; }
function aviso(txt, cor) { return '<div class="aviso ' + cor + '">' + txt + '</div>'; }
function eh(menu) { var p = S.perfil; return !!p && p.ativo && (p.perfil === 'admin' || (p.menus || []).indexOf(menu) > -1); }
function msgErro(e) { var m = (e && (e.message || e.error_description)) || String(e || 'erro desconhecido'); return m; }
function nomeParecer(p) { return 'Parecer Técnico CTAI ' + p.numero + '/' + p.ano_parecer; }
function idSei(p) { return p.sei_documento ? 'documento SEI ' + p.sei_documento + (p.sei_documento_numero ? ', Parecer Técnico ' + p.sei_documento_numero + ' no SEI' : '') : 'documento SEI não identificado'; }
function rotuloParecer(p) { return p.unidade + ' — ' + p.trimestre + 'º tri/' + p.ano + ' — ' + nomeParecer(p) + ' (' + idSei(p) + ')'; }
async function registrarErro(onde, e) { try { await sb.from('erros').insert({ usuario_id: S.user && S.user.id, onde: onde, mensagem: String(msgErro(e)).slice(0, 300) }); } catch (x) { /* não atrapalha o uso */ } }

// ---------- entrada no sistema ----------
async function iniciar() {
  var r = await sb.auth.getSession();
  S.user = r.data.session ? r.data.session.user : null;
  sb.auth.onAuthStateChange(function (ev, ses) { var novo = ses ? ses.user : null; if ((novo && novo.id) !== (S.user && S.user.id)) { S.user = novo; S.perfil = null; S.dados = null; carregarPerfil().then(desenhar); } });
  if (S.user) await carregarPerfil();
  window.addEventListener('hashchange', function () { S.rota = (location.hash.replace('#/', '') || 'inicio'); desenhar(); });
  S.rota = (location.hash.replace('#/', '') || 'inicio');
  desenhar();
}
async function carregarPerfil() {
  if (!S.user) return;
  var r = await sb.from('perfis').select('*').eq('id', S.user.id).maybeSingle();
  S.perfil = r.data || null;
}
function telaLogin(modoCriar) {
  $app.innerHTML = '<div class="login"><div class="cartao"><h2>Analista</h2><p class="sub">Entre com seu e-mail e senha.</p>' +
    (modoCriar ? '<label for="l_nome">Seu nome</label><input id="l_nome" autocomplete="name" style="width:100%">' : '') +
    '<label for="l_email">E-mail</label><input id="l_email" type="email" autocomplete="username" style="width:100%">' +
    '<label for="l_senha">Senha' + (modoCriar ? ' (mínimo 8 caracteres)' : '') + '</label><input id="l_senha" type="password" autocomplete="' + (modoCriar ? 'new-password' : 'current-password') + '" style="width:100%">' +
    '<p id="l_msg"></p><div class="linha"><button class="prim" id="l_ok">' + (modoCriar ? 'Pedir acesso' : 'Entrar') + '</button><button class="sec" id="l_troca">' + (modoCriar ? 'Já tenho acesso' : 'Pedir acesso') + '</button></div>' +
    (modoCriar ? '<p class="mudo peq">Depois de criar, o administrador precisa liberar o seu acesso.</p>' : '') + '</div></div>';
  document.getElementById('l_troca').onclick = function () { telaLogin(!modoCriar); };
  document.getElementById('l_ok').onclick = async function () {
    var m = document.getElementById('l_msg'), email = document.getElementById('l_email').value.trim(), senha = document.getElementById('l_senha').value;
    if (!email || !senha) { m.innerHTML = aviso('Preencha e-mail e senha.', 'av'); return; }
    if (modoCriar && senha.length < 8) { m.innerHTML = aviso('A senha precisa ter pelo menos 8 caracteres.', 'av'); return; }
    this.disabled = true; m.textContent = 'Aguarde…';
    var r = modoCriar ? await sb.auth.signUp({ email: email, password: senha, options: { data: { nome: document.getElementById('l_nome').value.trim() } } }) : await sb.auth.signInWithPassword({ email: email, password: senha });
    this.disabled = false;
    if (r.error) { m.innerHTML = aviso('Não deu certo: ' + esc(/Invalid login/i.test(r.error.message) ? 'e-mail ou senha incorretos (ou o e-mail ainda não foi confirmado).' : r.error.message), 'erro'); return; }
    if (modoCriar && !r.data.session) { m.innerHTML = aviso('Pedido criado. Se chegar um e-mail de confirmação, clique no link. Depois, aguarde o administrador liberar o seu acesso.', 'ok'); return; }
  };
}
async function sair() { await sb.auth.signOut(); S.user = null; S.perfil = null; S.dados = null; desenhar(); }

// ---------- estrutura da tela ----------
function itensMenu() {
  var m = [['inicio', 'Início']];
  if (eh('descontos')) { m.push(['entrada', 'Entrada de pareceres']); m.push(['descontos', 'Descontos']); }
  if (S.perfil && S.perfil.perfil === 'admin') m.push(['usuarios', 'Usuários']);
  return m;
}
function desenhar() {
  if (!S.user) return telaLogin(false);
  if (!S.perfil) { $app.innerHTML = '<p class="carregando">Carregando seu perfil…</p>'; carregarPerfil().then(function () { if (!S.perfil) $app.innerHTML = '<div class="login"><div class="cartao"><h2>Perfil não encontrado</h2><p>Saia e entre de novo. Se continuar, avise o administrador.</p><button class="prim" onclick="sair()">Sair</button></div></div>'; else desenhar(); }); return; }
  if (!S.perfil.ativo) { $app.innerHTML = '<div class="login"><div class="cartao"><h2>Acesso aguardando liberação</h2><p>Seu pedido foi recebido. O administrador precisa liberar o seu acesso. Depois é só entrar de novo.</p><button class="prim" onclick="sair()">Sair</button></div></div>'; return; }
  var itens = itensMenu(), ok = itens.some(function (i) { return i[0] === S.rota; });
  if (!ok) S.rota = 'inicio';
  $app.innerHTML = '<div class="casca"><nav class="menu"><h1>Analista</h1>' + itens.map(function (i) { return '<a href="#/' + i[0] + '" class="' + (i[0] === S.rota ? 'ativo' : '') + '">' + esc(i[1]) + '</a>'; }).join('') +
    '<div class="rodape">' + esc(S.perfil.nome) + '<br>' + esc(S.perfil.email || '') + '<button id="b_sair">Sair</button><br>Versão ' + VERSAO + '<br>Cleuton Vieira</div></nav><main class="conteudo" id="tela"></main></div>';
  document.getElementById('b_sair').onclick = sair;
  var f = { inicio: telaInicio, entrada: telaEntrada, descontos: telaDescontos, usuarios: telaUsuarios }[S.rota];
  f();
}
function tela(html) { var t = document.getElementById('tela'); if (t) t.innerHTML = html; }

// ---------- dados de Descontos ----------
async function carregarDados(forcar) {
  if (S.dados && !forcar) return S.dados;
  if (S.carregando) return null;
  S.carregando = true;
  try {
    var q = function (t, sel) { return sb.from(t).select(sel).range(0, 4999); };
    var rs = await Promise.all([
      q('pareceres', 'id,numero,ano_parecer,ano,trimestre,unidade,tipo_unidade,oss,contrato,sei_documento,sei_documento_numero,sei_processo,confere,problemas,sem_desconto,importado_em'),
      q('parecer_apontamentos', 'id,parecer_id,tabela,tipo,indicador,periodo,pct_desconto,valor'),
      q('analise_descontos', 'id,apontamento_id,parecer_id,decisao,valor_acatado,justificativa,decidido_em')]);
    for (var i = 0; i < rs.length; i++) if (rs[i].error) throw rs[i].error;
    // Meses com desconto zero (0% / R$ 0,00) não precisam de decisão: ficam de fora das listas.
    var d = { pareceres: rs[0].data, apont: rs[1].data.filter(function (a) { return (Number(a.valor) || 0) > 0; }), analises: {} };
    rs[2].data.forEach(function (a) { d.analises[a.apontamento_id] = a; });
    d.porId = {}; d.pareceres.forEach(function (p) { d.porId[p.id] = p; });
    S.dados = d;
    if (!S.ano) { var anos = d.pareceres.map(function (p) { return p.ano; }).filter(Boolean); S.ano = anos.length ? String(Math.max.apply(null, anos)) : ''; }
    return d;
  } catch (e) { registrarErro('carregar dados', e); S.msg = 'Não consegui carregar os dados: ' + msgErro(e); return null; }
  finally { S.carregando = false; }
}
function decisaoDe(ap) { var a = S.dados.analises[ap.id]; return a ? a.decisao : 'pendente'; }
function valorMantido(ap) { var a = S.dados.analises[ap.id]; if (!a || a.decisao === 'pendente') return null; return Number(a.valor_acatado) || 0; }
function rotDecisao(d) { return { pendente: ['Sem decisão', 'av'], acatado: ['Acatado', 'info'], parcial: ['Acatado em parte', 'info'], nao_acatado: ['Não acatado', 'info'] }[d] || ['—', 'av']; }

// ---------- Início ----------
async function telaInicio() {
  tela('<h2>Início</h2><p class="sub">Olá, ' + esc(S.perfil.nome) + '.</p><div id="ini"></div>');
  if (!eh('descontos')) { document.getElementById('ini').innerHTML = aviso('Seu acesso ainda não tem nenhuma área liberada. Fale com o administrador.', 'info'); return; }
  var d = await carregarDados(); if (!d) { document.getElementById('ini').innerHTML = aviso(esc(S.msg), 'erro'); return; }
  var pend = d.apont.filter(function (a) { return decisaoDe(a) === 'pendente'; }).length, rev = d.pareceres.filter(function (p) { return !p.confere; }).length;
  document.getElementById('ini').innerHTML = '<div class="kpis"><div class="kpi"><b>' + d.pareceres.length + '</b><span>pareceres no sistema</span></div><div class="kpi"><b>' + pend + '</b><span>descontos ainda sem decisão</span></div><div class="kpi"><b>' + rev + '</b><span>pareceres para revisar (contas não fecharam)</span></div></div>' +
    '<div class="cartao"><b>Por onde começar</b><ol><li><a href="#/entrada">Entrada de pareceres</a>: envie os PDFs baixados do SEI.</li><li><a href="#/descontos">Descontos</a>: veja o Painel Geral e os Achados, depois decida cada desconto em Análise por unidade.</li></ol></div>';
}

// ---------- Entrada de pareceres ----------
function telaEntrada() {
  tela('<h2>Entrada de pareceres</h2><p class="sub">Envie os PDFs dos Pareceres Técnicos da CTAI baixados do SEI. O sistema lê tudo, confere as contas e só então você salva.</p>' +
    '<div class="drop" id="drop">Arraste os PDFs aqui ou clique para escolher<input id="arq" type="file" accept="application/pdf" multiple hidden></div><div id="fila"></div>');
  var drop = document.getElementById('drop'), inp = document.getElementById('arq');
  drop.onclick = function () { inp.click(); };
  drop.ondragover = function (e) { e.preventDefault(); drop.classList.add('sobre'); };
  drop.ondragleave = function () { drop.classList.remove('sobre'); };
  drop.ondrop = function (e) { e.preventDefault(); drop.classList.remove('sobre'); lerArquivos(e.dataTransfer.files); };
  inp.onchange = function () { lerArquivos(inp.files); inp.value = ''; };
  desenharFila();
}
async function sha256(buf) { var h = await crypto.subtle.digest('SHA-256', buf); return Array.prototype.map.call(new Uint8Array(h), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
async function lerArquivos(files) {
  var lista = Array.prototype.slice.call(files);
  for (var i = 0; i < lista.length; i++) {
    var f = lista[i], it = { nome: f.name, estado: 'lendo', problemas: [], liberado: false };
    S.fila.push(it); desenharFila();
    try {
      if (f.size > 30 * 1024 * 1024) throw new Error('Arquivo grande demais (limite 30 MB).');
      var buf = await f.arrayBuffer(), cab = new Uint8Array(buf.slice(0, 5));
      if (String.fromCharCode.apply(null, cab) !== '%PDF-') throw new Error('Este arquivo não é um PDF.');
      it.hash = await sha256(buf); it.buf = buf;
      var ja = await sb.from('pareceres').select('id,numero,ano_parecer,unidade').eq('pdf_hash', it.hash).limit(1);
      if (ja.error) throw ja.error;
      if (ja.data.length) { it.estado = 'duplicado'; it.info = 'Este PDF já foi importado: ' + ja.data[0].unidade + ' (CTAI ' + ja.data[0].numero + '/' + ja.data[0].ano_parecer + ').'; desenharFila(); continue; }
      var pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)), verbosity: 0 }).promise, pags = [], total = 0;
      for (var n = 1; n <= pdf.numPages; n++) { var c = await (await pdf.getPage(n)).getTextContent(); var its = c.items.map(function (x) { return { str: x.str, x: x.transform[4], y: x.transform[5], w: x.width }; }); total += its.length; pags.push(its); }
      if (!total) throw new Error('O PDF não tem texto (parece digitalizado). Ainda não leio documentos escaneados.');
      it.r = hPdfLerParecer(pags);
      if (it.r.meta.sei_documento) { var jd = await sb.from('pareceres').select('id,unidade,numero,ano_parecer').eq('sei_documento', it.r.meta.sei_documento).limit(1); if (!jd.error && jd.data.length) { it.estado = 'duplicado'; it.info = 'Já existe um parecer com o documento SEI ' + it.r.meta.sei_documento + ': ' + jd.data[0].unidade + ' (CTAI ' + jd.data[0].numero + '/' + jd.data[0].ano_parecer + ').'; desenharFila(); continue; } }
      it.estado = it.r.confere && it.r.estrutura_ok ? 'conferido' : 'revisar';
    } catch (e) { it.estado = 'erro'; it.info = msgErro(e); registrarErro('ler pdf', e); }
    desenharFila();
  }
}
function desenharFila() {
  var el = document.getElementById('fila'); if (!el) return;
  if (!S.fila.length) { el.innerHTML = ''; return; }
  var tem = S.fila.some(function (x) { return x.estado === 'conferido' || (x.estado === 'revisar' && x.liberado); });
  el.innerHTML = '<div class="linha" style="margin:12px 0"><button class="prim" id="b_todos"' + (tem ? '' : ' disabled') + '>Salvar todos os liberados</button><button class="sec" id="b_limpa">Limpar lista</button></div>' + S.fila.map(function (it, i) {
    var h = '<div class="cartao"><b>' + esc(it.nome) + '</b> ';
    if (it.estado === 'lendo') return h + '<span class="mudo">lendo…</span></div>';
    if (it.estado === 'duplicado') return h + etq('Já importado', 'info') + '<p>' + esc(it.info) + '</p></div>';
    if (it.estado === 'erro') return h + etq('Não consegui ler', 'erro') + '<p>' + esc(it.info) + '</p></div>';
    if (it.estado === 'salvo') return h + etq('Salvo', 'ok') + '<p>' + esc(it.info || '') + '</p></div>';
    var m = it.r.meta;
    h += (it.estado === 'conferido' ? etq('Conferido', 'ok') : etq('Revisar', 'av')) + '<p>' + esc(nomeParecer(m)) + ' — ' + esc(m.unidade) + ' — ' + esc(m.trimestre) + 'º trimestre de ' + esc(m.ano) + '<br><span class="mudo">Contrato de Gestão ' + esc(m.contrato || '?') + ' · ' + esc(m.oss || 'OSS não identificada') + ' · ' + esc(idSei(m)) + ' · processo SEI ' + esc(m.sei_processo || '?') + '</span></p>' +
      '<p>' + it.r.apontamentos.length + ' desconto(s) · produção ' + brl(it.r.totais.producao) + ' · qualidade ' + brl(it.r.totais.qualidade) + ' · <b>total ' + brl(it.r.totais.total) + '</b>' + (it.r.sem_desconto ? ' · ' + etq('sem desconto', 'info') : '') + '</p>';
    if (it.r.problemas.length) h += aviso('<b>Estas contas não fecharam. Confira no PDF antes de salvar:</b><ul class="probs">' + it.r.problemas.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>', 'av') +
      '<label style="display:flex;gap:6px;align-items:center;color:inherit"><input type="checkbox" data-lib="' + i + '"' + (it.liberado ? ' checked' : '') + '> Conferi no PDF e quero salvar mesmo assim (fica marcado como Revisar)</label>';
    var pode = it.estado === 'conferido' || it.liberado;
    return h + '<div class="linha" style="margin-top:8px"><button class="prim" data-salvar="' + i + '"' + (pode ? '' : ' disabled') + '>Salvar</button></div></div>';
  }).join('');
  el.querySelectorAll('[data-lib]').forEach(function (c) { c.onchange = function () { S.fila[+c.dataset.lib].liberado = c.checked; desenharFila(); }; });
  el.querySelectorAll('[data-salvar]').forEach(function (b) { b.onclick = function () { salvarItem(+b.dataset.salvar).then(desenharFila); }; });
  document.getElementById('b_limpa').onclick = function () { S.fila = S.fila.filter(function (x) { return x.estado === 'lendo'; }); desenharFila(); };
  document.getElementById('b_todos').onclick = async function () { this.disabled = true; for (var i = 0; i < S.fila.length; i++) { var it = S.fila[i]; if (it.estado === 'conferido' || (it.estado === 'revisar' && it.liberado)) await salvarItem(i); } desenharFila(); };
}
async function salvarItem(i) {
  var it = S.fila[i]; if (!it || it.salvando || !(it.estado === 'conferido' || (it.estado === 'revisar' && it.liberado))) return;
  it.salvando = true; var m = it.r.meta, caminho = S.perfil.setor_id + '/' + it.hash + '.pdf', subiu = false;
  try {
    var up = await sb.storage.from('pareceres-pdf').upload(caminho, new Blob([it.buf], { type: 'application/pdf' }), { upsert: false, contentType: 'application/pdf' });
    if (up.error && !/exists|Duplicate/i.test(up.error.message)) throw up.error; subiu = !up.error;
    var rr = await sb.rpc('importar_parecer', { p: {
      numero: m.numero, ano_parecer: m.ano_parecer, ano: m.ano, trimestre: m.trimestre, unidade: m.unidade, tipo_unidade: m.tipo_unidade, oss: m.oss, contrato: m.contrato,
      sei_documento: m.sei_documento, sei_documento_numero: m.sei_documento_numero, sei_processo: m.sei_processo, confere: it.r.confere, problemas: it.r.problemas.join('\n'), sem_desconto: it.r.sem_desconto,
      pdf_path: caminho, pdf_hash: it.hash, paginas: it.r.paginas_texto, apontamentos: it.r.apontamentos, notas: it.r.notas } });
    if (rr.error) throw rr.error;
    it.estado = 'salvo'; it.info = 'Salvo no sistema (' + m.unidade + ', ' + nomeParecer(m) + ').'; S.dados = null; it.buf = null;
  } catch (e) {
    if (subiu) { try { await sb.storage.from('pareceres-pdf').remove([caminho]); } catch (x) { /* ignora */ } }
    it.estado = 'erro'; it.info = 'Não consegui salvar: ' + msgErro(e); registrarErro('salvar parecer', e);
  }
  it.salvando = false;
}

// ---------- Descontos ----------
async function telaDescontos() {
  tela('<h2>Descontos</h2><p class="sub">Painel Geral, com os Achados, e a análise de cada desconto por unidade.</p><p class="carregando">Carregando…</p>');
  var d = await carregarDados();
  if (!d) return tela('<h2>Descontos</h2>' + aviso(esc(S.msg), 'erro'));
  var anos = Array.from(new Set(d.pareceres.map(function (p) { return String(p.ano); }))).sort().reverse();
  if (anos.length && anos.indexOf(S.ano) < 0) S.ano = anos[0];
  var h = '<h2>Descontos</h2><div class="linha" style="margin-bottom:10px"><div class="abas" style="margin:0"><button data-aba="panorama" class="' + (S.aba === 'panorama' ? 'ativa' : '') + '">Painel Geral</button><button data-aba="unidade" class="' + (S.aba === 'unidade' ? 'ativa' : '') + '">Análise por unidade</button></div>' +
    (anos.length ? '<label style="margin:0">Ano <select id="f_ano">' + anos.map(function (a) { return '<option' + (a === S.ano ? ' selected' : '') + '>' + esc(a) + '</option>'; }).join('') + '</select></label>' : '') + '</div><div id="corpo"></div>';
  tela(h);
  document.querySelectorAll('[data-aba]').forEach(function (b) { b.onclick = function () { S.aba = b.dataset.aba; telaDescontos(); }; });
  var fa = document.getElementById('f_ano'); if (fa) fa.onchange = function () { S.ano = fa.value; S.parecerSel = ''; telaDescontos(); };
  if (!d.pareceres.length) { document.getElementById('corpo').innerHTML = aviso('Ainda não há pareceres. Comece pela <a href="#/entrada">Entrada de pareceres</a>.', 'info'); return; }
  if (S.aba === 'panorama') panorama(); else analiseUnidade();
}
function doAno() {
  var d = S.dados, ps = d.pareceres.filter(function (p) { return String(p.ano) === S.ano; });
  var ids = {}; ps.forEach(function (p) { ids[p.id] = 1; });
  return { ps: ps, ap: d.apont.filter(function (a) { return ids[a.parecer_id]; }) };
}
function achados(ps, ap) {
  var out = [];
  ps.forEach(function (p) {
    if (!p.confere) String(p.problemas || 'As contas do parecer não fecharam.').split('\n').filter(Boolean).forEach(function (t) { out.push({ tipo: 'conta', p: p, txt: t }); });
    if (!p.sei_documento) out.push({ tipo: 'sei', p: p, txt: 'O número do documento SEI deste parecer não foi identificado. Sem ele não dá para localizar o parecer no SEI.' });
    if (!p.sei_processo) out.push({ tipo: 'sei', p: p, txt: 'O número do processo SEI não foi identificado.' });
  });
  return out;
}
function panorama() {
  var x = doAno(), ps = x.ps, ap = x.ap, ach = achados(ps, ap);
  var prod = 0, qual = 0, mant = 0, dec = 0;
  ap.forEach(function (a) { if (a.tipo === 'producao') prod += Number(a.valor) || 0; else qual += Number(a.valor) || 0; var v = valorMantido(a); if (v !== null) { dec++; mant += v; } });
  var h = '<div class="kpis"><div class="kpi"><b>' + ps.length + '</b><span>pareceres em ' + esc(S.ano) + '</span></div><div class="kpi"><b>' + brl(prod + qual) + '</b><span>desconto apontado pela CTAI</span></div><div class="kpi"><b>' + brl(prod) + '</b><span>por produção</span></div><div class="kpi"><b>' + brl(qual) + '</b><span>por qualidade</span></div><div class="kpi"><b>' + dec + ' de ' + ap.length + '</b><span>descontos já decididos</span></div><div class="kpi"><b>' + brl(mant) + '</b><span>desconto mantido após a análise</span></div></div>' +
    '<div class="abas"><button data-sub="geral" class="' + (S.sub === 'geral' ? 'ativa' : '') + '">Visão geral</button><button data-sub="achados" class="' + (S.sub === 'achados' ? 'ativa' : '') + '">Achados' + (ach.length ? ' (' + ach.length + ')' : '') + '</button></div>';
  if (S.sub === 'geral') {
    h += '<div class="cartao" style="overflow:auto"><table><thead><tr><th>Unidade</th><th>Trim.</th><th>Parecer</th><th class="n">Produção</th><th class="n">Qualidade</th><th class="n">Total</th><th>Conferência</th><th>Análise</th></tr></thead><tbody>' +
      ps.slice().sort(function (a, b) { return (a.unidade || '').localeCompare(b.unidade || '') || a.trimestre - b.trimestre; }).map(function (p) {
        var as = ap.filter(function (a) { return a.parecer_id === p.id; }), pr = 0, ql = 0, dc = 0;
        as.forEach(function (a) { if (a.tipo === 'producao') pr += Number(a.valor) || 0; else ql += Number(a.valor) || 0; if (decisaoDe(a) !== 'pendente') dc++; });
        return '<tr><td>' + esc(p.unidade) + '<br><span class="mudo peq">' + esc(p.oss || '') + '</span></td><td>' + esc(p.trimestre) + 'º</td><td>' + esc(nomeParecer(p)) + '<br><span class="mudo peq">' + esc(idSei(p)) + '</span></td><td class="n">' + brl(pr) + '</td><td class="n">' + brl(ql) + '</td><td class="n"><b>' + brl(pr + ql) + '</b></td><td>' + (p.confere ? etq('Conferido', 'ok') : etq('Revisar', 'av')) + '</td><td>' + (as.length ? dc + ' de ' + as.length + ' decididos' : etq('sem desconto', 'info')) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  } else {
    h += '<div class="linha" style="margin-bottom:10px"><button class="sec" id="b_imp">Imprimir lista para conferência</button></div>';
    if (!ach.length) h += aviso('Nenhuma inconsistência encontrada nos pareceres de ' + esc(S.ano) + '. Todas as contas conferiram.', 'ok');
    else h += '<div class="cartao"><b>Inconsistências encontradas</b><p class="mudo peq">Confira cada uma no PDF do parecer antes de decidir os descontos dele.</p><table><thead><tr><th>Parecer</th><th>O que foi encontrado</th></tr></thead><tbody>' + ach.map(function (a) { return '<tr><td>' + esc(a.p.unidade) + ' — ' + esc(a.p.trimestre) + 'º tri<br><span class="mudo peq">' + esc(nomeParecer(a.p)) + ' · ' + esc(idSei(a.p)) + '</span></td><td>' + esc(a.txt) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    var sd = ps.filter(function (p) { return !ap.some(function (a) { return a.parecer_id === p.id; }); });
    if (sd.length) h += '<div class="cartao"><b>Pareceres sem desconto</b><p class="mudo peq">Informativo: a CTAI não apontou desconto.</p>' + sd.map(function (p) { return '<div>' + esc(rotuloParecer(p)) + '</div>'; }).join('') + '</div>';
  }
  document.getElementById('corpo').innerHTML = h;
  document.querySelectorAll('[data-sub]').forEach(function (b) { b.onclick = function () { S.sub = b.dataset.sub; panorama(); }; });
  var bi = document.getElementById('b_imp'); if (bi) bi.onclick = function () { imprimirConferencia(ps, ap); };
}
function imprimirConferencia(ps, ap) {
  var corpo = ps.slice().sort(function (a, b) { return (a.unidade || '').localeCompare(b.unidade || '') || a.trimestre - b.trimestre; }).map(function (p) {
    var as = ap.filter(function (a) { return a.parecer_id === p.id; }); if (!as.length) return '';
    var t = 0; as.forEach(function (a) { t += Number(a.valor) || 0; });
    return '<h3>' + esc(p.unidade) + ' — ' + esc(p.trimestre) + 'º trimestre de ' + esc(p.ano) + '</h3><p class="s">' + esc(nomeParecer(p)) + ' · ' + esc(idSei(p)) + ' · processo SEI ' + esc(p.sei_processo || 'não identificado') + ' · Contrato de Gestão ' + esc(p.contrato || '?') + (p.confere ? '' : ' · <b>ATENÇÃO: contas não conferiram</b>') + '</p><table><thead><tr><th>Conferido</th><th>Tabela</th><th>Tipo</th><th>Indicador</th><th>Mês</th><th>%</th><th>Valor</th><th>Observação</th></tr></thead><tbody>' +
      as.map(function (a) { return '<tr><td>☐</td><td>' + esc(a.tabela) + '</td><td>' + (a.tipo === 'producao' ? 'Produção' : 'Qualidade') + '</td><td>' + esc(a.indicador) + '</td><td>' + esc(mesBonito(a.periodo)) + '</td><td>' + esc(a.pct_desconto) + '%</td><td class="n">' + brl(a.valor) + '</td><td class="o"></td></tr>'; }).join('') + '<tr><td colspan="6"><b>Total da unidade</b></td><td class="n"><b>' + brl(t) + '</b></td><td></td></tr></tbody></table>';
  }).join('');
  var html = '<html><head><meta charset="utf-8"><title>Conferência de descontos ' + esc(S.ano) + '</title><style>@page{size:A4 landscape;margin:12mm}body{font:11px Arial;color:#000}h1{font-size:15px}h3{font-size:12px;margin:14px 0 2px}.s{margin:0 0 4px;color:#333}table{border-collapse:collapse;width:100%;page-break-inside:auto}tr{page-break-inside:avoid}th,td{border:1px solid #666;padding:3px 5px;text-align:left}td.n{text-align:right}td.o{width:22%}.ass{margin-top:26px;display:flex;gap:40px}.ass div{flex:1;border-top:1px solid #000;padding-top:3px}</style></head><body><h1>Conferência manual dos descontos apontados pela CTAI — ' + esc(S.ano) + '</h1><p>Impresso em ' + new Date().toLocaleString('pt-BR') + ' por ' + esc(S.perfil.nome) + '. Marque ☐ ao conferir cada linha com o PDF do parecer.</p>' + (corpo || '<p>Nenhum desconto apontado.</p>') + '<div class="ass"><div>Conferido por</div><div>Data</div></div></body></html>';
  var f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f);
  f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
  setTimeout(function () { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(function () { f.remove(); }, 2000); }, 300);
}

// ---------- Análise por unidade ----------
function analiseUnidade() {
  var x = doAno(), ps = x.ps.filter(function (p) { return x.ap.some(function (a) { return a.parecer_id === p.id; }); }).sort(function (a, b) { return (a.unidade || '').localeCompare(b.unidade || '') || a.trimestre - b.trimestre; });
  if (!ps.length) { document.getElementById('corpo').innerHTML = aviso('Não há pareceres com desconto em ' + esc(S.ano) + '.', 'info'); return; }
  if (!ps.some(function (p) { return String(p.id) === S.parecerSel; })) S.parecerSel = String(ps[0].id);
  var p = S.dados.porId[S.parecerSel], as = S.dados.apont.filter(function (a) { return a.parecer_id === p.id; });
  var tot = 0, mant = 0, pend = 0; as.forEach(function (a) { tot += Number(a.valor) || 0; var v = valorMantido(a); if (v === null) pend++; else mant += v; });
  var h = '<div class="cartao"><label for="s_par" style="margin-top:0">Unidade e parecer</label><select id="s_par" style="width:100%">' + ps.map(function (q) { return '<option value="' + q.id + '"' + (String(q.id) === S.parecerSel ? ' selected' : '') + '>' + esc(rotuloParecer(q)) + '</option>'; }).join('') + '</select>' +
    '<p class="mudo peq" style="margin-bottom:0">Contrato de Gestão ' + esc(p.contrato || '?') + ' · ' + esc(p.oss || '') + ' · processo SEI ' + esc(p.sei_processo || 'não identificado') + '</p></div>' +
    (p.confere ? '' : aviso('<b>Este parecer não passou na conferência automática.</b> Confira no PDF antes de decidir:<ul class="probs">' + String(p.problemas || '').split('\n').filter(Boolean).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>', 'av')) +
    '<div class="kpis"><div class="kpi"><b>' + brl(tot) + '</b><span>apontado pela CTAI</span></div><div class="kpi"><b>' + brl(mant) + '</b><span>mantido após a análise</span></div><div class="kpi"><b>' + pend + ' de ' + as.length + '</b><span>ainda sem decisão</span></div></div>';
  h += as.map(function (a) {
    var an = S.dados.analises[a.id] || {}, dc = an.decisao || 'pendente', r = rotDecisao(dc), val = Number(a.valor) || 0;
    return '<div class="cartao" data-ap="' + a.id + '"><div class="linha" style="justify-content:space-between"><b>' + esc(a.indicador) + '</b>' + etq(r[0], r[1]) + '</div><p class="mudo peq" style="margin:2px 0 6px">Tabela ' + esc(a.tabela) + ' do parecer · ' + (a.tipo === 'producao' ? 'Produção' : 'Qualidade') + ' · ' + esc(mesBonito(a.periodo)) + ' · ' + esc(a.pct_desconto) + '% do repasse · <b>desconto apontado ' + brl(val) + '</b></p>' +
      '<div class="opcoes"><label><input type="radio" name="d' + a.id + '" value="acatado"' + (dc === 'acatado' ? ' checked' : '') + '> Acatar (manter o desconto inteiro)</label><label><input type="radio" name="d' + a.id + '" value="parcial"' + (dc === 'parcial' ? ' checked' : '') + '> Acatar em parte</label><label><input type="radio" name="d' + a.id + '" value="nao_acatado"' + (dc === 'nao_acatado' ? ' checked' : '') + '> Não acatar (sem desconto)</label></div>' +
      '<div class="v_parc" style="' + (dc === 'parcial' ? '' : 'display:none') + '"><label>Valor do desconto que será mantido (de R$ 0,01 até ' + esc(brl(val - 0.01)) + ')</label><input class="v_in" inputmode="decimal" value="' + (dc === 'parcial' ? esc(String(Number(an.valor_acatado).toFixed(2)).replace('.', ',')) : '') + '" placeholder="0,00"></div>' +
      '<label>Justificativa' + '<span class="mudo"> (obrigatória ao acatar em parte ou não acatar)</span></label><textarea class="j_in">' + esc(an.justificativa || '') + '</textarea>' +
      '<div class="linha" style="margin-top:8px"><button class="prim b_sv">Salvar decisão</button><span class="msg peq"></span>' + (an.decidido_em ? '<span class="mudo peq">Última decisão em ' + new Date(an.decidido_em).toLocaleString('pt-BR') + '</span>' : '') + '</div></div>';
  }).join('');
  document.getElementById('corpo').innerHTML = h;
  document.getElementById('s_par').onchange = function () { S.parecerSel = this.value; analiseUnidade(); };
  document.querySelectorAll('[data-ap]').forEach(function (c) {
    var id = +c.dataset.ap;
    c.querySelectorAll('input[type=radio]').forEach(function (rd) { rd.onchange = function () { c.querySelector('.v_parc').style.display = rd.value === 'parcial' ? '' : 'none'; }; });
    c.querySelector('.b_sv').onclick = function () { salvarDecisao(c, id); };
  });
}
async function salvarDecisao(c, id) {
  var ap = S.dados.apont.filter(function (a) { return a.id === id; })[0], msg = c.querySelector('.msg'), btn = c.querySelector('.b_sv'), ch = c.querySelector('input[type=radio]:checked');
  var erro = function (t) { msg.innerHTML = '<span style="color:var(--erro)">' + esc(t) + '</span>'; };
  if (!ch) return erro('Escolha uma opção: acatar, acatar em parte ou não acatar.');
  var dec = ch.value, just = c.querySelector('.j_in').value.trim(), total = Number(ap.valor) || 0, val;
  if (dec !== 'acatado' && just.length < 5) return erro('Escreva a justificativa.');
  if (dec === 'acatado') val = total; else if (dec === 'nao_acatado') val = 0;
  else { val = lerBR(c.querySelector('.v_in').value); if (val === null) return erro('Digite o valor mantido, por exemplo 1.250,00.'); if (val <= 0) return erro('Para manter R$ 0,00, escolha "Não acatar".'); if (val >= total) return erro('O valor mantido é igual ou maior que o apontado (' + brl(total) + '). Para manter tudo, escolha "Acatar".'); }
  btn.disabled = true; msg.textContent = 'Salvando…';
  var r = await sb.from('analise_descontos').upsert({ apontamento_id: id, parecer_id: ap.parecer_id, decisao: dec, valor_acatado: r2(val), justificativa: just || null, decidido_em: new Date().toISOString() }, { onConflict: 'apontamento_id' }).select().single();
  btn.disabled = false;
  if (r.error) { registrarErro('salvar decisão', r.error); return erro('Não consegui salvar: ' + msgErro(r.error)); }
  S.dados.analises[id] = r.data; analiseUnidade();
}

// ---------- Usuários (administrador) ----------
async function telaUsuarios() {
  tela('<h2>Usuários</h2><p class="sub">Libere o acesso de quem pediu e escolha as áreas de cada pessoa.</p><p class="carregando">Carregando…</p>');
  var r = await sb.from('perfis').select('*').order('criado_em');
  if (r.error) return tela('<h2>Usuários</h2>' + aviso(esc(msgErro(r.error)), 'erro'));
  tela('<h2>Usuários</h2><p class="sub">Libere o acesso de quem pediu e escolha as áreas de cada pessoa.</p>' + r.data.map(function (u) {
    var eu = u.id === S.user.id;
    return '<div class="cartao" data-u="' + u.id + '"><b>' + esc(u.nome) + '</b> <span class="mudo">' + esc(u.email || '') + '</span> ' + (u.ativo ? etq('Liberado', 'ok') : etq('Aguardando', 'av')) + '<div class="opcoes" style="margin-top:6px"><label><input type="checkbox" class="u_ativo"' + (u.ativo ? ' checked' : '') + (eu ? ' disabled' : '') + '> Acesso liberado</label><label>Perfil <select class="u_perfil"' + (eu ? ' disabled' : '') + '>' + ['analista', 'gestor', 'admin'].map(function (p) { return '<option' + (u.perfil === p ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select></label><label><input type="checkbox" class="u_menu" value="descontos"' + ((u.menus || []).indexOf('descontos') > -1 ? ' checked' : '') + '> Descontos e Entrada de pareceres</label></div><button class="prim u_sv">Salvar</button> <span class="msg peq"></span></div>';
  }).join(''));
  document.querySelectorAll('[data-u]').forEach(function (c) {
    c.querySelector('.u_sv').onclick = async function () {
      var msg = c.querySelector('.msg'), menus = Array.prototype.map.call(c.querySelectorAll('.u_menu:checked'), function (x) { return x.value; });
      var up = await sb.from('perfis').update({ ativo: c.querySelector('.u_ativo').checked, perfil: c.querySelector('.u_perfil').value, menus: menus }).eq('id', c.dataset.u);
      msg.textContent = up.error ? 'Não consegui salvar: ' + msgErro(up.error) : 'Salvo.';
    };
  });
}

if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) navigator.serviceWorker.register('sw.js').catch(function () {});
iniciar();
