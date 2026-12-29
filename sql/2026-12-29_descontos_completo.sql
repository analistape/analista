-- Módulo Descontos completo (fluxo com defesa, ata e recurso) + dados extras do parecer. Só acrescenta; não apaga nada.
alter table public.pareceres
  add column if not exists desc_producao numeric not null default 0,
  add column if not exists desc_qualidade numeric not null default 0,
  add column if not exists desc_total numeric not null default 0,
  add column if not exists arquivo text,
  add column if not exists resultados jsonb not null default '[]'::jsonb;
comment on column public.pareceres.desc_total is 'Total de descontos declarado no próprio parecer da CTAI.';

create or replace function public.norm_nome(t text) returns text language sql immutable set search_path = '' as
$$ select btrim(regexp_replace(translate(lower(coalesce(t,'')),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'\s+',' ','g')) $$;

create table if not exists public.descontos (
  id bigint generated always as identity primary key,
  setor_id bigint not null default public.meu_setor() references public.setores(id),
  unidade text not null, tipo text, ano integer not null, trimestre integer not null check (trimestre between 1 and 4),
  contrato text, sei_processo text,
  registro jsonb not null default '{}'::jsonb, itens jsonb not null default '[]'::jsonb,
  criado_por uuid default auth.uid() references public.perfis(id), criado_em timestamptz not null default now(),
  atualizado_por uuid default auth.uid() references public.perfis(id), atualizado_em timestamptz not null default now());
create unique index if not exists descontos_unidade_periodo on public.descontos (public.norm_nome(unidade), ano, trimestre);
comment on table public.descontos is 'Processo de desconto: um registro por unidade, ano e trimestre, com a ficha e os apontamentos (defesa, decisão, ata, recurso e execução).';

create table if not exists public.desconto_eventos (
  id bigint generated always as identity primary key,
  desconto_id bigint not null references public.descontos(id) on delete cascade,
  quando timestamptz not null default now(), usuario_id uuid default auth.uid() references public.perfis(id),
  usuario text, evento text not null, detalhe text);
create index if not exists desconto_eventos_desc on public.desconto_eventos(desconto_id);
comment on table public.desconto_eventos is 'Histórico de cada processo de desconto: quem salvou e quando.';

create table if not exists public.desconto_parametros (
  chave text primary key, valor text not null default '', confirmado text not null default 'nao' check (confirmado in ('sim','nao')),
  atualizado_por uuid default auth.uid() references public.perfis(id), atualizado_em timestamptz not null default now());
comment on table public.desconto_parametros is 'Prazos e regras dos descontos que o administrador alterou. O que não está aqui usa o valor padrão do app.';

create table if not exists public.contrato_fichas (
  unidade_chave text primary key, unidade text not null, contrato text, campos jsonb not null default '[]'::jsonb,
  atualizado_por uuid default auth.uid() references public.perfis(id), atualizado_em timestamptz not null default now());
comment on table public.contrato_fichas is 'Ficha de parâmetros do contrato de cada unidade (piso, prazos, cláusulas) e a origem de cada valor.';

create table if not exists public.referencias_externas (
  fonte text not null, cnes text not null, competencia text not null check (competencia ~ '^\d{4}-\d{2}$'), chave text not null,
  valor numeric not null, arquivo text, importado_por uuid default auth.uid() references public.perfis(id), importado_em timestamptz not null default now(),
  primary key (fonte, cnes, competencia, chave));
comment on table public.referencias_externas is 'Dados do CNES, SIH e SIA importados à mão para conferir os apontamentos.';

create or replace view public.referencias_resumo with (security_invoker = true) as
  select fonte, cnes, array_agg(distinct competencia order by competencia) as competencias, count(*)::int as linhas from public.referencias_externas group by 1,2;

alter table public.descontos enable row level security;
alter table public.desconto_eventos enable row level security;
alter table public.desconto_parametros enable row level security;
alter table public.contrato_fichas enable row level security;
alter table public.referencias_externas enable row level security;
create policy dsc_ler on public.descontos for select to authenticated using (public.tem_menu('descontos'));
create policy dsc_ins on public.descontos for insert to authenticated with check (public.tem_menu('descontos'));
create policy dsc_upd on public.descontos for update to authenticated using (public.tem_menu('descontos')) with check (public.tem_menu('descontos'));
create policy dev_ler on public.desconto_eventos for select to authenticated using (public.tem_menu('descontos'));
create policy dev_ins on public.desconto_eventos for insert to authenticated with check (public.tem_menu('descontos') and usuario_id = auth.uid());
create policy dpa_ler on public.desconto_parametros for select to authenticated using (public.tem_menu('descontos'));
create policy dpa_adm on public.desconto_parametros for all to authenticated using (public.eh_admin()) with check (public.eh_admin());
create policy fic_tudo on public.contrato_fichas for all to authenticated using (public.tem_menu('descontos')) with check (public.tem_menu('descontos'));
create policy ref_ler on public.referencias_externas for select to authenticated using (public.tem_menu('descontos'));
create policy ref_ins on public.referencias_externas for insert to authenticated with check (public.tem_menu('descontos'));
create policy ref_upd on public.referencias_externas for update to authenticated using (public.tem_menu('descontos')) with check (public.tem_menu('descontos'));
revoke all on public.descontos, public.desconto_eventos, public.desconto_parametros, public.contrato_fichas, public.referencias_externas, public.referencias_resumo from anon;
grant select, insert, update, delete on public.descontos, public.desconto_eventos, public.desconto_parametros, public.contrato_fichas, public.referencias_externas to authenticated;
grant select on public.referencias_resumo to authenticated;

-- Remover parecer do banco: só o administrador.
drop policy if exists par_del_adm on public.pareceres;
create policy par_del_adm on public.pareceres as restrictive for delete to authenticated using (public.eh_admin());

create or replace function public.salvar_desconto(p_registro jsonb, p_itens jsonb) returns jsonb language plpgsql set search_path = public as $$
declare v_id bigint := nullif(p_registro->>'id','')::bigint; v_at timestamptz; v_lido text := nullif(p_registro->>'atualizado_em',''); v_nome text; v_novo boolean := v_id is null; v_reg jsonb := p_registro - 'id' - 'atualizado_em';
begin
  select nome into v_nome from perfis where id = auth.uid() and ativo;
  if v_nome is null then raise exception 'Seu acesso ainda não foi liberado.'; end if;
  if btrim(coalesce(p_registro->>'unidade','')) = '' or nullif(p_registro->>'ano','') is null or nullif(p_registro->>'trimestre','') is null then raise exception 'Informe a unidade, o ano e o trimestre.'; end if;
  if v_novo then
    if exists (select 1 from descontos where norm_nome(unidade)=norm_nome(p_registro->>'unidade') and ano=(p_registro->>'ano')::int and trimestre=(p_registro->>'trimestre')::int) then
      raise exception 'Já existe um registro de % para o %º trimestre de %. Abra-o na lista de registros.', p_registro->>'unidade', p_registro->>'trimestre', p_registro->>'ano'; end if;
    insert into descontos(unidade,tipo,ano,trimestre,contrato,sei_processo,registro,itens)
    values (btrim(p_registro->>'unidade'),p_registro->>'tipo',(p_registro->>'ano')::int,(p_registro->>'trimestre')::int,p_registro->>'contrato',p_registro->>'sei_processo',v_reg,coalesce(p_itens,'[]'))
    returning id, atualizado_em into v_id, v_at;
  else
    select atualizado_em into v_at from descontos where id = v_id for update;
    if not found then raise exception 'Este registro não foi encontrado.'; end if;
    if v_lido is not null and v_lido::timestamptz <> v_at then raise exception 'Outra pessoa salvou este registro depois que você o abriu. Copie o que escreveu, volte à lista e abra de novo.'; end if;
    update descontos set unidade=btrim(p_registro->>'unidade'), tipo=p_registro->>'tipo', ano=(p_registro->>'ano')::int, trimestre=(p_registro->>'trimestre')::int, contrato=p_registro->>'contrato', sei_processo=p_registro->>'sei_processo',
      registro=v_reg, itens=coalesce(p_itens,'[]'), atualizado_por=auth.uid(), atualizado_em=clock_timestamp() where id=v_id returning atualizado_em into v_at;
  end if;
  insert into desconto_eventos(desconto_id,usuario,evento) values (v_id, v_nome, case when v_novo then 'criou o registro' else 'salvou alterações' end);
  return jsonb_build_object('id', v_id, 'atualizado_em', v_at);
exception when unique_violation then raise exception 'Já existe outro registro desta unidade para o mesmo trimestre.';
end $$;

-- Guarda um parecer. O mesmo parecer (mesmo número) é substituído; outro número para a mesma unidade e trimestre é recusado, para nunca trocar em silêncio.
create or replace function public.guardar_parecer(p jsonb) returns jsonb language plpgsql set search_path = public as $$
declare v_id bigint; v_num text; v_ap int; v_setor bigint; m jsonb := p->'meta'; t jsonb := p->'totais'; v_novo boolean := false;
begin
  select setor_id into v_setor from perfis where id = auth.uid() and ativo;
  if v_setor is null then raise exception 'Seu acesso ainda não foi liberado.'; end if;
  if coalesce(m->>'numero','')='' or coalesce(m->>'unidade','')='' or coalesce(m->>'ano','')='' or coalesce(m->>'trimestre','')='' then raise exception 'Parecer sem número, unidade, ano ou trimestre.'; end if;
  perform pg_advisory_xact_lock(hashtext(norm_nome(m->>'unidade')||(m->>'ano')||(m->>'trimestre')));
  select id, numero, ano_parecer into v_id, v_num, v_ap from pareceres where norm_nome(unidade)=norm_nome(m->>'unidade') and ano=(m->>'ano')::int and trimestre=(m->>'trimestre')::int limit 1;
  if v_id is not null and (ltrim(v_num,'0') is distinct from ltrim(m->>'numero','0') or v_ap is distinct from nullif(m->>'ano_parecer','')::int) then
    return jsonb_build_object('rejeitado', format('%s, %sº tri/%s: já está no banco o Parecer Técnico CTAI %s/%s, e este arquivo é o %s/%s. Confira qual vale; para trocar, remova o que está no banco.', m->>'unidade', m->>'trimestre', m->>'ano', v_num, v_ap, m->>'numero', m->>'ano_parecer')); end if;
  if v_id is null then insert into pareceres(setor_id,unidade,ano,trimestre) values (v_setor,m->>'unidade',(m->>'ano')::int,(m->>'trimestre')::int) returning id into v_id; v_novo := true;
  else delete from parecer_texto where parecer_id=v_id; delete from parecer_apontamentos where parecer_id=v_id; delete from parecer_notas where parecer_id=v_id; end if;
  update pareceres set numero=m->>'numero', ano_parecer=nullif(m->>'ano_parecer','')::int, unidade=m->>'unidade', tipo_unidade=m->>'tipo_unidade', oss=m->>'oss', contrato=m->>'contrato',
    sei_documento=m->>'sei_documento', sei_documento_numero=m->>'sei_documento_numero', sei_processo=m->>'sei_processo',
    confere=coalesce((p->>'confere')::boolean,false), problemas=nullif(array_to_string(array(select jsonb_array_elements_text(coalesce(p->'problemas','[]'))),E'\n'),''),
    sem_desconto=coalesce((p->>'sem_desconto')::boolean,false), origem=case when p->>'origem'='pdf' then 'pdf' else 'docx' end,
    desc_producao=coalesce((t->>'producao')::numeric,0), desc_qualidade=coalesce((t->>'qualidade')::numeric,0), desc_total=coalesce((t->>'total')::numeric,0),
    arquivo=p->>'arquivo', resultados=coalesce(p->'resultados','[]'), pdf_path=coalesce(p->>'pdf_path',pdf_path), pdf_hash=coalesce(p->>'pdf_hash',pdf_hash), importado_por=auth.uid(), importado_em=now() where id=v_id;
  insert into parecer_texto(parecer_id,pagina,texto) select v_id,e.o::int,e.t from jsonb_array_elements_text(coalesce(p->'paginas_texto','[]')) with ordinality e(t,o);
  insert into parecer_apontamentos(parecer_id,tabela,tipo,indicador,periodo,pct_desconto,valor)
    select v_id,x.tabela,x.tipo,coalesce(x.indicador,'(indicador não identificado)'),x.periodo,x.pct_desconto,coalesce(x.valor,0) from jsonb_to_recordset(coalesce(p->'apontamentos','[]')) as x(tabela text,tipo text,indicador text,periodo text,pct_desconto numeric,valor numeric);
  insert into parecer_notas(parecer_id,tipo,texto) select v_id,x.tipo,x.texto from jsonb_to_recordset(coalesce(p->'notas','[]')) as x(tipo text,texto text) where x.texto is not null;
  insert into atividades(usuario_id,setor_id,acao,detalhe) values (auth.uid(),v_setor,case when v_novo then 'Importou parecer' else 'Substituiu parecer' end,jsonb_build_object('parecer',(m->>'numero')||'/'||(m->>'ano_parecer'),'unidade',m->>'unidade'));
  return jsonb_build_object('id',v_id,'novo',v_novo);
end $$;
revoke execute on function public.salvar_desconto(jsonb,jsonb), public.guardar_parecer(jsonb) from public, anon;
grant execute on function public.salvar_desconto(jsonb,jsonb), public.guardar_parecer(jsonb) to authenticated;
