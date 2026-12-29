-- Analista completo no Supabase. Só acrescenta colunas, tabelas e regras; as tabelas alteradas estão vazias.
-- ---------- Pessoas ----------
create or replace function public.eh_ativo() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select ativo from perfis where id = auth.uid()), false) $$;
drop policy if exists per_ver on public.perfis;
create policy per_ver on public.perfis for select to authenticated using (id = auth.uid() or public.eh_ativo());

-- ---------- Registro de atividades: gravado só pelo banco, nunca pelo navegador ----------
alter table public.atividades add column if not exists processo_id bigint, add column if not exists detalhes text, add column if not exists app text;
create index if not exists atividades_quando on public.atividades (criado_em desc);
create index if not exists atividades_quem on public.atividades (usuario_id, criado_em desc);
drop policy if exists ati_ins on public.atividades;
create or replace function public.registrar(p_acao text, p_processo bigint default null, p_detalhes text default null, p_app text default 'analista') returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not exists (select 1 from perfis where id = auth.uid()) then return; end if;
  insert into atividades(usuario_id, setor_id, acao, processo_id, detalhes, app) values (auth.uid(), (select setor_id from perfis where id = auth.uid()), p_acao, p_processo, left(p_detalhes, 300), p_app);
end $$;
revoke execute on function public.registrar(text,bigint,text,text) from public, anon, authenticated;
-- O navegador só registra eventos próprios dele, sempre com "APP:" na frente, ou entrada, saída e consultas da Gestão.
create or replace function public.registrar_evento(p_acao text, p_processo bigint default null, p_detalhes text default null, p_app text default 'analista') returns void language plpgsql security definer set search_path = public as $$
begin
  if p_acao in ('ABRIU_PROCESSO','ENTROU') and exists (select 1 from atividades where usuario_id = auth.uid() and acao = p_acao and processo_id is not distinct from p_processo and criado_em > now() - interval '10 minutes') then return; end if;
  perform registrar(case when p_acao in ('ENTROU','SAIU','ABRIU_PROCESSO') or p_acao like 'GESTAO\_VIU\_%' then p_acao else 'APP: ' || left(p_acao, 60) end, p_processo, p_detalhes, left(p_app, 20));
end $$;

-- ---------- Processos ----------
alter table public.processos
  add column if not exists titulo text, add column if not exists unidade text, add column if not exists oss text, add column if not exists gerencia text,
  add column if not exists status text not null default 'Aguardando Revisão Inicial' check (status in ('Aguardando Revisão Inicial','Em Análise','Aguardando Revisão Final','Pronto para Assinar no SEI','Concluído')),
  add column if not exists criado_por uuid default auth.uid() references public.perfis(id), add column if not exists atualizado_em timestamptz not null default now(),
  add column if not exists documento_final text, add column if not exists tipo_processo text, add column if not exists data_limite date;
alter table public.processos alter column numero_sei drop not null, alter column setor_id set default public.meu_setor(), alter column responsavel_id set default auth.uid();
alter table public.processos drop constraint if exists processos_setor_id_numero_sei_key;
create index if not exists processos_resp on public.processos (responsavel_id, status);
create index if not exists processos_sei on public.processos (numero_sei);
comment on column public.processos.status is 'Etapa do processo no Analista. É ela que define a caixa (Entrada, Andamento, Concluídos).';

create or replace function public.pode_mexer(p_id bigint) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from processos where id = p_id and tem_menu('analista') and (eh_admin() or responsavel_id = auth.uid() or criado_por = auth.uid())) $$;

drop policy if exists proc_setor on public.processos;
create policy proc_ler on public.processos for select to authenticated using (public.tem_menu('analista'));
create policy proc_ins on public.processos for insert to authenticated with check (public.tem_menu('analista') and criado_por = auth.uid() and responsavel_id = auth.uid());
create policy proc_upd on public.processos for update to authenticated using (public.pode_mexer(id));
create policy proc_del on public.processos for delete to authenticated using (public.eh_admin() or (public.tem_menu('analista') and criado_por = auth.uid()));

alter table public.processo_documentos add column if not exists nome_arquivo text, add column if not exists adicionado_por uuid default auth.uid() references public.perfis(id), add column if not exists resumo_sensiveis text, add column if not exists tipo_documento text;
create index if not exists processo_documentos_proc on public.processo_documentos (processo_id);
drop policy if exists pdoc_setor on public.processo_documentos;
create policy pdoc_ler on public.processo_documentos for select to authenticated using (public.tem_menu('analista'));
create policy pdoc_ins on public.processo_documentos for insert to authenticated with check (public.tem_menu('analista') and adicionado_por = auth.uid());
create policy pdoc_del on public.processo_documentos for delete to authenticated using (public.pode_mexer(processo_id));

create table if not exists public.auditorias (
  id bigint generated always as identity primary key, processo_id bigint not null references public.processos(id) on delete cascade,
  tipo_checkpoint text not null default 'GERAL', data timestamptz not null default now(), executado_por uuid default auth.uid() references public.perfis(id),
  qtd_achados int not null default 0, achados_json jsonb not null default '[]', raw_ia text);
create index if not exists auditorias_proc on public.auditorias (processo_id, data desc);
comment on table public.auditorias is 'Cada checagem ou revisão feita num processo, com os achados daquele momento.';

alter table public.movimentacoes add column if not exists observacao text, add column if not exists lido_em timestamptz, add column if not exists lido_por uuid references public.perfis(id);
create index if not exists movimentacoes_proc on public.movimentacoes (processo_id, em desc);
drop policy if exists mov_setor on public.movimentacoes;
create policy mov_ler on public.movimentacoes for select to authenticated using (public.tem_menu('analista'));

create table if not exists public.acompanhamentos (
  processo_id bigint not null references public.processos(id) on delete cascade, usuario_id uuid not null default auth.uid() references public.perfis(id), ativo boolean not null default true, primary key (processo_id, usuario_id));
comment on table public.acompanhamentos is 'Quem encaminhou um processo e continua acompanhando.';

create table if not exists public.consultas (
  id bigint generated always as identity primary key, processo_id bigint not null references public.processos(id) on delete cascade,
  pergunta text not null, resposta text, usuario_id uuid default auth.uid() references public.perfis(id), data timestamptz not null default now());
create index if not exists consultas_proc on public.consultas (processo_id, data);
comment on table public.consultas is 'Histórico do "Pergunte ao processo".';

alter table public.notas add column if not exists referencia text not null default '', alter column usuario_id set default auth.uid();
create unique index if not exists notas_proc_ref on public.notas (processo_id, referencia);
drop policy if exists not_setor on public.notas;
create policy not_ler on public.notas for select to authenticated using (public.tem_menu('analista'));
create policy not_ins on public.notas for insert to authenticated with check (public.tem_menu('analista') and usuario_id = auth.uid());
create policy not_upd on public.notas for update to authenticated using (public.tem_menu('analista')) with check (public.tem_menu('analista') and usuario_id = auth.uid());

create table if not exists public.achado_consultas (
  id bigint generated always as identity primary key, processo_id bigint not null references public.processos(id) on delete cascade,
  achado_referencia text not null, de_usuario uuid not null default auth.uid() references public.perfis(id), para_usuario uuid not null references public.perfis(id),
  mensagem text, resposta text, data_envio timestamptz not null default now(), data_resposta timestamptz);
create index if not exists achado_consultas_para on public.achado_consultas (para_usuario) where resposta is null;
create index if not exists achado_consultas_proc on public.achado_consultas (processo_id);
comment on table public.achado_consultas is 'Pergunta a um colega sobre um achado, sem passar o processo para ele.';

create table if not exists public.achados_incoerentes (
  id bigint generated always as identity primary key, processo_id bigint not null references public.processos(id) on delete cascade, chave text not null,
  tag text, titulo text, doc_origem text, evidencia text, explicacao text, justificativa text not null check (length(btrim(justificativa)) >= 15),
  marcado_por uuid not null default auth.uid() references public.perfis(id), marcado_em timestamptz not null default now(),
  reaberto_por uuid references public.perfis(id), reaberto_em timestamptz);
create unique index if not exists incoerentes_ativos on public.achados_incoerentes (processo_id, chave) where reaberto_em is null;
comment on table public.achados_incoerentes is 'Achado que o analista concluiu não caber no processo, com justificativa. Nada é apagado: reabrir preenche reaberto_em.';

do $$ declare t text; begin
  foreach t in array array['auditorias','acompanhamentos','consultas','achado_consultas','achados_incoerentes'] loop execute format('alter table public.%I enable row level security', t); end loop;
end $$;
create policy aud_ler on public.auditorias for select to authenticated using (public.tem_menu('analista'));
create policy aud_ins on public.auditorias for insert to authenticated with check (public.tem_menu('analista') and executado_por = auth.uid());
create policy aco_ler on public.acompanhamentos for select to authenticated using (usuario_id = auth.uid() or public.eh_admin());
create policy aco_upd on public.acompanhamentos for update to authenticated using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
create policy con_ler on public.consultas for select to authenticated using (public.tem_menu('analista'));
create policy con_ins on public.consultas for insert to authenticated with check (public.tem_menu('analista') and usuario_id = auth.uid());
create policy acq_ler on public.achado_consultas for select to authenticated using (public.tem_menu('analista'));
create policy acq_ins on public.achado_consultas for insert to authenticated with check (public.tem_menu('analista') and de_usuario = auth.uid() and resposta is null and data_resposta is null);
create policy inc_ler on public.achados_incoerentes for select to authenticated using (public.tem_menu('analista'));
create policy inc_ins on public.achados_incoerentes for insert to authenticated with check (public.tem_menu('analista') and marcado_por = auth.uid() and reaberto_em is null);

-- ---------- Ações que mexem em mais de uma tabela ----------
create or replace function public.encaminhar_processo(p_id bigint, p_para uuid, p_obs text default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_mov bigint; v_quando timestamptz := now();
begin
  if not pode_mexer(p_id) then raise exception 'Só quem está com o processo, quem o importou ou um administrador pode encaminhar.'; end if;
  if not exists (select 1 from perfis where id = p_para and ativo and (perfil = 'admin' or 'analista' = any(menus))) then raise exception 'Esta pessoa não tem acesso ao Analista.'; end if;
  update processos set responsavel_id = p_para, atualizado_em = v_quando where id = p_id;
  insert into movimentacoes(processo_id, de_usuario, para_usuario, em, observacao) values (p_id, auth.uid(), p_para, v_quando, nullif(btrim(p_obs), '')) returning id into v_mov;
  insert into acompanhamentos(processo_id, usuario_id, ativo) values (p_id, auth.uid(), true) on conflict (processo_id, usuario_id) do update set ativo = true;
  perform registrar(case when lower(btrim(coalesce(p_obs,''))) = 'devolvido' then 'DEVOLVEU_PROCESSO' else 'ENCAMINHOU_PROCESSO' end, p_id, 'Para: ' || (select nome from perfis where id = p_para));
  return jsonb_build_object('id', v_mov, 'data', v_quando);
end $$;
create or replace function public.marcar_processo_lido(p_id bigint) returns int language plpgsql security definer set search_path = public as $$
declare n int; begin
  update movimentacoes set lido_em = now(), lido_por = auth.uid() where processo_id = p_id and para_usuario = auth.uid() and lido_em is null; get diagnostics n = row_count; return n;
end $$;
create or replace function public.responder_achado(p_id bigint, p_resposta text) returns void language plpgsql security definer set search_path = public as $$
declare v_proc bigint; begin
  if btrim(coalesce(p_resposta,'')) = '' then raise exception 'Escreva a resposta antes de enviar.'; end if;
  update achado_consultas set resposta = p_resposta, data_resposta = now() where id = p_id and para_usuario = auth.uid() and eh_ativo() returning processo_id into v_proc;
  if v_proc is null then raise exception 'Só a pessoa que recebeu a pergunta pode respondê-la.'; end if;
  perform registrar('RESPONDEU_ACHADO', v_proc);
end $$;
create or replace function public.reabrir_achado(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
declare v_proc bigint; begin
  if not tem_menu('analista') then raise exception 'Seu acesso não permite esta ação.'; end if;
  update achados_incoerentes set reaberto_por = auth.uid(), reaberto_em = now() where id = p_id and reaberto_em is null returning processo_id into v_proc;
  if v_proc is null then raise exception 'Este achado já estava reaberto.'; end if;
  perform registrar('REABRIU_ACHADO', v_proc);
end $$;

-- ---------- Registro automático e "última atualização" ----------
create or replace function public.t_processo() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then perform registrar('CRIOU_PROCESSO', new.id, 'Nº SEI ' || coalesce(nullif(new.numero_sei,''),'não informado')); return new; end if;
  if tg_op = 'DELETE' then perform registrar('REMOVEU_PROCESSO', old.id, 'Nº SEI ' || coalesce(nullif(old.numero_sei,''),'não informado') || ' — ' || coalesce(old.titulo,'')); return old; end if;
  if new.status is distinct from old.status then perform registrar(case when new.status = 'Concluído' then 'FINALIZOU_PROCESSO' else 'MUDOU_STATUS' end, new.id, case when new.status = 'Concluído' then null else 'Para: ' || new.status end); end if;
  return new;
end $$;
create trigger processo_reg after insert or update or delete on public.processos for each row execute function public.t_processo();
create or replace function public.t_processo_antes() returns trigger language plpgsql set search_path = public as $$
begin
  -- o responsável só muda pelo encaminhamento; a autoria não muda nunca
  if new.criado_por is distinct from old.criado_por then new.criado_por := old.criado_por; end if;
  if new.responsavel_id is distinct from old.responsavel_id and current_user = 'authenticated' then raise exception 'Use "Encaminhar" para passar o processo a outra pessoa.'; end if;
  new.atualizado_em := now(); return new;
end $$;
create trigger processo_antes before update on public.processos for each row execute function public.t_processo_antes();
create or replace function public.t_item_processo() returns trigger language plpgsql security definer set search_path = public as $$
declare v_novo text;
begin
  if tg_table_name = 'processo_documentos' then
    if tg_op = 'DELETE' then if exists (select 1 from processos where id = old.processo_id) then perform registrar('REMOVEU_DOCUMENTO', old.processo_id, old.nome_arquivo); end if; return old; end if;
    perform registrar(case when new.tipo_documento = 'FINAL_ASSINADO' then 'IMPORTOU_VERSAO_ASSINADA' else 'IMPORTOU_DOCUMENTO' end, new.processo_id, new.nome_arquivo);
    update processos set atualizado_em = now() where id = new.processo_id;
  elsif tg_table_name = 'auditorias' then
    perform registrar(case when new.tipo_checkpoint in ('SAIDA','REVISAO') then 'REVISOU_PARECER' else 'RODOU_CHECAGEM' end, new.processo_id, new.qtd_achados || ' achado(s)');
    v_novo := case new.tipo_checkpoint when 'ENTRADA' then 'Em Análise' when 'SAIDA' then 'Pronto para Assinar no SEI' end;
    update processos set atualizado_em = now(), status = case when pode_mexer(id) then coalesce(v_novo, status) else status end where id = new.processo_id;
  elsif tg_table_name = 'consultas' then perform registrar('PERGUNTOU_AO_PROCESSO', new.processo_id);
  elsif tg_table_name = 'notas' then perform registrar('CRIOU_ANOTACAO', new.processo_id);
  elsif tg_table_name = 'achado_consultas' then perform registrar('ENCAMINHOU_ACHADO', new.processo_id, 'Para: ' || (select nome from perfis where id = new.para_usuario));
  elsif tg_table_name = 'achados_incoerentes' then perform registrar('MARCOU_ACHADO_INCOERENTE', new.processo_id, new.titulo);
  end if;
  return new;
end $$;
create trigger item_reg after insert or delete on public.processo_documentos for each row execute function public.t_item_processo();
create trigger item_reg after insert on public.auditorias for each row execute function public.t_item_processo();
create trigger item_reg after insert on public.consultas for each row execute function public.t_item_processo();
create trigger item_reg after insert on public.notas for each row execute function public.t_item_processo();
create trigger item_reg after insert on public.achado_consultas for each row execute function public.t_item_processo();
create trigger item_reg after insert on public.achados_incoerentes for each row execute function public.t_item_processo();
create or replace function public.t_acompanhamento() returns trigger language plpgsql security definer set search_path = public as $$
begin if old.ativo and not new.ativo then perform registrar('PAROU_ACOMPANHAMENTO', new.processo_id); end if; return new; end $$;
create trigger acomp_reg after update on public.acompanhamentos for each row execute function public.t_acompanhamento();

-- Lista de processos já com os números de cada cartão, numa consulta só.
create or replace view public.processos_resumo with (security_invoker = true) as
  select p.id, p.numero_sei, p.titulo, p.unidade, p.oss, p.gerencia, p.status, p.responsavel_id, p.criado_por, p.criado_em, p.atualizado_em, p.tipo_processo, p.data_limite,
    (select count(*)::int from processo_documentos d where d.processo_id = p.id) as qtd_documentos,
    exists (select 1 from processo_documentos d where d.processo_id = p.id and d.tipo_documento = 'FINAL_ASSINADO') as tem_assinado,
    exists (select 1 from auditorias a where a.processo_id = p.id and a.tipo_checkpoint in ('GERAL','ENTRADA')) as tem_checagem,
    u.qtd_achados as ultima_auditoria_qtd_achados, u.data as ultima_auditoria_data, u.tipo_checkpoint as ultima_auditoria_checkpoint,
    m.em as tram_data, m.para_usuario as tram_para, m.lido_em as tram_lido,
    (select count(*)::int from achado_consultas q where q.processo_id = p.id and q.para_usuario = auth.uid() and q.resposta is null) as perguntas_pendentes_para_mim
  from processos p
  left join lateral (select qtd_achados, data, tipo_checkpoint from auditorias a where a.processo_id = p.id order by data desc limit 1) u on true
  left join lateral (select em, para_usuario, lido_em from movimentacoes t where t.processo_id = p.id order by em desc limit 1) m on true;

-- ---------- Mensageiro ----------
alter table public.mensagens alter column para_usuario drop not null, alter column de_usuario set default auth.uid();
alter table public.mensagens add column if not exists conversa text, add column if not exists setor_id bigint references public.setores(id), add column if not exists lido_por uuid[] not null default '{}';
alter table public.mensagens add constraint mensagem_destino check ((para_usuario is null) <> (setor_id is null)), add constraint mensagem_tamanho check (length(texto) between 1 and 4000);
create index if not exists mensagens_dm on public.mensagens (de_usuario, para_usuario, em);
create index if not exists mensagens_grupo on public.mensagens (setor_id, em);
drop policy if exists msg_ver on public.mensagens; drop policy if exists msg_ins on public.mensagens; drop policy if exists msg_upd on public.mensagens;
create policy msg_ver on public.mensagens for select to authenticated using (public.eh_ativo() and (de_usuario = auth.uid() or para_usuario = auth.uid() or setor_id is not null));
create policy msg_ins on public.mensagens for insert to authenticated with check (public.eh_ativo() and de_usuario = auth.uid());
create or replace function public.marcar_mensagens_lidas(p_de uuid default null, p_setor bigint default null) returns void language sql security definer set search_path = public as $$
  update mensagens set lido_por = array_append(lido_por, auth.uid()), lida = true
  where eh_ativo() and de_usuario <> auth.uid() and not (auth.uid() = any(lido_por)) and ((p_de is not null and de_usuario = p_de and para_usuario = auth.uid()) or (p_setor is not null and setor_id = p_setor)) $$;

-- ---------- "Meu trabalho" ----------
create table if not exists public.relatos_perfil (
  usuario_id uuid primary key default auth.uid() references public.perfis(id), nome text not null, setor text not null, funcao text, confirmado_em timestamptz not null default now());
create table if not exists public.relatos (
  id bigint generated always as identity primary key, usuario_id uuid not null default auth.uid() references public.perfis(id),
  tipo text not null check (tipo in ('fixo','rotativo','problema')), pergunta_id text, pergunta text, atividade text, texto text not null check (length(texto) between 5 and 6000),
  anexo_nome text, anexo_texto text, criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now());
create unique index if not exists relatos_fixo on public.relatos (usuario_id, pergunta_id) where tipo = 'fixo';
create table if not exists public.avisos_leitura (usuario_id uuid primary key default auth.uid() references public.perfis(id), lido_em timestamptz, adiamentos int not null default 0, atualizado_em timestamptz not null default now());
comment on table public.relatos is 'Como cada pessoa conta que o próprio trabalho acontece. Identificado: a pessoa foi avisada de que a gestão vê.';

-- ---------- Medição do tempo de leitura ----------
create table if not exists public.medidas_leitura (
  id bigint generated always as identity primary key, usuario_id uuid not null default auth.uid() references public.perfis(id), data timestamptz not null default now(),
  etapa text, arquivo text, provedor text, tipo text, tamanho_kb int, paginas int, paginas_ocr int, paginas_sem_texto int, chars int, ms int, ms_ocr int, resultado text);
create index if not exists medidas_data on public.medidas_leitura (data desc);

-- ---------- Chaves de IA: a tabela só abre para o administrador; os demais recebem a chave pela função, se tiverem acesso ----------
create table if not exists public.chaves_ia (
  id bigint generated always as identity primary key, servico text not null unique check (servico in ('deepseek','gemini','groq','kimi','openrouter')),
  rotulo text, chave text not null, ordem int not null default 1, ativa boolean not null default true, atualizado_por uuid default auth.uid() references public.perfis(id), atualizado_em timestamptz not null default now());
comment on table public.chaves_ia is 'Chave geral de cada serviço de IA, valendo para todos os usuários do Analista.';
create or replace function public.minhas_chaves_ia() returns table (servico text, rotulo text, chave text, final text, ordem int) language sql stable security definer set search_path = public as
$$ select servico, rotulo, chave, right(chave, 4), ordem from chaves_ia where ativa and (tem_menu('analista') or tem_menu('descontos')) order by ordem, servico $$;
create or replace function public.listar_chaves_ia() returns table (id bigint, servico text, rotulo text, final text, ordem int, ativa boolean) language sql stable security definer set search_path = public as
$$ select id, servico, rotulo, right(chave, 4), ordem, ativa from chaves_ia where eh_admin() order by ordem, servico $$;
create or replace function public.salvar_chave_ia(p_id bigint, p_servico text, p_rotulo text, p_chave text, p_ordem int, p_ativa boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Só o administrador mexe nas chaves de IA.'; end if;
  if p_id is null then
    if length(btrim(coalesce(p_chave,''))) < 8 then raise exception 'Cole a chave do serviço.'; end if;
    insert into chaves_ia(servico, rotulo, chave, ordem, ativa) values (p_servico, p_rotulo, btrim(p_chave), p_ordem, p_ativa);
  else update chaves_ia set rotulo = p_rotulo, chave = coalesce(nullif(btrim(p_chave),''), chave), ordem = p_ordem, ativa = p_ativa, atualizado_por = auth.uid(), atualizado_em = now() where id = p_id; end if;
  perform registrar('GESTAO_SALVOU_CHAVE_IA', null, coalesce(p_servico,'') || ' ' || coalesce(p_rotulo,''), 'gestao');
exception when unique_violation then raise exception 'Já existe uma chave deste serviço. Edite a que está na lista.';
end $$;
create or replace function public.remover_chave_ia(p_id bigint) returns void language plpgsql security definer set search_path = public as $$
begin if not eh_admin() then raise exception 'Só o administrador mexe nas chaves de IA.'; end if; delete from chaves_ia where id = p_id; perform registrar('GESTAO_APAGOU_CHAVE_IA', null, null, 'gestao'); end $$;

do $$ declare t text; begin
  foreach t in array array['relatos_perfil','relatos','avisos_leitura','medidas_leitura','chaves_ia'] loop execute format('alter table public.%I enable row level security', t); end loop;
  foreach t in array array['relatos_perfil','relatos','avisos_leitura'] loop
    execute format('create policy meu on public.%I for all to authenticated using (usuario_id = auth.uid() and public.eh_ativo()) with check (usuario_id = auth.uid() and public.eh_ativo())', t);
    execute format('create policy gestao on public.%I for select to authenticated using (public.eh_admin())', t); end loop;
end $$;
create policy med_ins on public.medidas_leitura for insert to authenticated with check (usuario_id = auth.uid() and public.eh_ativo());
create policy med_ler on public.medidas_leitura for select to authenticated using (public.eh_admin());
revoke all on public.chaves_ia from anon, authenticated;
create or replace function public.t_relato() returns trigger language plpgsql security definer set search_path = public as $$
begin perform registrar(case tg_op when 'INSERT' then 'REGISTROU_RELATO' when 'UPDATE' then 'ATUALIZOU_RELATO' else 'EXCLUIU_RELATO' end); return coalesce(new, old); end $$;
create trigger relato_reg after insert or update or delete on public.relatos for each row execute function public.t_relato();
create or replace function public.t_perfil() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.id = auth.uid() and old.perfil = 'admin' and (new.perfil <> 'admin' or not new.ativo) then raise exception 'Você não pode tirar o seu próprio acesso de administrador.'; end if;
  perform registrar('GESTAO_ALTEROU_USUARIO', null, new.nome, 'gestao'); return new;
end $$;
create trigger perfil_reg before update on public.perfis for each row execute function public.t_perfil();

-- ---------- Pareceres e Descontos também entram no registro ----------
create or replace function public.t_parecer() returns trigger language plpgsql security definer set search_path = public as $$
begin perform registrar('REMOVEU_PARECER', null, old.unidade || ', ' || old.trimestre || 'º tri/' || old.ano || ', nº ' || old.numero || '/' || old.ano_parecer, 'descontos'); return old; end $$;
create trigger parecer_reg after delete on public.pareceres for each row execute function public.t_parecer();
create or replace function public.t_parecer_guardado() returns trigger language plpgsql security definer set search_path = public as $$
begin perform registrar('GUARDOU_PARECER', null, new.unidade || ', ' || new.trimestre || 'º tri/' || new.ano || ', nº ' || new.numero || '/' || new.ano_parecer, 'descontos'); return new; end $$;
create trigger parecer_guardado_reg after update of importado_em on public.pareceres for each row execute function public.t_parecer_guardado();
create or replace function public.t_desconto() returns trigger language plpgsql security definer set search_path = public as $$
begin perform registrar(case tg_op when 'INSERT' then 'CRIOU_DESCONTO' else 'ATUALIZOU_DESCONTO' end, null, new.unidade || ', ' || new.trimestre || 'º tri/' || new.ano, 'descontos'); return new; end $$;
create trigger desconto_reg after insert or update on public.descontos for each row execute function public.t_desconto();

-- Tamanho do banco, para a Gestão (só administrador)
create or replace function public.tamanho_banco() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Acesso restrito a administradores.'; end if;
  return jsonb_build_object('total_bytes', pg_database_size(current_database()), 'tabelas', (select jsonb_agg(jsonb_build_object('nome', relname, 'linhas', n_live_tup, 'bytes', pg_total_relation_size(relid)) order by pg_total_relation_size(relid) desc) from pg_stat_user_tables where schemaname = 'public'));
end $$;

do $$ declare f text; begin
  foreach f in array array['eh_ativo()','pode_mexer(bigint)','registrar_evento(text,bigint,text,text)','encaminhar_processo(bigint,uuid,text)','marcar_processo_lido(bigint)','responder_achado(bigint,text)','reabrir_achado(bigint)','marcar_mensagens_lidas(uuid,bigint)','minhas_chaves_ia()','listar_chaves_ia()','salvar_chave_ia(bigint,text,text,text,int,boolean)','remover_chave_ia(bigint)','tamanho_banco()'] loop
    execute 'revoke execute on function public.'||f||' from public, anon'; execute 'grant execute on function public.'||f||' to authenticated'; end loop;
  foreach f in array array['t_processo()','t_processo_antes()','t_item_processo()','t_acompanhamento()','t_relato()','t_perfil()','t_parecer()','t_parecer_guardado()','t_desconto()'] loop execute 'revoke execute on function public.'||f||' from public, anon, authenticated'; end loop;
end $$;
revoke all on all tables in schema public from anon;
grant select on public.processos_resumo to authenticated;

-- Última atividade de cada pessoa, para o painel da Gestão (a segurança da tabela de registro continua valendo).
create or replace view public.ultima_atividade with (security_invoker = true) as select usuario_id, max(criado_em) as quando from public.atividades group by usuario_id;
grant select on public.ultima_atividade to authenticated;
