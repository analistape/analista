// ponte/gestao.js — rotas da Administração (Gestão). A segurança está no banco: quem não é administrador não recebe estes dados.
const MS_DIA = 86400000, PERGUNTAS_FIXAS = ['f1', 'f2', 'f3', 'f4', 'f5'];
const LIMITE_BANCO_BYTES = 500 * 1024 * 1024;   // espaço do plano gratuito do Supabase
function gAdmin() { if (!SESSAO.eu || SESSAO.eu.perfil !== 'admin') throw new Error('Acesso restrito a administradores.'); }
const gDias = d => Math.floor((Date.now() - new Date(d)) / MS_DIA);
function gInicioDoDia() { const l = new Date(Date.now() - 3 * 3600000); return new Date(Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate(), 3)); }   // Recife: sempre UTC-3
const gConta = (lista, f) => lista.reduce((m, x) => { const k = f(x); m[k] = (m[k] || 0) + 1; return m; }, {});

async function gSituacaoRelatos() {
  const [perfis, relatos, pessoas] = await Promise.all([pTudo(() => sb.from('relatos_perfil').select('*').order('usuario_id')), pTudo(() => sb.from('relatos').select('usuario_id,tipo,pergunta_id,atualizado_em').order('id')), pCarregarPessoas()]);
  return Object.values(pessoas).filter(p => p.ativo).map(p => {
    const c = perfis.find(x => x.usuario_id === p.id), rs = relatos.filter(r => r.usuario_id === p.id), fixas = PERGUNTAS_FIXAS.map(id => rs.some(r => r.tipo === 'fixo' && r.pergunta_id === id)), n = fixas.filter(Boolean).length;
    return { nome: p.nome, email: p.email, gerencia: p.gerencia, nome_confirmado: c ? c.nome : '', setor_confirmado: c ? c.setor : '', funcao: c ? pVazio(c.funcao) : '', fixas, perguntas_respondidas: n, relatos: rs.length,
      situacao: c && n === PERGUNTAS_FIXAS.length ? 'concluiu' : c || rs.length ? 'andamento' : 'nao_comecou', ultima: rs.map(r => r.atualizado_em).sort().pop() || '' };
  });
}
function gTotalRelatos(ps) { const n = f => ps.filter(f).length; return { pessoas: ps.length, concluiram: n(p => p.situacao === 'concluiu'), comecaram: n(p => p.situacao === 'andamento'), nao_comecaram: n(p => p.situacao === 'nao_comecou'), confirmaram: n(p => p.nome_confirmado), por_pergunta: PERGUNTAS_FIXAS.map((_, i) => n(p => p.fixas[i])) }; }
function gTempos(ls) {
  const ms = ls.map(l => l.ms || 0).sort((a, b) => a - b), soma = ms.reduce((s, v) => s + v, 0), meio = Math.floor(ms.length / 2);
  return { n: ms.length, total_ms: soma, media_ms: ms.length ? Math.round(soma / ms.length) : 0, mediana_ms: !ms.length ? 0 : ms.length % 2 ? ms[meio] : Math.round((ms[meio - 1] + ms[meio]) / 2), maximo_ms: ms.length ? ms[ms.length - 1] : 0, falhas: ls.filter(l => l.resultado === 'falhou').length };
}

Object.assign(ROTAS, {
  'adm/painel': async b => {
    gAdmin();
    const ini = gInicioDoDia(), parado = Math.max(Number(b.dias_parado) || 7, 1), ger = String(b.gerencia || '').trim();
    const [pessoas, todos, acomp, perguntas, ultimas, hojeTodos, tam] = await Promise.all([pCarregarPessoas(), rListar(q => q), pTudo(() => sb.from('acompanhamentos').select('processo_id,usuario_id').eq('ativo', true).order('processo_id').order('usuario_id')),
      pTudo(() => sb.from('achado_consultas').select('de_usuario,para_usuario,data_envio,achado_referencia,processos(numero_sei,titulo)').is('resposta', null).order('id')), pTudo(() => sb.from('ultima_atividade').select('*').order('usuario_id')),
      pTudo(() => sb.from('atividades').select('usuario_id,acao,processo_id,criado_em').gte('criado_em', ini.toISOString()).order('criado_em', { ascending: false }).order('id')), sb.rpc('tamanho_banco').then(pOk)]);
    const ativos = Object.values(pessoas).filter(p => p.ativo), equipe = ger ? ativos.filter(p => p.gerencia === ger) : ativos, ids = new Set(equipe.map(p => p.id));
    const ps = ger ? todos.filter(p => p.gerencia === ger || ids.has(p.responsavel_id)) : todos, hoje = hojeTodos.filter(l => !ger || ids.has(l.usuario_id)), num = {};
    todos.forEach(p => { num[p.id] = p.numero_sei || ''; });
    const por_pessoa = equipe.map(u => {
      const m = ps.filter(p => p.responsavel_id === u.id), ult = ultimas.find(x => x.usuario_id === u.id);
      return { nome: u.nome, email: u.email, gerencia: u.gerencia, entrada: m.filter(p => p.status === ENTRADA).length, andamento: m.filter(p => ANDAMENTO.includes(p.status)).length, acompanhando: acomp.filter(a => a.usuario_id === u.id).length,
        concluidos_hoje: m.filter(p => p.status === CONCLUIDO && new Date(p.atualizado_em) >= ini).length, perguntas_pendentes: perguntas.filter(q => q.para_usuario === u.id).length, ultima_atividade: ult ? ult.quando : '' };
    });
    const alertas = ps.flatMap(p => rAlertas(rProcesso(p)).filter(a => a.tipo !== 'sem_movimento').map(a => Object.assign(a, { com: pNome(p.responsavel_id) })));
    const conc = ps.filter(p => p.status === CONCLUIDO);
    return { gerado_em: new Date().toISOString(), gerencias: [...new Set(ativos.map(p => p.gerencia).filter(Boolean))].sort(), filtro_gerencia: ger, dias_parado: parado, por_pessoa, por_status: gConta(ps, p => p.status),
      parados: ps.filter(p => p.status !== CONCLUIDO && gDias(p.atualizado_em) >= parado).map(p => ({ id: p.id, numero_sei: pVazio(p.numero_sei), titulo: p.titulo, unidade: pVazio(p.unidade), status: p.status, com: pNome(p.responsavel_id), dias: gDias(p.atualizado_em) })).sort((x, y) => y.dias - x.dias).slice(0, 60),
      perguntas_sem_resposta: perguntas.filter(q => !ger || ids.has(q.para_usuario)).map(q => ({ de: pNome(q.de_usuario), para: pNome(q.para_usuario), numero_sei: (q.processos && q.processos.numero_sei) || '', titulo: (q.processos && q.processos.titulo) || '', achado: q.achado_referencia, dias: gDias(q.data_envio) })).sort((x, y) => y.dias - x.dias).slice(0, 60),
      atividade_hoje: { total: hoje.length, por_acao: gConta(hoje, l => l.acao), por_pessoa: gConta(hoje, l => pNome(l.usuario_id)), ultimos: hoje.slice(0, 30).map(l => ({ data: l.criado_em, quem: pNome(l.usuario_id), acao: l.acao, processo_id: pVazio(l.processo_id), numero_sei: num[l.processo_id] || '' })) },
      alertas: alertas.slice(0, 80), qualidade: { total_processos: ps.length, sem_checagem: ps.filter(p => !p.tem_checagem).length, concluidos: conc.length, concluidos_sem_assinatura: conc.filter(p => !p.tem_assinado).length, documentos: ps.reduce((s, p) => s + p.qtd_documentos, 0) },
      banco: { total_bytes: tam.total_bytes, limite_bytes: LIMITE_BANCO_BYTES, percentual: Math.round(tam.total_bytes / LIMITE_BANCO_BYTES * 1000) / 10, tabelas: tam.tabelas || [] } };
  },
  'adm/log': async b => {
    gAdmin();
    const lim = Math.min(Number(b.limite) || 500, 1000); let q = sb.from('atividades').select('usuario_id,acao,processo_id,detalhes,detalhe,app,criado_em', { count: 'exact' });
    if (b.filtro_usuario) q = q.eq('usuario_id', pId(b.filtro_usuario));
    if (b.filtro_acao) q = q.eq('acao', b.filtro_acao);
    if (b.data_inicio) q = q.gte('criado_em', b.data_inicio + 'T00:00:00-03:00');
    if (b.data_fim) q = q.lte('criado_em', b.data_fim + 'T23:59:59.999-03:00');
    const r = await q.order('criado_em', { ascending: false }).order('id', { ascending: false }).limit(lim);
    return { eventos: pOk(r).map(l => ({ data: l.criado_em, usuario: pNome(l.usuario_id), acao: l.acao, processo_id: pVazio(l.processo_id), detalhes: pVazio(l.detalhes) || (l.detalhe ? Object.values(l.detalhe).join(' ') : ''), app: pVazio(l.app) })), total: r.count || 0 };
  },
  'adm/achados-todos': async () => {
    gAdmin(); await pCarregarPessoas();
    const as = await pTudo(() => sb.from('auditorias').select('processo_id,tipo_checkpoint,data,executado_por,achados_json,processos(numero_sei,titulo,unidade,gerencia)').order('data', { ascending: false }).order('id'));
    return { achados: as.flatMap(a => (Array.isArray(a.achados_json) ? a.achados_json : []).map(c => { const p = a.processos || {}; return { processo_id: a.processo_id, numero_sei: pVazio(p.numero_sei), titulo: pVazio(p.titulo), unidade: pVazio(p.unidade), gerencia: pVazio(p.gerencia), tipo_checkpoint: a.tipo_checkpoint, data_auditoria: a.data, tipo_achado: c.tipo || c.tag || '', descricao: c.descricao || [c.titulo, c.explicacao].filter(Boolean).join(': '), sugestao: c.sugestao || '', conferido_por_codigo: !!c.conferido_por_codigo, usuario: pNome(a.executado_por) }; })) };
  },
  'adm/incoerencias-listar': async () => {
    gAdmin(); await pCarregarPessoas();
    return { incoerencias: (await pTudo(() => sb.from('achados_incoerentes').select('*,processos(numero_sei,titulo,unidade,gerencia)').order('marcado_em', { ascending: false }).order('id'))).map(x => { const p = x.processos || {}; return Object.assign(rIncoerente(x), { numero_sei: pVazio(p.numero_sei), processo_titulo: pVazio(p.titulo), unidade: pVazio(p.unidade), gerencia: pVazio(p.gerencia), processos: undefined }); }) };
  },
  'adm/leitura-resumo': async b => {
    gAdmin();
    const dias = Number(b.dias) || 30, ls = await pTudo(() => sb.from('medidas_leitura').select('*').gte('data', new Date(Date.now() - dias * MS_DIA).toISOString()).order('id')), de = e => ls.filter(l => l.etapa === e), ext = de('extracao'), soma = k => ext.reduce((s, l) => s + (l[k] || 0), 0);
    return { dias, total_medicoes: ls.length, pessoas: new Set(ls.map(l => l.usuario_id)).size, por_etapa: { extracao: gTempos(ext), mascaramento: gTempos(de('mascaramento')), ia: gTempos(de('ia')) },
      ocr: { paginas_total: soma('paginas'), paginas_lidas_por_ocr: soma('paginas_ocr'), arquivos_com_ocr: ext.filter(l => l.paginas_ocr).length, ms_ocr: soma('ms_ocr'), paginas_sem_leitura: soma('paginas_sem_texto'), arquivos_com_pagina_sem_leitura: ext.filter(l => l.paginas_sem_texto).length },
      por_provedor: [...new Set(de('ia').map(l => l.provedor))].map(p => Object.assign({ provedor: SERVICOS_IA[p] || p || 'não informado' }, gTempos(de('ia').filter(l => l.provedor === p)))), mais_lentos: ls.slice().sort((x, y) => (y.ms || 0) - (x.ms || 0)).slice(0, 10).map(l => Object.assign({}, l, { usuario: pNome(l.usuario_id) })) };
  },
  'adm/relatos-resumo': async () => {
    gAdmin(); const ps = await gSituacaoRelatos(); pRegistrar('GESTAO_VIU_ADESAO_RELATOS', null, null, 'gestao');
    return { total: gTotalRelatos(ps), perguntas: PERGUNTAS_FIXAS.length, prazo: '', gerencias: [...new Set(ps.map(p => p.gerencia || 'Sem setor'))].sort().map(g => Object.assign({ gerencia: g }, gTotalRelatos(ps.filter(p => (p.gerencia || 'Sem setor') === g)))) };
  },
  'adm/relatos-pessoas': async () => { gAdmin(); return { pessoas: await gSituacaoRelatos() }; },
  'adm/relatos-da-pessoa': async b => {
    gAdmin(); const id = pId(b.pessoa_email), p = SESSAO.pessoas[id], c = pOk(await sb.from('relatos_perfil').select('*').eq('usuario_id', id).maybeSingle());
    const relatos = pOk(await sb.from('relatos').select('*').eq('usuario_id', id).order('atualizado_em', { ascending: false }));
    pRegistrar('GESTAO_VIU_RELATOS_DA_PESSOA', null, p.nome, 'gestao');
    return { pessoa: { nome: p.nome, email: p.email, gerencia: p.gerencia, nome_confirmado: c ? c.nome : '', setor_confirmado: c ? c.setor : '', funcao: c ? pVazio(c.funcao) : '' }, relatos };
  },
  // ---------- Usuários: a pessoa pede o acesso na tela de entrada; aqui o administrador libera ----------
  'adm/usuarios-listar': async () => { gAdmin(); return { usuarios: Object.values(await pCarregarPessoas()).map(p => ({ id: p.id, nome: p.nome, login: p.email, gerencia: p.gerencia, perfil: p.perfil, ativo: p.ativo, apps: pApps(p).join(','), sou_eu: p.id === SESSAO.eu.id })).sort((x, y) => x.ativo - y.ativo || x.nome.localeCompare(y.nome)) }; },
  'adm/usuarios-salvar': async b => {
    gAdmin(); const sigla = pExige(String(b.gerencia_usuario || '').trim(), 'Informe a gerência.'), nome = pExige(String(b.nome_usuario || '').trim(), 'Informe o nome.');
    let s = pOk(await sb.from('setores').select('id,sigla')).find(x => pNorm(x.sigla) === pNorm(sigla));
    if (!s) s = pOk(await sb.from('setores').insert({ sigla: sigla.toUpperCase(), nome: sigla }).select('id').single());
    pMudou(await sb.from('perfis').update({ nome, setor_id: s.id, perfil: b.perfil_usuario, menus: b.apps_usuario.split(',').filter(a => a && a !== 'gestao'), ativo: !!b.ativo_usuario }).eq('id', b.id_usuario).select('id'), 'Não foi possível salvar este usuário.');
    await pCarregarPessoas(); return { usuario: { login: pEmail(b.id_usuario) } };
  },
  'adm/usuarios-senha': async b => { gAdmin(); const r = await sb.auth.resetPasswordForEmail(pEmail(b.id_usuario), { redirectTo: new URL('../', location.href).href }); if (r.error) throw r.error; return {}; },
  // ---------- Chave geral de IA ----------
  'adm/chaves-listar': async () => { gAdmin(); return { servicos: SERVICOS_IA, usuarios: [], chaves: pOk(await sb.rpc('listar_chaves_ia')).map(k => Object.assign(k, { id: String(k.id), servico_nome: SERVICOS_IA[k.servico], rotulo: pVazio(k.rotulo) })) }; },
  'adm/chaves-salvar': async b => { gAdmin(); pOk(await sb.rpc('salvar_chave_ia', { p_id: b.id ? Number(b.id) : null, p_servico: b.servico, p_rotulo: b.rotulo || null, p_chave: b.chave || null, p_ordem: Number(b.ordem) || 1, p_ativa: !!b.ativa })); return {}; },
  'adm/chaves-remover': async b => { gAdmin(); pOk(await sb.rpc('remover_chave_ia', { p_id: Number(b.id) })); return {}; }
});
