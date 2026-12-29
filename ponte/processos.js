// ponte/processos.js — rotas da bancada do Analista: processos, documentos, checagens, perguntas, notas, mensageiro, "Meu trabalho".
const ANDAMENTO = ['Em Análise', 'Aguardando Revisão Final', 'Pronto para Assinar no SEI'];
const ENTRADA = 'Aguardando Revisão Inicial', CONCLUIDO = 'Concluído';
const HORAS_URGENCIA = 24, TIPOS_URGENTES = ['apostilamento', 'rescisao', 'distrato'], HORAS_SEM_MOVIMENTO = 168, DIAS_AVISO_PRAZO = 5;
const SEM_PERMISSAO = 'Só quem está com o processo, quem o importou ou um administrador pode fazer isso.';

function rProcesso(p) {
  const o = Object.assign({}, p, { responsavel_atual: pEmail(p.responsavel_id), criado_por: pEmail(p.criado_por), ultima_tramitacao: p.tram_data ? { data: p.tram_data, para_usuario: pEmail(p.tram_para), lido_em: p.tram_lido || '' } : null });
  ['numero_sei', 'titulo', 'unidade', 'oss', 'gerencia', 'tipo_processo', 'data_limite'].forEach(k => { o[k] = pVazio(o[k]); });
  ['tram_data', 'tram_para', 'tram_lido', 'responsavel_id'].forEach(k => delete o[k]);
  return o;
}
async function rAcompanhados() { return pOk(await sb.from('acompanhamentos').select('processo_id').eq('usuario_id', SESSAO.eu.id).eq('ativo', true)).map(a => a.processo_id); }
const rListar = filtro => pTudo(() => filtro(sb.from('processos_resumo').select('*')).order('atualizado_em', { ascending: false }).order('id'));
const rMeus = () => rListar(q => q.eq('responsavel_id', SESSAO.eu.id));
const rFilhos = (tabela, id, data, cres, cols) => pTudo(() => sb.from(tabela).select(cols || '*').eq('processo_id', pExige(id, 'Processo não informado.')).order(data, { ascending: !!cres }).order('id'));
const rDias = d => (new Date(d + (String(d).length === 10 ? 'T23:59:59' : '')) - Date.now()) / 86400000;

// Alertas de um processo: prazo, urgência, falta de movimento e falta da versão assinada.
function rAlertas(p) {
  const base = { processo_id: p.id, numero_sei: p.numero_sei, titulo: p.titulo };
  if (p.status === CONCLUIDO) return p.tem_assinado ? [] : [Object.assign(base, { tipo: 'sem_assinatura', cor: 'azul', mensagem: 'Concluído sem versão assinada importada.' })];
  const horas = (Date.now() - new Date(p.atualizado_em)) / 3600000;
  if (TIPOS_URGENTES.includes(pNorm(p.tipo_processo)) && horas > HORAS_URGENCIA) return [Object.assign(base, { tipo: 'urgencia_tipo', cor: 'vermelho', mensagem: `${p.tipo_processo} parado há ${Math.floor(horas)}h — requer atenção imediata.` })];
  if (p.data_limite) {
    const d = rDias(p.data_limite);
    if (d < 0) return [Object.assign(base, { tipo: 'data_limite_vencida', cor: 'vermelho', mensagem: `Prazo vencido há ${Math.ceil(-d)} dia(s).` })];
    if (d <= DIAS_AVISO_PRAZO + 1) return [Object.assign(base, { tipo: 'data_limite_proximo', cor: 'amarelo', mensagem: Math.floor(d) ? `Prazo em ${Math.floor(d)} dia(s) (${String(p.data_limite).split('-').reverse().join('/')}).` : 'O prazo vence hoje.' })];
  }
  return horas >= HORAS_SEM_MOVIMENTO ? [Object.assign(base, { tipo: 'sem_movimento', cor: 'laranja', mensagem: `Sem movimentação há ${Math.floor(horas / 24)} dia(s).` })] : [];
}
const rConsultaAchado = q => Object.assign({}, q, { de_usuario: pEmail(q.de_usuario), para_usuario: pEmail(q.para_usuario), resposta: pVazio(q.resposta), numero_sei: (q.processos && q.processos.numero_sei) || '', titulo_processo: (q.processos && q.processos.titulo) || '', processos: undefined });
const rIncoerente = x => Object.assign({}, x, { marcado_por_nome: pNome(x.marcado_por), reaberto_por_nome: pNome(x.reaberto_por), situacao: x.reaberto_em ? 'REABERTO' : 'INCOERENTE' });
// Conversa: 'dm:<código da pessoa>' ou 'grupo:<código do setor>'
function rConversa(id) { const m = /^(dm|grupo):(.+)$/.exec(String(id || '')); if (!m) throw new Error('Conversa não encontrada.'); return m[1] === 'dm' ? { pessoa: m[2] } : { setor: Number(m[2]) }; }

// Troca dados pessoais por marcadores antes de guardar um relato.
function rMascarar(texto) {
  let n = 0; const troca = (s, re, marca) => s.replace(re, () => { n++; return marca; });
  let t = pTexto(texto);
  t = troca(t, /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[e-mail]');
  t = troca(t, /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[CPF]');
  t = troca(t, /\b(?:RG|identidade)\s*(?:n[º°o.]*)?\s*:?\s*[\d.\-]{5,14}/gi, '[RG]');
  t = troca(t, /(?:\+55\s*)?\(?\b\d{2}\)?\s*9?\d{4}[-\s]\d{4}\b/g, '[telefone]');
  return { texto: t, trocas: n };
}

Object.assign(ROTAS, {
  // ---------- Processos ----------
  'processos/listar': async b => {
    let ps;
    if (!b.caixa) ps = await rListar(q => q);
    else if (b.caixa === 'encaminhados') { const ids = await rAcompanhados(); ps = ids.length ? await rListar(q => q.in('id', ids)) : []; }
    else if (b.caixa === 'concluidos') { const ids = await rAcompanhados(); ps = await rListar(q => q.eq('status', CONCLUIDO).or(`responsavel_id.eq.${SESSAO.eu.id}` + (ids.length ? `,id.in.(${ids.join(',')})` : ''))); }
    else ps = (await rMeus()).filter(p => (b.caixa === 'entrada' ? p.status === ENTRADA : ANDAMENTO.includes(p.status)));
    if (b.busca) { const t = pNorm(b.busca); ps = ps.filter(p => pNorm([p.numero_sei, p.titulo, p.unidade].join(' ')).includes(t)); }
    return { processos: ps.map(rProcesso) };
  },
  'processos/contagens': async () => {
    const [meus, ids] = await Promise.all([pTudo(() => sb.from('processos').select('id,status').eq('responsavel_id', SESSAO.eu.id).order('id')), rAcompanhados()]);
    const n = f => meus.filter(f).length;
    const alheios = ids.filter(i => !meus.some(p => p.id === i));
    const conclAlheios = alheios.length ? pOk(await sb.from('processos').select('id').in('id', alheios).eq('status', CONCLUIDO)).length : 0;
    return { contagens: { entrada: n(p => p.status === ENTRADA), andamento: n(p => ANDAMENTO.includes(p.status)), encaminhados: ids.length, concluidos: n(p => p.status === CONCLUIDO) + conclAlheios } };
  },
  'processos/obter': async b => {
    const q = sb.from('processos').select('*'), r = pOk(await (b.id ? q.eq('id', b.id) : q.eq('numero_sei', b.numero_sei)).order('id', { ascending: false }).limit(1))[0];
    if (!r) throw new Error('Processo não encontrado. Ele pode ter sido removido.');
    if (b.id) pRegistrar('ABRIU_PROCESSO', r.id);
    return { processo: Object.assign(rProcesso(r), { documento_final: pVazio(r.documento_final) }) };
  },
  'processos/criar': async b => {
    const campo = k => pTexto(b[k]).trim() || null;
    const r = pOk(await sb.from('processos').insert({ numero_sei: campo('numero_sei'), titulo: pExige(campo('titulo'), 'Preencha ao menos o Título/Objeto.'), unidade: campo('unidade'), oss: campo('oss'), gerencia: campo('gerencia'), tipo_processo: campo('tipo_processo'), data_limite: campo('data_limite'), status: b.status || ENTRADA }).select('*').single());
    return { processo: rProcesso(r) };
  },
  'processos/atualizar-status': async b => {
    const m = { status: pExige(b.status, 'Informe a nova etapa.') };
    if (b.documento_final !== undefined) m.documento_final = pTexto(b.documento_final);
    pMudou(await sb.from('processos').update(m).eq('id', b.id).select('id'), SEM_PERMISSAO);
    if (b.revisao_confirmada !== undefined) pRegistrar('FINALIZOU ' + (b.revisao_confirmada ? 'COM' : 'SEM') + ' REVISAO CONFIRMADA', b.id);
    return {};
  },
  'processos/encaminhar': async b => {
    const r = pOk(await sb.rpc('encaminhar_processo', { p_id: b.processo_id, p_para: pId(b.para), p_obs: b.observacao || null }));
    return { tramitacao: r, responsavel_atual: b.para };
  },
  'processos/parar-acompanhamento': async b => { pMudou(await sb.from('acompanhamentos').update({ ativo: false }).eq('processo_id', b.processo_id).eq('usuario_id', SESSAO.eu.id).select('processo_id')); return {}; },
  'processos/remover': async b => { pMudou(await sb.from('processos').delete().eq('id', b.id).select('id'), 'Só quem importou o processo ou um administrador pode removê-lo.'); return {}; },
  'processos/marcar-lido': async b => ({ marcadas: pOk(await sb.rpc('marcar_processo_lido', { p_id: b.processo_id })) }),
  'processos/alertas': async () => ({ alertas: (await rMeus()).map(rProcesso).flatMap(rAlertas) }),
  'tramitacoes/listar': async b => ({ tramitacoes: (await rFilhos('movimentacoes', b.processo_id, 'em')).map(t => ({ id: t.id, processo_id: t.processo_id, de_usuario: pEmail(t.de_usuario), para_usuario: pEmail(t.para_usuario), data: t.em, observacao: pVazio(t.observacao), lido_em: pVazio(t.lido_em), lido_por: pEmail(t.lido_por) })) }),

  // ---------- Documentos ----------
  'documentos/listar': async b => ({ documentos: (await rFilhos('processo_documentos', b.processo_id, 'criado_em', true, 'id,processo_id,nome_arquivo,adicionado_por,criado_em,resumo_sensiveis,tipo_documento')).map(d => Object.assign(d, { adicionado_por: pEmail(d.adicionado_por), adicionado_em: d.criado_em, resumo_sensiveis: pVazio(d.resumo_sensiveis), tipo_documento: pVazio(d.tipo_documento) })) }),
  'conteudo/listar': async b => {
    // Textos longos: poucos por vez, para não estourar o tamanho de uma resposta.
    const ids = pOk(await sb.from('processo_documentos').select('id').eq('processo_id', pExige(b.processo_id, 'Processo não informado.')).order('id').limit(1000)).map(x => x.id), blocos = [];
    for (let i = 0; i < ids.length; i += 10) pOk(await sb.from('processo_documentos').select('id,texto').in('id', ids.slice(i, i + 10))).forEach(d => blocos.push({ documento_id: d.id, bloco_num: 1, conteudo: pVazio(d.texto) }));
    return { blocos };
  },
  'documentos/adicionar-completo': async b => ({ documento: pOk(await sb.from('processo_documentos').insert({ processo_id: b.processo_id, nome_arquivo: pTexto(b.nome_arquivo), texto: pTexto(b.texto), resumo_sensiveis: pTexto(b.resumo_sensiveis) || null, tipo_documento: b.tipo_documento || null }).select('id,nome_arquivo').single()) }),

  // ---------- Checagens, perguntas ao processo e notas ----------
  'auditorias/salvar': async b => {
    let achados = []; try { achados = JSON.parse(pTexto(b.achados_json).replace(/\\u0000/g, '')); } catch (e) { throw new Error('Os achados desta checagem vieram num formato que não dá para guardar.'); }
    const a = pOk(await sb.from('auditorias').insert({ processo_id: b.processo_id, tipo_checkpoint: b.tipo_checkpoint || 'GERAL', achados_json: achados, qtd_achados: Array.isArray(achados) ? achados.length : 0, raw_ia: pTexto(b.raw_ia) || null }).select('id,data').single());
    return { auditoria: a };
  },
  'auditorias/listar': async b => ({ auditorias: (await rFilhos('auditorias', b.processo_id, 'data', false, 'id,processo_id,tipo_checkpoint,data,executado_por,qtd_achados,achados_json')).map(a => Object.assign(a, { executado_por: pEmail(a.executado_por), achados_json: JSON.stringify(a.achados_json) })) }),
  'consultas/salvar': async b => ({ consulta: pOk(await sb.from('consultas').insert({ processo_id: b.processo_id, pergunta: pTexto(b.pergunta), resposta: pTexto(b.resposta) }).select('id,data').single()) }),
  'consultas/listar': async b => ({ consultas: (await rFilhos('consultas', b.processo_id, 'data', true)).map(c => ({ id: c.id, processo_id: c.processo_id, pergunta: c.pergunta, resposta: pVazio(c.resposta), usuario: pEmail(c.usuario_id), data: c.data })) }),
  'notas/salvar': async b => {
    pOk(await sb.from('notas').upsert({ processo_id: b.processo_id, referencia: pTexto(b.referencia), texto: pTexto(b.nota), usuario_id: SESSAO.eu.id, em: new Date().toISOString() }, { onConflict: 'processo_id,referencia' }).select('id'));
    return {};
  },
  'notas/listar': async b => ({ notas: (await rFilhos('notas', b.processo_id, 'em')).filter(n => n.texto.trim()).map(n => ({ id: n.id, processo_id: n.processo_id, referencia: n.referencia, nota: n.texto, usuario: pNome(n.usuario_id), data: n.em })) }),

  // ---------- Achados: pergunta a um colega e marcação de incoerente ----------
  'achados/encaminhar': async b => ({ consulta: pOk(await sb.from('achado_consultas').insert({ processo_id: b.processo_id, achado_referencia: pTexto(b.achado_referencia), para_usuario: pId(b.para_usuario), mensagem: pTexto(b.mensagem) || null }).select('id').single()) }),
  'achados/listar': async b => ({ consultas: (await rFilhos('achado_consultas', b.processo_id, 'data_envio')).map(rConsultaAchado) }),
  'achados/contar-pendentes': async () => { const r = await sb.from('achado_consultas').select('id', { count: 'exact', head: true }).eq('para_usuario', SESSAO.eu.id).is('resposta', null); if (r.error) throw r.error; return { pendentes: r.count || 0 }; },
  'achados/responder': async b => { pOk(await sb.rpc('responder_achado', { p_id: b.id, p_resposta: pTexto(b.resposta) })); return {}; },
  'achados/meus': async () => {
    const buscar = col => pTudo(() => sb.from('achado_consultas').select('*,processos(numero_sei,titulo)').eq(col, SESSAO.eu.id).order('data_envio', { ascending: false }).order('id'));
    const [r, e] = await Promise.all([buscar('para_usuario'), buscar('de_usuario')]);
    return { recebidas: r.map(rConsultaAchado), enviadas: e.map(rConsultaAchado) };
  },
  'achados/marcar-incoerente': async b => {
    if (pTexto(b.justificativa).trim().length < 15) throw new Error('Escreva a justificativa, com pelo menos 15 caracteres.');
    // Confere a senha numa conexão à parte, para não mexer na sessão aberta.
    const conf = await supabase.createClient(SUPA_URL, SUPA_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'conferencia' } }).auth.signInWithPassword({ email: SESSAO.eu.email, password: b.senha });
    if (conf.error) throw new Error(/Invalid login/i.test(conf.error.message) ? 'A senha não confere.' : pErro(conf.error));
    const d = {}; ['processo_id', 'chave', 'tag', 'titulo', 'doc_origem', 'evidencia', 'explicacao', 'justificativa'].forEach(k => { d[k] = k === 'processo_id' ? b[k] : pTexto(b[k]); });
    const r = await sb.from('achados_incoerentes').insert(d).select('*').single();
    if (r.error && r.error.code === '23505') throw new Error('Este achado já está marcado como incoerente. Abra o processo de novo para atualizar a lista.');
    return { registro: rIncoerente(pOk(r)) };
  },
  'achados/incoerentes-listar': async b => ({ incoerentes: pOk(await sb.from('achados_incoerentes').select('*').eq('processo_id', b.processo_id).is('reaberto_em', null).order('id')).map(rIncoerente) }),
  'achados/reabrir': async b => { pOk(await sb.rpc('reabrir_achado', { p_id: b.id })); return {}; },

  // ---------- Pessoas e mensageiro ----------
  'usuarios/listar': async () => ({ usuarios: Object.values(await pCarregarPessoas()).filter(p => p.ativo && (p.perfil === 'admin' || (p.menus || []).includes('analista'))).map(p => ({ id: p.id, nome: p.nome, email: p.email, gerencia: p.gerencia })) }),
  'mensagens/contatos': async () => {
    const ps = Object.values(await pCarregarPessoas()).filter(p => p.ativo), setores = {};
    ps.forEach(p => { if (p.setor_id) (setores[p.setor_id] = setores[p.setor_id] || { tipo: 'grupo', nome: 'Grupo ' + p.gerencia, conversa_id: 'grupo:' + p.setor_id, membros: [] }).membros.push(p.nome); });
    return { individuais: ps.filter(p => p.id !== SESSAO.eu.id).map(p => ({ tipo: 'dm', nome: p.nome, email: p.email, conversa_id: 'dm:' + p.id })), grupos: Object.values(setores), minha_gerencia: SESSAO.eu.gerencia };
  },
  'mensagens/listar': async b => {
    const c = rConversa(b.conversa_id), eu = SESSAO.eu.id, q = sb.from('mensagens').select('id,de_usuario,texto,em');
    const ms = pOk(await (c.setor ? q.eq('setor_id', c.setor) : q.or(`and(de_usuario.eq.${eu},para_usuario.eq.${c.pessoa}),and(de_usuario.eq.${c.pessoa},para_usuario.eq.${eu})`)).order('em', { ascending: false }).order('id', { ascending: false }).limit(100)).reverse();
    sb.rpc('marcar_mensagens_lidas', { p_de: c.pessoa || null, p_setor: c.setor || null }).then(() => {}, () => {});
    return { mensagens: ms.map(m => ({ id: m.id, de_usuario: pEmail(m.de_usuario), de_nome: pNome(m.de_usuario), texto: m.texto, enviado_em: m.em })) };
  },
  'mensagens/enviar': async b => { const c = rConversa(b.conversa_id); pOk(await sb.from('mensagens').insert({ para_usuario: c.pessoa || null, setor_id: c.setor || null, texto: pTexto(b.texto).slice(0, 4000) })); return {}; },

  // ---------- "Meu trabalho" ----------
  'avisos/estado': async () => {
    const eu = SESSAO.eu, [p, a, n, s] = await Promise.all([
      sb.from('relatos_perfil').select('nome,setor,funcao').eq('usuario_id', eu.id).maybeSingle(), sb.from('avisos_leitura').select('lido_em,adiamentos').eq('usuario_id', eu.id).maybeSingle(),
      sb.from('relatos').select('id', { count: 'exact', head: true }).eq('usuario_id', eu.id), sb.from('setores').select('sigla').order('sigla')]);
    const perfil = pOk(p), aviso = pOk(a);
    return { confirmado: !!perfil, perfil, cadastro: { nome: eu.nome, setor: eu.gerencia }, setores: pOk(s).map(x => x.sigla), prazo: '', lido: !!(aviso && aviso.lido_em), mostrar: false, adiamentos: aviso ? aviso.adiamentos : 0, qtd_relatos: n.count || 0 };
  },
  'avisos/marcar': async b => {
    const id = SESSAO.eu.id, a = pOk(await sb.from('avisos_leitura').select('adiamentos,lido_em').eq('usuario_id', id).maybeSingle()) || { adiamentos: 0, lido_em: null }, agora = new Date().toISOString();
    pOk(await sb.from('avisos_leitura').upsert({ usuario_id: id, lido_em: b.situacao === 'lido' ? agora : a.lido_em, adiamentos: a.adiamentos + (b.situacao === 'lido' ? 0 : 1), atualizado_em: agora }).select('usuario_id'));
    return {};
  },
  'relatos/listar': async () => ({ relatos: pOk(await sb.from('relatos').select('id,tipo,pergunta_id,pergunta,atividade,texto,anexo_nome,atualizado_em').eq('usuario_id', SESSAO.eu.id).order('atualizado_em', { ascending: false })).map(r => Object.assign(r, { atividade: pVazio(r.atividade), anexo_nome: pVazio(r.anexo_nome) })) }),
  'relatos/confirmar': async b => { pOk(await sb.from('relatos_perfil').upsert({ usuario_id: SESSAO.eu.id, nome: pTexto(b.nome).trim(), setor: pTexto(b.setor).trim(), funcao: pTexto(b.funcao).trim() || null, confirmado_em: new Date().toISOString() }).select('usuario_id')); return {}; },
  'relatos/salvar': async b => {
    const t = rMascarar(b.texto), x = b.anexo_texto ? rMascarar(b.anexo_texto) : null, eu = SESSAO.eu.id;
    if (t.texto.trim().length < 5) throw new Error('Escreva um pouco mais para que o relato possa ser aproveitado.');
    const d = { tipo: b.tipo, pergunta_id: b.pergunta_id, pergunta: b.pergunta, atividade: pTexto(b.atividade) || null, texto: t.texto.trim(), atualizado_em: new Date().toISOString() };
    if (b.anexo_nome) { d.anexo_nome = pTexto(b.anexo_nome); d.anexo_texto = x && x.texto; }
    const contar = async () => (await sb.from('relatos').select('id', { count: 'exact', head: true }).eq('usuario_id', eu)).count || 0, antes = await contar();
    let id = b.id;
    if (!id && b.tipo === 'fixo') { const ja = pOk(await sb.from('relatos').select('id').eq('usuario_id', eu).eq('tipo', 'fixo').eq('pergunta_id', b.pergunta_id).maybeSingle()); id = ja && ja.id; }
    if (id) pMudou(await sb.from('relatos').update(d).eq('id', id).select('id'), 'Este registro não existe mais.'); else pOk(await sb.from('relatos').insert(d).select('id'));
    return { total: await contar(), primeiro: !antes && !id, atualizado: !!id, dados_trocados: t.trocas + (x ? x.trocas : 0) };
  },
  'relatos/excluir': async b => { pMudou(await sb.from('relatos').delete().eq('id', b.id).select('id')); return {}; },

  // ---------- IA, medições e registro ----------
  'ia/minhas-chaves': async () => ({ chaves: pOk(await sb.rpc('minhas_chaves_ia')).map(c => Object.assign(c, { nome: SERVICOS_IA[c.servico] || c.servico, rotulo: pVazio(c.rotulo) })) }),
  'leitura/registrar': async b => {
    const cols = ['etapa', 'arquivo', 'provedor', 'tipo', 'resultado'], nums = ['tamanho_kb', 'paginas', 'paginas_ocr', 'paginas_sem_texto', 'chars', 'ms', 'ms_ocr'];
    pOk(await sb.from('medidas_leitura').insert((b.itens || []).map(i => { const o = {}; cols.forEach(k => { o[k] = i[k] ? pTexto(i[k]).slice(0, 200) : null; }); nums.forEach(k => { o[k] = i[k] === undefined || i[k] === null || i[k] === '' ? null : Math.round(Number(i[k])) || 0; }); return o; })));
    return {};
  },
  'log/registrar': async b => { await pRegistrar(b.acao, b.processo_id, b.detalhes); return {}; },

  // ---------- Fontes de comparação da checagem ----------
  'normas/buscar-por-unidade': async b => {
    const total = await sb.from('documentos').select('id', { count: 'exact', head: true }).eq('status', 'ativo');
    if (total.error) throw total.error;
    if (!total.count) pNaoLigado('O acervo de contratos ainda não foi carregado nesta versão. A checagem seguiu sem ele.');
    const alvo = pNorm(pExige(b.unidade, 'Informe a unidade.')), palavras = alvo.split(' ').filter(p => p.length > 2);
    const achou = (await pTudo(() => sb.from('documentos').select('id,titulo,nome_arquivo').eq('status', 'ativo').order('data_documento', { ascending: false, nullsFirst: false }).order('id'))).filter(d => { const n = pNorm([d.titulo, d.nome_arquivo].join(' ')); return palavras.length && palavras.every(p => n.includes(p)); }).slice(0, 3);
    const arquivos = [];
    for (const d of achou) { const t = (await pTudo(() => sb.from('documento_texto').select('texto,pagina').eq('documento_id', d.id).order('pagina'))).map(x => x.texto).join('\n'); arquivos.push({ nome: d.titulo || d.nome_arquivo, valores: extrairValoresMonetarios(t), datas: extrairDatas(t), cep: extrairCEPs(t) }); }
    return { encontrado: arquivos.length > 0, arquivos };
  },
  'gaocg/unidades': async () => pNaoLigado('O cadastro do GAOCG ainda não está ligado a esta versão. A checagem seguiu sem ele.'),
  'encaminhar/destinos': async () => ({ ativo: false, destinos: [] })
});
const SERVICOS_IA = { deepseek: 'DeepSeek', gemini: 'Gemini', groq: 'Groq', kimi: 'Kimi', openrouter: 'OpenRouter' };
