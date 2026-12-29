// ponte/nucleo.js — faz o papel do antigo servidor do Google. As telas pedem dados com api('rota', {...}); cada pedido vira uma leitura
// ou gravação no Supabase, e a resposta sai no mesmo formato de antes. As rotas ficam nos outros arquivos desta pasta.
// A chave abaixo é pública por desenho: quem protege os dados é a segurança por linha (RLS) do banco, que confere cada pedido.
const SUPA_URL = 'https://fztodtncbdqwsasxskkm.supabase.co';
const SUPA_KEY = 'sb_publishable_Hkc9vJoWy4OQ6Ys-oo2dtA_kHY5jCPU';
const LIMITE_PEDIDO_MS = 90000;
const sb = supabase.createClient(SUPA_URL, SUPA_KEY, {
  global: { fetch: (u, o) => fetch(u, Object.assign({}, o, { signal: (o && o.signal) || AbortSignal.timeout(LIMITE_PEDIDO_MS) })) }
});

const ROTAS = {};
const SESSAO = { eu: null, pessoas: {} };   // eu = perfil de quem entrou; pessoas = todos, pelo código interno

function pErro(e) {
  const m = (e && (e.message || e.error_description)) || String(e || 'erro desconhecido');
  if (/timed? ?out|TimeoutError|signal/i.test(m)) return 'O banco de dados demorou demais para responder. Confira se a ação foi salva antes de repetir.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Sem resposta do banco de dados. Confira a internet e tente de novo.';
  if (/row-level security|permission denied/i.test(m)) return 'Seu acesso não permite esta ação.';
  return m;
}
function pOk(r) { if (r.error) throw r.error; return r.data; }
// O banco devolve no máximo 1.000 linhas por vez: busca em blocos até acabar.
async function pTudo(montar) {
  const n = 1000; let tudo = [];
  for (let i = 0; ; i += n) { const d = pOk(await montar().range(i, i + n - 1)); tudo = tudo.concat(d); if (d.length < n) return tudo; }
}
const pVazio = x => (x === null || x === undefined ? '' : x);
const pNorm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const pTexto = s => String(pVazio(s)).replace(/\u0000/g, '');   // o banco recusa o caractere nulo que alguns PDFs trazem
function pExige(v, msg) { if (v === undefined || v === null || v === '') throw new Error(msg); return v; }
// Confere que a gravação atingiu alguma linha (a segurança do banco ignora em silêncio o que a pessoa não pode mudar).
function pMudou(r, msg) { const d = pOk(r); if (!d || !d.length) throw new Error(msg || 'Seu acesso não permite esta ação.'); return d; }

// Fonte que ainda não foi ligada a esta versão: a tela mostra isso como aviso, não como falha.
function pNaoLigado(msg) { throw Object.assign(new Error(msg), { naoLigado: true }); }

// ---------- Pessoas: o banco usa um código interno; as telas usam o e-mail ----------
async function pCarregarPessoas() {
  const m = {};
  (await pTudo(() => sb.from('perfis').select('id,nome,email,perfil,menus,ativo,criado_em,setor_id,setores(sigla)').order('nome').order('id'))).forEach(p => { m[p.id] = Object.assign(p, { email: String(p.email || '').toLowerCase(), gerencia: (p.setores && p.setores.sigla) || '' }); });
  SESSAO.pessoas = m; return m;
}
const pEmail = id => (id && SESSAO.pessoas[id] && SESSAO.pessoas[id].email) || '';
const pNome = id => (id && SESSAO.pessoas[id] && SESSAO.pessoas[id].nome) || '';
const pId = email => { const e = String(email || '').toLowerCase(), p = Object.values(SESSAO.pessoas).find(x => x.email === e); if (!p) throw new Error('Pessoa não encontrada: ' + email); return p.id; };
function nomePessoa(email) { const e = String(email || '').toLowerCase(), p = Object.values(SESSAO.pessoas).find(x => x.email === e); return p ? p.nome : String(email || ''); }

// ---------- Entrada e saída ----------
function pApps(p) { return p.perfil === 'admin' ? ['analista', 'gestao', 'descontos'] : (p.menus || []).slice(); }
// Abre o perfil de quem já se identificou. Devolve o usuário no formato das telas, ou um motivo de recusa.
async function pAbrirPerfil(conta) {
  const p = pOk(await sb.from('perfis').select('*,setores(sigla)').eq('id', conta.id).maybeSingle());
  if (!p) throw new Error('Não encontrei o seu cadastro. Avise o administrador.');
  const apps = pApps(p);
  if (!p.ativo || !apps.length) return { pendente: true };
  SESSAO.eu = { id: p.id, nome: p.nome, email: String(p.email || conta.email).toLowerCase(), gerencia: (p.setores && p.setores.sigla) || '', setor_id: p.setor_id, perfil: p.perfil, menus: p.menus || [], apps };
  await pCarregarPessoas();
  return { usuario: SESSAO.eu };
}
function pRegistrar(acao, processo, detalhes, app) { return sb.rpc('registrar_evento', { p_acao: acao, p_processo: processo || null, p_detalhes: detalhes || null, p_app: app || 'analista' }).then(() => {}, () => {}); }

// ---------- Porta única dos pedidos ----------
async function pPedir(rota, corpo) {
  if (!ROTAS[rota]) return { ok: false, erro: 'Função ainda não disponível nesta versão (' + rota + ').' };
  try { return Object.assign({ ok: true }, await ROTAS[rota](corpo || {})); }
  catch (e) {
    if (e && e.naoLigado) return { ok: false, nao_ligado: true, erro: e.message };
    if (/JWT expired|invalid JWT|PGRST30[13]/i.test((e && (e.code + ' ' + e.message)) || '')) return { ok: false, sessao_expirada: true, erro: 'Sua sessão expirou. Entre de novo.' };
    if (SESSAO.eu && rota !== 'log/registrar') sb.from('erros').insert({ usuario_id: SESSAO.eu.id, onde: rota, mensagem: pErro(e).slice(0, 300) }).then(() => {}, () => {});
    return { ok: false, erro: pErro(e) };
  }
}
