import json,re
src=open('/home/claude/t/e2e.py').read(); exec(src[:src.index("def abrir(")])
IA=[]
CARDS={'cards':[{'tag':'Financeiro','setor':'SFCG','titulo':'Valor do contrato diverge','evidencia':'R$ 10.000,00','explicacao':'O contrato diz 10 mil e o aditivo 12 mil.','sugestao':'Confirme no aditivo.','doc_origem':'contrato.txt','verificar':True},{'tag':'Redação','setor':'GGPCG','titulo':'Nome trocado','evidencia':'UPA Exemplo','explicacao':'Nome da unidade diferente.','sugestao':'Corrija.','doc_origem':'aditivo.txt','verificar':True}]}
def rota2(r):
    if 'api.deepseek.com' in r.request.url:
        if r.request.method=='OPTIONS': return r.fulfill(status=200,headers={'access-control-allow-origin':'*','access-control-allow-headers':'*'})
        b=json.loads(r.request.post_data); IA.append((r.request.headers.get('authorization'),b['messages'][0]['content']))
        js='response_format' in b
        return r.fulfill(status=200,headers={'access-control-allow-origin':'*'},content_type='application/json',body=json.dumps({'choices':[{'message':{'content':json.dumps(CARDS) if js else 'A vigência é de 12 meses, conforme contrato.txt.'}}]}))
    return rota(r)
def abrir(b,email,w=1360,h=900,senha='12345678'):
    c=b.new_context(viewport={'width':w,'height':h},service_workers='block'); g=c.new_page(); c.route(re.compile(r'^https://'),rota2)
    g.on('pageerror',lambda e:errs.append(email+': '+str(e))); g.dial=[]
    g.on('dialog',lambda d:(g.dial.append(d.message),d.accept()))
    g.on('console',lambda m: errs.append('console '+m.text) if m.type=='error' and 'net::ERR_FAILED' not in m.text else None)
    g.goto('http://localhost:8088/'); g.fill('#login-usuario',email); g.fill('#login-senha',senha); g.click('#btn-entrar'); return g
api=lambda g,r,b=None:g.evaluate('([r,b])=>api(r,b)',[r,b or {}])
S=lambda g,n:g.screenshot(path='/home/claude/t/s_%s.png'%n)
def bar(g,cx,n): 
    r=api(g,'processos/contagens')['contagens'][cx]; T(r==n,'%s=%s esperado %s'%(cx,r,n))
with sync_playwright() as p:
    b=p.chromium.launch()
    g=abrir(b,'admin@t',senha='errada'); g.wait_for_selector('#login-error:not(.hidden)'); T('incorretos' in g.inner_text('#login-error'),'senha errada'); S(g,'login')
    g.click('#btn-modo'); T(g.is_visible('#login-nome'),'pedir acesso'); g.fill('#login-nome','Novo Colega'); g.fill('#login-usuario','novo@t'); g.fill('#login-senha','12345678'); S(g,'pedir'); g.click('#btn-entrar'); g.wait_for_timeout(500); T('Pedido enviado' in g.inner_text('#login-error'),g.inner_text('#login-error')); errs.clear()
    g=abrir(b,'admin@t'); g.wait_for_selector('text=Painel Geral —'); T('Teste' not in '' and g.is_visible('#nav-admin'),'menu admin'); g.wait_for_timeout(400); S(g,'vazio')
    # chave de IA pela Gestao
    g.click('#nav-admin'); f=g.frame_locator('#quadro-admin'); f.locator('text=Caixas da equipe').first.wait_for(); f.locator('[data-aba=usuarios]').click(); f.locator('button:has-text("Nova chave")').click(); f.locator('#fk-rotulo').fill('DeepSeek geral'); f.locator('#fk-chave').fill('sk-teste-abcd1234'); f.locator('#fk-salvar').click(); f.locator('text=••••1234').wait_for(); S(g,'usuarios')
    T(f.locator('text=Fora Teste').count()==1,'lista usuarios')
    f.locator('tr',has_text='Fora Teste').locator('text=Liberar').click(); g.wait_for_timeout(200); S(g,'liberar'); f.locator('#fu-gerencia').fill('CTAI'); f.locator('#fu-salvar').click(); f.locator('text=salvas').wait_for()
    g.reload(); g.wait_for_selector('text=Painel Geral —'); g.wait_for_timeout(600); T('Ativ' in g.inner_text('.ai-status') or 'IA' in g.inner_text('.ai-status'),''); print('IA:',g.inner_text('.ai-status'))
    # importar processo
    g.click('#nav-novo'); g.fill('#np-sei','2300000123.000045/2026-11'); g.fill('#np-titulo','1º Termo Aditivo'); g.fill('#np-unidade','UPA Exemplo'); g.fill('#np-oss','OSS Exemplo A'); g.click('#btn-criar-processo'); g.wait_for_selector('text=Adicionar arquivos'); pid=g.evaluate('processoAtual.id'); bar(g,'andamento',1); bar(g,'entrada',0)
    g.click('text=Adicionar arquivos'); g.set_input_files('#file-up',[{'name':'contrato.txt','mimeType':'text/plain','buffer':('Contrato de Gestão nº 001/2022. Valor mensal R$ 10.000,00 (dez mil reais). Vigência de 12 meses. CPF do representante 123.456.789-09. '*3).encode()},{'name':'aditivo.txt','mimeType':'text/plain','buffer':('Primeiro termo aditivo. Valor mensal R$ 12.000,00 (dez mil reais). UPA Exemplo.\x00 '*3).encode()}])
    g.wait_for_selector('text=Valor do contrato diverge',timeout=40000); g.wait_for_timeout(800); g.screenshot(path='/home/claude/t/s_checagem.png',full_page=True); g.evaluate("document.getElementById('content').scrollTop=500"); S(g,'checagem2')
    T(len(IA)==1 and IA[0][0]=='Bearer sk-teste-abcd1234','chave entregue'); T('123.456.789-09' not in IA[0][1],'cpf mascarado'); T('ainda não está ligado' in g.inner_text('#content') ,'gaocg avisado')
    ds=api(g,'documentos/listar',{'processo_id':pid})['documentos']; T(len(ds)==2 and ds[0]['nome_arquivo']=='contrato.txt' and ds[0]['adicionado_por']=='admin@t',ds)
    a=api(g,'auditorias/listar',{'processo_id':pid})['auditorias']; T(len(a)==1 and a[0]['qtd_achados']>=2 and isinstance(a[0]['achados_json'],str),a and a[0]['qtd_achados']); nach=a[0]['qtd_achados']
    # pergunta ao processo
    g.fill('#chat-input','Qual é a vigência?'); g.click('#btn-perguntar'); g.wait_for_selector('text=A vigência é de 12 meses',timeout=20000); g.wait_for_timeout(900); c=api(g,'consultas/listar',{'processo_id':pid})['consultas']; T(len(c)==1 and c[0]['usuario']=='admin@t',c)
    # nota
    T(api(g,'notas/salvar',{'processo_id':pid,'referencia':'x','nota':'um'})['ok'] and api(g,'notas/salvar',{'processo_id':pid,'referencia':'x','nota':'dois'})['ok'],'nota'); T([n['nota'] for n in api(g,'notas/listar',{'processo_id':pid})['notas']]==['dois'],'nota atualiza')
    # achado incoerente com senha
    cid=g.evaluate("Object.keys(memoriaCards).find(k=>memoriaCards[k].titulo==='Nome trocado')"); g.evaluate('abrirModalIncoerente(%s)'%json.dumps(cid)); g.fill('#inc-justificativa','A unidade tem dois nomes oficiais.'); g.fill('#inc-senha','errada'); g.click('#inc-gravar'); g.wait_for_timeout(600); T('não confere' in g.inner_text('#inc-erro'),g.inner_text('#inc-erro')); g.fill('#inc-senha','12345678'); g.click('#inc-gravar'); g.wait_for_timeout(900); T(g.locator('text=Nome trocado').count()==0 or 'Nome trocado' not in g.inner_text('#content'),'some da tela'); T(g.evaluate('sb.auth.getSession().then(r=>r.data.session.user.email)')=='admin@t','sessão intacta'); errs[:]=[e for e in errs if '400' not in e]
    # segunda pessoa
    h=abrir(b,'ana@t'); h.wait_for_selector('text=Painel Geral —'); h.wait_for_timeout(500); T(not h.is_visible('#nav-admin'),'ana sem adm'); bar(h,'entrada',0)
    T(not api(h,'processos/atualizar-status',{'id':pid,'status':'Concluído'})['ok'],'ana não mexe'); T(not api(h,'processos/remover',{'id':pid})['ok'],'ana não remove'); T(not api(h,'processos/encaminhar',{'processo_id':pid,'para':'ana@t'})['ok'],'ana não puxa pra si')
    for q in ["sb.from('processos').update({responsavel_id:usuarioAtual.id}).eq('id',%d).select()"%pid,"sb.from('chaves_ia').select('*')","sb.from('atividades').insert({usuario_id:usuarioAtual.id,acao:'FALSO'}).select()","sb.from('atividades').delete().gt('id',0).select()","sb.from('medidas_leitura').select()","sb.rpc('registrar',{p_acao:'FALSO'})","sb.from('achado_consultas').update({resposta:'x'}).gt('id',0).select()"]:
        x=h.evaluate("async()=>{const r=await %s;return [!!r.error,(r.data||[]).length]}"%q); T(x[0] or x[1]==0,'segurança '+q+str(x))
    T(not api(h,'adm/painel')['ok'] and not h.evaluate("pPedir('adm/log',{})")['ok'],'gestão fechada'); errs[:]=[e for e in errs if 'console' not in e]
    # encaminhar achado
    g.evaluate("modalEncaminharAchado('Financeiro: Valor')"); g.wait_for_selector('#enc-ach-destinatario'); g.select_option('#enc-ach-destinatario','ana@t'); g.fill('#enc-ach-mensagem','Qual vale?'); g.evaluate('confirmarEncaminharAchado()'); g.wait_for_timeout(500)
    T(api(h,'achados/contar-pendentes')['pendentes']==1,'pendente'); T(not api(g,'achados/responder',{'id':1,'resposta':'eu mesmo'})['ok'],'só destinatário responde')
    h.evaluate("showView('dashboard','perguntas')"); h.wait_for_selector('text=Qual vale?'); S(h,'perguntas'); h.fill('#resp-caixa-1','Vale o aditivo.'); h.click('text=Responder'); h.wait_for_timeout(600); T(api(g,'achados/meus')['enviadas'][0]['resposta']=='Vale o aditivo.','resposta chegou')
    # encaminhar processo
    g.click('text=Encaminhar >> nth=0') if False else g.evaluate('modalEncaminhar()'); g.wait_for_selector('#enc-destinatario'); g.select_option('#enc-destinatario','ana@t'); g.fill('#enc-observacao','Revisar'); g.evaluate('confirmarEncaminhar()'); g.wait_for_selector('text=Terminar Acompanhamento'); S(g,'encaminhados'); T('Ana Teste' in g.inner_text('#content'),'nome no cartão'); bar(g,'encaminhados',1); bar(g,'andamento',0); bar(h,'andamento',1)
    h.evaluate('abrirProcesso("%d")'%pid); h.wait_for_selector('text=Devolver'); h.wait_for_timeout(700); T(api(g,'tramitacoes/listar',{'processo_id':pid})['tramitacoes'][0]['lido_em']!='','visto'); T('Nome trocado' not in h.inner_text('#content'),'incoerente some para todos'); S(h,'processo_ana')
    T(not api(h,'processos/encaminhar',{'processo_id':pid,'para':'ninguem@t'})['ok'],'destinatário inválido'); h.evaluate('devolverProcesso()'); h.wait_for_timeout(900); bar(g,'andamento',1); T('Cleuton' in h.dial[-1] or 'Devolver' in h.dial[-1],h.dial)
    # revisão final e conclusão
    g.evaluate('abrirProcesso("%d")'%pid); g.wait_for_selector('#editor-final',state='attached'); g.evaluate("document.getElementById('editor-final').value='Parecer final de teste.'"); g.evaluate('finalizarProcesso()'); g.wait_for_selector('text=Buscar por',timeout=5000) if False else g.wait_for_selector('#busca-finalizados'); T('1º Termo Aditivo' in g.inner_text('#content'),'concluídos'); T(api(g,'processos/obter',{'id':pid})['processo']['documento_final']=='Parecer final de teste.','texto final'); T(api(g,'processos/alertas')['alertas'][0]['tipo']=='sem_assinatura','alerta azul'); bar(g,'concluidos',1)
    g.evaluate('abrirRegistroConcluido(%d)'%pid); g.wait_for_timeout(900); T('Valor do contrato diverge' in g.inner_text('#content'),'histórico com texto'); g.screenshot(path='/home/claude/t/s_concluido.png')
    # mensageiro
    g.click('#nav-mensageiro'); g.wait_for_selector('#msg-lista-contatos >> text=Ana Teste'); g.click('#msg-lista-contatos >> text=Ana Teste'); g.wait_for_timeout(300); g.fill('#msg-input','Oi, Ana <b>'); g.press('#msg-input','Enter'); g.wait_for_timeout(600); T('Oi, Ana <b>' in g.inner_text('#msg-historico'),'mensagem'); S(g,'mensageiro')
    adm=g.evaluate('usuarioAtual.id'); T([m['texto'] for m in api(h,'mensagens/listar',{'conversa_id':'dm:'+adm})['mensagens']]==['Oi, Ana <b>'],'ana recebe'); k=abrir(b,'fora@t'); k.wait_for_selector('text=Painel Geral —'); T(k.evaluate("sb.from('mensagens').select().then(r=>r.data.length)")==0,'terceiro não lê'); T(api(k,'mensagens/enviar',{'conversa_id':'grupo:2','texto':'Oi grupo'})['ok'] and len(api(h,'mensagens/listar',{'conversa_id':'grupo:2'})['mensagens'])==1,'grupo')
    # meu trabalho
    r=api(h,'relatos/salvar',{'tipo':'fixo','pergunta_id':'f1','pergunta':'P','atividade':'','texto':'Ligo para 81 99999-1234 e mando para a@b.com'}); T(r['ok'] and r['primeiro'] and r['dados_trocados']==2,r); r=api(h,'relatos/salvar',{'tipo':'fixo','pergunta_id':'f1','pergunta':'P','texto':'Outro texto'}); T(r['atualizado'] and r['total']==1,r); T(api(h,'relatos/confirmar',{'nome':'Ana Teste','setor':'CTAI','funcao':''})['ok'],'confirma'); h.evaluate("showView('relato')"); h.wait_for_timeout(700); S(h,'relato'); T('null' not in h.inner_text('#content') and 'undefined' not in h.inner_text('#content'),'relato texto'); T(k.evaluate("sb.from('relatos').select().then(r=>r.data.length)")==0,'relato alheio')
    g.evaluate('_enviarMedidas()'); g.wait_for_timeout(500)
    w=g.context.new_page(); w.on('pageerror',lambda e:errs.append('gestao '+str(e))); w.on('dialog',lambda d:d.accept()); w.goto('http://localhost:8088/gestao/'); w.wait_for_selector('text=Caixas da equipe'); w.wait_for_timeout(300); w.screenshot(path='/home/claude/t/s_g_hoje.png',full_page=True)
    for aba,txt in [('processos','2300000123'),('achados','Valor do contrato diverge'),('incoerentes','dois nomes oficiais'),('registro','Encaminhou processo'),('leitura','Onde o tempo vai'),('relatos','Por gerência'),('banco','Tamanho do banco'),('usuarios','Ana Teste')]:
        w.click('[data-aba=%s]'%aba); w.wait_for_timeout(900); t=w.inner_text('#conteudo'); T(txt in t and 'undefined' not in t and 'NaN' not in t,'gestão '+aba+': '+t[:300]); w.screenshot(path='/home/claude/t/s_g_%s.png'%aba,full_page=True)
    w.click('[data-aba=relatos]'); w.click('text=Ver respostas'); w.wait_for_selector('text=Outro texto'); w.click('[data-aba=incoerentes]'); w.click('button:has-text("Reabrir")'); w.wait_for_selector('.etq:has-text("Reaberto")')
    w.click('[data-aba=registro]'); w.wait_for_timeout(700); ac=[e['acao'] for e in w.evaluate("api('adm/log',{limite:1000})")['eventos']]; print(sorted(set(ac)))
    for x in ['ENTROU','CRIOU_PROCESSO','IMPORTOU_DOCUMENTO','RODOU_CHECAGEM','PERGUNTOU_AO_PROCESSO','CRIOU_ANOTACAO','MARCOU_ACHADO_INCOERENTE','ENCAMINHOU_ACHADO','RESPONDEU_ACHADO','ENCAMINHOU_PROCESSO','DEVOLVEU_PROCESSO','FINALIZOU_PROCESSO','GESTAO_ALTEROU_USUARIO','GESTAO_SALVOU_CHAVE_IA','REABRIU_ACHADO','ABRIU_PROCESSO']: T(x in ac,'registro '+x)
    r=w.evaluate("api('adm/usuarios-salvar',{id_usuario:SESSAO.eu.id,nome_usuario:'X',gerencia_usuario:'GGPCG',perfil_usuario:'analista',apps_usuario:'analista',ativo_usuario:true})"); T(not r['ok'] and 'próprio' in r['erro'],r)
    # PDF de verdade e comparação com contratos do acervo
    import subprocess; subprocess.run(['psql','-h','/tmp','-p','5544','-U','postgres','-d','a','-qc',"insert into documentos(titulo,data_documento) values('Contrato 001/2022 UPA Exemplo','2022-01-02'); insert into documento_texto(documento_id,pagina,texto) values(1,1,'Valor de R$ 9.999,00 em 02/01/2022'); create policy if_t on documentos for select using(true); create policy if_t on documento_texto for select using(true)"])
    n=api(g,'normas/buscar-por-unidade',{'unidade':'UPA Exemplo'}); T(n.get('encontrado') and n['arquivos'][0]['valores'][0]['valor']=='R$ 9.999,00',n); T(api(g,'normas/buscar-por-unidade',{'unidade':'Hospital Outro'})['encontrado']==False,'outra unidade')
    p2=api(g,'processos/criar',{'numero_sei':'','titulo':'Com PDF','unidade':'UPA Exemplo'})['processo']['id']; g.evaluate('abrirProcesso("%d")'%p2); g.wait_for_selector('text=Adicionar arquivos'); g.click('text=Adicionar arquivos'); g.set_input_files('#file-up','/home/claude/t/rel1.pdf'); g.wait_for_function("window.achadosAtuais && document.getElementById('content').innerText.includes('Pronto')",timeout=60000); g.wait_for_timeout(500)
    bl=api(g,'conteudo/listar',{'processo_id':p2})['blocos']; T(len(bl)==1 and 'EXEMPLO' in bl[0]['conteudo'],'pdf lido'); T('1 arquivo encontrado' in g.inner_text('#content'),'acervo na checagem'); T(api(g,'processos/remover',{'id':p2})['ok'],'')
    # remover em cascata; sem trava de registro
    T(api(g,'processos/remover',{'id':pid})['ok'] and not api(g,'processos/listar')['processos'],'remove'); T(g.evaluate("sb.from('processo_documentos').select().then(r=>r.data.length)")==0,'cascata')
    g.evaluate("showView('config')"); g.wait_for_timeout(300); S(g,'config')
    m=abrir(b,'ana@t',390,800); m.wait_for_selector('text=Painel Geral —'); m.wait_for_timeout(500); S(m,'cel1'); m.click('#btn-menu'); m.wait_for_timeout(400); S(m,'cel2'); m.click('#nav-novo'); m.wait_for_timeout(400); T(not m.is_visible('#sidebar'),'menu fecha'); S(m,'cel3')
    g.click('text=Sair >> nth=-1'); g.wait_for_selector('#btn-entrar'); g.wait_for_timeout(400); T(g.is_visible('#btn-entrar'),'sair')
    b.close()
print(ok,'ok',bad,'falhas'); print('erros:',errs)
