// app.js — Analista sobre o Supabase: login, menu e usuários. As telas de Descontos e Pareceres CTAI ficam em /descontos e falam com o banco pela ponte.js.
// A chave abaixo é pública por desenho: quem protege os dados é a segurança por linha (RLS) do banco.
var SUPA_URL = 'https://fztodtncbdqwsasxskkm.supabase.co';
var SUPA_KEY = 'sb_publishable_Hkc9vJoWy4OQ6Ys-oo2dtA_kHY5jCPU';
var VERSAO = '0.3 (29/12/2026)';
var sb = window.__SB__ || supabase.createClient(SUPA_URL, SUPA_KEY);
if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';

var TELAS = { descontos: ['Descontos', function () { return renderDescontos(); }], pareceres: ['Pareceres CTAI', function () { return renderHistorico(); }], usuarios: ['Usuários', function () { return telaUsuarios(); }] };
var _telaAtual = '', _idSessao = null;
function el(id) { return document.getElementById(id); }
function podeDescontos() { return !!usuarioAtual && (usuarioAtual.perfil === 'admin' || (usuarioAtual.menus || []).indexOf('descontos') > -1); }

function caixaLogin(html) { el('app').classList.add('hidden'); el('login-screen').classList.remove('hidden'); el('login-corpo').innerHTML = html; }
function telaLogin(criar) {
  var campo = function (id, rot, tipo, ac) { return '<div class="form-group"><label for="' + id + '" style="color:#495057;">' + rot + '</label><input id="' + id + '" type="' + tipo + '" autocomplete="' + ac + '" required></div>'; };
  caixaLogin('<form id="f-login">' + (criar ? campo('l_nome', 'Seu nome', 'text', 'name') : '') + campo('l_email', 'E-mail', 'email', 'username') + campo('l_senha', 'Senha' + (criar ? ' (mínimo 8 caracteres)' : ''), 'password', criar ? 'new-password' : 'current-password') +
    '<p id="l_msg" role="alert" style="font-size:0.85rem;color:#842029;margin:8px 0;"></p><button class="btn btn-primary" id="l_ok" style="width:100%;">' + (criar ? 'Pedir acesso' : 'Entrar') + '</button><button type="button" class="btn btn-secondary" id="l_troca" style="width:100%;margin-top:8px;">' + (criar ? 'Já tenho acesso' : 'Pedir acesso') + '</button></form>');
  el('l_troca').onclick = function () { telaLogin(!criar); };
  el('f-login').onsubmit = async function (e) {
    e.preventDefault(); var m = el('l_msg'), email = el('l_email').value.trim(), senha = el('l_senha').value;
    if (criar && senha.length < 8) { m.textContent = 'A senha precisa ter pelo menos 8 caracteres.'; return; }
    el('l_ok').disabled = true; m.textContent = '';
    var r = criar ? await sb.auth.signUp({ email: email, password: senha, options: { data: { nome: el('l_nome').value.trim() } } }) : await sb.auth.signInWithPassword({ email: email, password: senha });
    if (el('l_ok')) el('l_ok').disabled = false;
    if (r.error) { m.textContent = /Invalid login/i.test(r.error.message) ? 'E-mail ou senha incorretos.' : /not confirmed/i.test(r.error.message) ? 'Falta confirmar o e-mail: clique no link que foi enviado para você.' : pErro(r.error); return; }
    if (criar && !r.data.session) caixaLogin('<p style="font-size:0.9rem;line-height:1.5;">Pedido enviado. Confirme o link que vai chegar no seu e-mail. Depois, o administrador libera o seu acesso.</p>');
  };
}
async function abrirSessao(user) {
  var r = await sb.from('perfis').select('*').eq('id', user.id).maybeSingle();
  if (r.error || !r.data) { caixaLogin('<p>Não consegui abrir o seu perfil. ' + escHtml(r.error ? pErro(r.error) : '') + '</p><button class="btn btn-secondary" onclick="sair()">Sair</button>'); return; }
  usuarioAtual = r.data;
  if (!r.data.ativo || !(podeDescontos())) { caixaLogin('<p style="font-size:0.9rem;line-height:1.5;">Seu pedido foi recebido. O administrador precisa liberar o seu acesso.</p><button class="btn btn-secondary" onclick="sair()">Sair</button>'); return; }
  el('login-screen').classList.add('hidden'); el('app').classList.remove('hidden');
  el('nav-usuarios').style.display = usuarioAtual.perfil === 'admin' ? '' : 'none';
  el('rodape').innerHTML = escHtml(usuarioAtual.nome) + '<br>Versão ' + VERSAO + '<br>© 2026 SES-PE — DGMCG/GGPCG<br>Desenvolvido por Cleuton Vieira<br>Colaboração: Yasmim Moraes';
  _telaAtual = ''; navegar();
}
async function sair() { if (typeof DESC !== 'undefined' && DESC._sujo && !confirm('Há alterações não salvas. Sair mesmo assim?')) return; if (typeof DESC !== 'undefined') DESC._sujo = false; await sb.auth.signOut(); location.hash = ''; location.reload(); }
function navegar() {
  if (!usuarioAtual) return;
  var t = location.hash.replace('#', ''); if (!TELAS[t] || (t === 'usuarios' && usuarioAtual.perfil !== 'admin')) t = 'descontos';
  if (t === _telaAtual) return;
  if (DESC._sujo && _telaAtual === 'descontos') { if (!confirm('Há alterações não salvas no desconto aberto. Sair mesmo assim?')) { location.hash = 'descontos'; return; } DESC._sujo = false; }
  _telaAtual = t; DBANCO.lista = null; DPAN.ach = null; dpanDetFechar();
  Object.keys(TELAS).forEach(function (k) { el('nav-' + k).classList.toggle('active', k === t); });
  el('page-title').textContent = TELAS[t][0]; TELAS[t][1]();
}
async function telaUsuarios() {
  var c = el('content'), r = await sb.from('perfis').select('*').order('criado_em');
  if (r.error) { c.innerHTML = '<p>' + escHtml(pErro(r.error)) + '</p>'; return; }
  c.innerHTML = '<p style="font-size:0.86rem;color:#495057;margin-bottom:14px;">Libere quem pediu acesso e escolha o que cada pessoa pode abrir.</p>' + r.data.map(function (u) {
    var eu = u.id === usuarioAtual.id;
    return '<div data-u="' + u.id + '">' + dCartao(u.nome, '<div style="font-size:0.82rem;color:#6c757d;margin-bottom:10px;">' + escHtml(u.email || '') + ' · ' + (u.ativo ? 'acesso liberado' : '<strong style="color:#664d03;">aguardando liberação</strong>') + '</div><div style="display:flex;gap:18px;flex-wrap:wrap;align-items:center;font-size:0.86rem;"><label><input type="checkbox" class="u_ativo"' + (u.ativo ? ' checked' : '') + (eu ? ' disabled' : '') + '> Acesso liberado</label><label><input type="checkbox" class="u_desc"' + ((u.menus || []).indexOf('descontos') > -1 ? ' checked' : '') + '> Descontos e Pareceres CTAI</label><label>Perfil <select class="u_perfil"' + (eu ? ' disabled' : '') + ' style="padding:5px;">' + ['analista', 'gestor', 'admin'].map(function (p) { return '<option' + (u.perfil === p ? ' selected' : '') + '>' + p + '</option>'; }).join('') + '</select></label><button class="btn btn-primary btn-sm u_sv">Salvar</button></div>') + '</div>';
  }).join('');
  c.querySelectorAll('[data-u]').forEach(function (x) { x.querySelector('.u_sv').onclick = async function () {
    var u = r.data.find(function (y) { return y.id === x.dataset.u; }), menus = (u.menus || []).filter(function (k) { return k !== 'descontos'; }); if (x.querySelector('.u_desc').checked) menus.push('descontos');
    var g = await sb.from('perfis').update({ ativo: x.querySelector('.u_ativo').checked, perfil: x.querySelector('.u_perfil').value, menus: menus }).eq('id', u.id).select('id');
    mostrarToast(g.error ? pErro(g.error) : g.data.length ? 'Acesso de ' + u.nome + ' salvo.' : 'Não foi possível salvar.'); if (!g.error) telaUsuarios();
  }; });
}
async function iniciar() {
  el('b-sair').onclick = sair; window.addEventListener('hashchange', navegar);
  window.addEventListener('beforeunload', function (e) { if (DESC._sujo || HIST.salvando) { e.preventDefault(); e.returnValue = ''; } });
  sb.auth.onAuthStateChange(function (ev, s) {
    var id = s ? s.user.id : null; if (id === _idSessao) return; _idSessao = id;
    setTimeout(function () { if (s) abrirSessao(s.user); else { usuarioAtual = null; telaLogin(false); } }, 0);
  });
  var r = await sb.auth.getSession(); if (!r.data.session && !usuarioAtual) telaLogin(false);
}
if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) navigator.serviceWorker.register('sw.js').catch(function () {});
iniciar();
