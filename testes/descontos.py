import json,sys,re
from playwright.sync_api import sync_playwright
N='/home/claude/t/node_modules/'
CDN={'jspdf.umd.min.js':N+'jspdf/dist/jspdf.umd.min.js','jspdf.plugin.autotable.min.js':N+'jspdf-autotable/dist/jspdf.plugin.autotable.min.js','pdf.min.js':N+'pdfjs-dist/build/pdf.min.js','pdf.worker.min.js':N+'pdfjs-dist/build/pdf.worker.min.js','mammoth.browser.min.js':N+'mammoth/mammoth.browser.min.js','jszip.min.js':N+'jszip/dist/jszip.min.js','supabase.min.js':N+'@supabase/supabase-js/dist/umd/supabase.js','tabler-icons.min.css':N+'@tabler/icons-webfont/dist/tabler-icons.min.css'}
ok=bad=0; errs=[]
def T(c,m):
    global ok,bad
    if c: ok+=1
    else: bad+=1; print('FALHOU:',m)
def rota(r):
    u=r.request.url; k=u.split('/')[-1].split('?')[0]
    if 'supabase.co' in u:
        q=r.request; h=dict(q.headers)
        if q.method=='OPTIONS': return r.fulfill(status=200,headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'})
        x=r.fetch(url=re.sub(r'https://[^/]+','http://localhost:8088',u)); hh=dict(x.headers); hh['access-control-allow-origin']='*'; hh['access-control-expose-headers']='*'; return r.fulfill(response=x,headers=hh)
    if k in CDN: return r.fulfill(path=CDN[k])
    if 'fonts/tabler' in u: return r.fulfill(path=N+'@tabler/icons-webfont/dist/fonts/'+k)
    return r.abort()
def abrir(b,email,w=1360,h=900):
    c=b.new_context(viewport={'width':w,'height':h},service_workers='block'); g=c.new_page(); g.route(re.compile(r'^https://'),rota)
    g.on('pageerror',lambda e:errs.append(str(e))); g.on('dialog',lambda d:d.accept())
    g.goto('http://localhost:8088/'); g.fill('#login-usuario',email); g.fill('#login-senha','12345678'); g.click('#btn-entrar')
    if email!='fora@t': g.wait_for_selector('#app:not(.hidden)'); g.wait_for_timeout(700); g.evaluate("showView('descontos')")
    return g
api=lambda g,r,b=None:g.evaluate('([r,b])=>api(r,b)',[r,b or {}])
U=[('UPA EXEMPLO NORTE','UPA','OSS Exemplo A'),('HOSPITAL EXEMPLO CENTRAL','HOSPITAL','OSS Exemplo B'),('UPAE EXEMPLO SUL','UPAE','OSS Exemplo A')]
def par(u,t,num,err=False):
    n,tp,o=U[u]; ap=[{'tabela':'01','tipo':'producao','indicador':'Atendimento de urgência','periodo':'trimestre','pct_desconto':5,'valor':12000.5*(u+1)+t}] if (u+t)%2 else []
    ap+=[{'tabela':'02','tipo':'qualidade','indicador':'Escala Médica','periodo':m,'pct_desconto':2,'valor':3254.79*(u+1)} for m in ('janeiro','fevereiro')]
    if t==4 and u==2: ap=[]
    p=sum(a['valor'] for a in ap if a['tipo']=='producao'); q=sum(a['valor'] for a in ap if a['tipo']=='qualidade')
    return {'meta':{'numero':str(num),'ano_parecer':'2025','ano':'2025','trimestre':str(t),'unidade':n,'tipo_unidade':tp,'oss':o,'contrato':'00%d/2022'%(u+1),'sei_documento':'9000%d'%num,'sei_documento_numero':str(num),'sei_processo':'2300000000.0000%02d/2025-10'%num},
     'resultados':[],'apontamentos':ap,'notas':[{'tipo':'errata','texto':'ERRATA: no Parecer nº 012/2025 do 1º trimestre onde se lê'}] if err else [],'totais':{'producao':p,'qualidade':q,'total':p+q},'confere':num!=12,'problemas':['Produção: soma difere'] if num==12 else [],'sem_desconto':not ap,'origem':'pdf','paginas_texto':['pagina um','pagina dois'],'arquivo':'p%d.pdf'%num,'texto_md':'x','pdf_base64':__import__('base64').b64encode(('%%PDF-%06d'%num).encode()).decode()}
with sync_playwright() as p:
    b=p.chromium.launch()
    g=abrir(b,'fora@t'); g.wait_for_selector('text=precisa liberar o seu acesso'); T(True,''); 
    r=api(g,'historico/listar'); T(not r['ok'] or r['pareceres']==[],'usuário não liberado não vê nada'); r=api(g,'descontos/salvar',{'registro':{'unidade':'X','ano':2025,'trimestre':1},'itens':[]}); T(not r['ok'],'não liberado não grava')
    g=abrir(b,'admin@t'); g.wait_for_selector('#dpan-corpo'); T('Ainda não há pareceres' in g.inner_text('#content'),'vazio')
    lst=[par(u,t,10+u*4+t,err=(u==0 and t==3)) for u in range(3) for t in (1,2,3,4) if not (u==1 and t==3)]
    tot=round(sum(x['totais']['total'] for x in lst),2)
    r=api(g,'historico/importar',{'pareceres':lst}); T(r.get('novos')==11 and not r['rejeitados'],r)
    r=api(g,'historico/importar',{'pareceres':[lst[0]]}); T(r.get('substituidos')==1 and r['novos']==0,r)
    o=par(0,1,99); r=api(g,'historico/importar',{'pareceres':[o]}); T(r['ok'] and len(r['rejeitados'])==1 and '11/2025' in r['rejeitados'][0],r)
    l=api(g,'historico/listar'); T(len(l['pareceres'])==11 and abs(sum(x['desc_total'] for x in l['pareceres'])-tot)<.01,'total'); T(len(l['erratas'])==1,'errata')
    a=api(g,'historico/achados',{'ano':'2025'}); T(abs(sum(x['valor'] for x in a['achados'])-tot)<.01 and a['pareceres_no_ano']==11,'soma achados'); T(api(g,'historico/achados',{'ano':'2024'})['achados']==[],'ano vazio')
    d=api(g,'historico/obter',{'id':l['pareceres'][0]['id']}); T(len(d['apontamentos'])==3 and d['parecer']['importado_por']=='Cleuton Vieira',d)
    g.reload(); g.wait_for_selector('#app:not(.hidden)'); g.wait_for_timeout(700); g.evaluate("showView('descontos')")
    g.wait_for_selector('#dpan-corpo'); g.wait_for_timeout(500); g.screenshot(path='1_painel.png'); 
    g.click('text=Achados (descontos)'); g.wait_for_timeout(700); g.screenshot(path='2_achados.png'); T('Escala Médica' in g.inner_text('#content'),'achados tela')
    g.click('text=Visão geral'); g.wait_for_timeout(300); T('Indicadores que mais geraram' in g.inner_text('#content'),'indicadores')
    det=lambda: g.inner_text('#dpan-det')
    fmt=lambda v:('%.2f'%v).replace('.',',')
    def soma(f): return round(sum(a['valor'] for x in lst for a in x['apontamentos'] if f(x,a)),2)
    def tem(v): return re.sub(r'\D','','%.2f'%v) in re.sub(r'\D','',det().split('apontado')[0].split('R$')[-1])
    T(g.locator('.dpan-filtros select').count()==5,'5 filtros')
    g.locator('.dpan-cl',has_text='Escala Médica').first.click(); T(tem(soma(lambda x,a:a['indicador']=='Escala Médica')),'indicador '+det()[:200]); g.wait_for_timeout(200); g.screenshot(path='d1.png')
    g.locator('#dpan-det .dpan-cl',has_text='UPA EXEMPLO NORTE').first.click(); T(tem(soma(lambda x,a:a['indicador']=='Escala Médica' and 'NORTE' in x['meta']['unidade'])),'aprofundou'); T('Processo SEI 23' in det(),'SEI')
    g.click('#dpan-det >> text=Voltar'); g.keyboard.press('Escape'); T(g.locator('#dpan-det').count()==0,'esc fecha')
    g.locator('.dpan-cel').first.click(); T(g.locator('#dpan-det').count()==1,'celula abre'); g.click('#dpan-det >> text=Fechar')
    F=g.locator('.dpan-filtros select'); F.nth(0).select_option('OSS Exemplo A'); g.wait_for_timeout(150)
    v=soma(lambda x,a:x['meta']['oss']=='OSS Exemplo A'); T(fmt(v) in g.inner_text('#content').replace('.',''),'filtro oss'); T('HOSPITAL EXEMPLO CENTRAL' not in g.locator('.dpan-filtros select').nth(1).inner_text(),'unidades da OSS')
    g.locator('.dpan-filtros select').nth(1).select_option('UPAE EXEMPLO SUL'); g.locator('.dpan-filtros select').nth(3).select_option('1'); g.wait_for_timeout(150); v=soma(lambda x,a:'SUL' in x['meta']['unidade'] and x['meta']['trimestre']=='1'); T(fmt(v) in g.inner_text('#content').replace('.',''),'unidade+tri'); T('Todas as unidades que aparecem' in g.inner_text('#content'),'cobertura ignora o filtro de trimestre')
    g.screenshot(path='d2.png',full_page=False); g.locator('.dpan-filtros select').nth(0).select_option('OSS Exemplo B'); g.wait_for_timeout(150); T(g.evaluate('DPAN.f.unid')=='','limpa unidade incompatível'); 
    g.locator('.dpan-filtros select').nth(3).select_option('3'); g.wait_for_timeout(150); T('Nenhum parecer lido com esses filtros' in g.inner_text('#content'),'vazio com filtro')
    g.click('text=Limpar filtros'); g.wait_for_timeout(150); g.locator('.dpan-filtros select').nth(4).select_option('producao'); g.wait_for_timeout(150); T(fmt(soma(lambda x,a:a['tipo']=='producao')) in g.inner_text('#content').replace('.',''),'natureza'); g.click('text=Limpar filtros')
    g.locator('.dpan-cl',has_text='UPAE EXEMPLO SUL').first.click(); g.click('text=Filtrar o painel por isto'); g.wait_for_timeout(200); T(g.evaluate('DPAN.f.unid')=='UPAE EXEMPLO SUL','filtrar pelo detalhe'); g.click('text=Limpar filtros'); g.click('text=Todos os anos'); g.wait_for_timeout(500); g.locator('.dpan-cl',has_text='2025').first.click(); T(tem(tot),'ano'); g.keyboard.press('Escape'); g.locator('button.btn',has_text=re.compile('^2025$')).click(); g.wait_for_timeout(500); g.screenshot(path='d0.png',full_page=False); g.evaluate('delete window.showSaveFilePicker; window.showSaveFilePicker=undefined')
    g.click('text=Gerar relatório'); g.wait_for_timeout(300); g.screenshot(path='r0.png')
    with g.expect_download() as dl: g.click('text=Salvar PDF')
    dl.value.save_as('rel1.pdf'); print('arquivo:',dl.value.suggested_filename); g.wait_for_timeout(200); T('downloads' in g.inner_text('#rel-st'),'status'); g.click('text=Imprimir >> nth=-1'); g.wait_for_timeout(5600); print('impressão:',g.inner_text('#rel-st')); g.keyboard.press('Escape'); T(g.locator('#rel-cx').count()==0,'fecha relatorio')
    g.locator('.dpan-cl',has_text='Escala Médica').first.click(); g.locator('#dpan-det >> text=Gerar relatório').click(); T(g.locator('.rel-op').count()==2,'opções do detalhe')
    with g.expect_download() as dl: g.click('text=Salvar PDF')
    dl.value.save_as('rel2.pdf'); print('arquivo:',dl.value.suggested_filename); g.keyboard.press('Escape'); T(g.locator('#dpan-det').count()==1,'esc fecha só o relatório'); g.keyboard.press('Escape')
    g.evaluate("document.querySelector('.dpan-dica').scrollIntoView()"); g.screenshot(path='d3.png')
    # processo completo
    g.click('text=Registros'); g.click('text=Novo desconto'); g.fill('#f_unidade','UPA EXEMPLO NORTE'); g.fill('#f_ano','2025'); g.select_option('#f_trimestre','1'); g.select_option('#f_tipo','UPA'); g.fill('#f_sei_processo','2300000000.000011/2025-10')
    g.click('text=Trazer do banco'); g.wait_for_timeout(1200); T(g.evaluate('DESC.itens.length')==2 and g.evaluate('DESC.atual.parecer_numero')=='11/2025','trazer do banco')
    g.screenshot(path='3_fluxo.png'); g.click('text=Salvar e continuar'); g.wait_for_timeout(900); T(g.evaluate('DESC.atual.id')>0,'salvou'); g.screenshot(path='4_contrato.png')
    g.select_option('#ff_conferida','sim'); g.click('text=Salvar ficha do contrato'); g.wait_for_timeout(500)
    T([c for c in api(g,'descontos/ficha-obter',{'unidade':'upa exemplo norte'})['campos'] if c['chave']=='ficha_conferida'][0]['valor']=='sim','ficha')
    for i in range(2): g.click('text=Salvar e continuar'); g.wait_for_timeout(700)
    T(g.evaluate('DESC.passo')==3,'passo '+str(g.evaluate('DESC.passo'))); g.select_option('#f_base_legal_conferida','sim'); g.fill('#f_notificacao_envio','2025-11-13'); g.fill('#f_ciencia_data','2025-11-13'); g.wait_for_timeout(1200)
    T('28/11/2025' in g.inner_text('#d_prazos'),'prazo '+g.inner_text('#d_prazos')); g.click('text=Gerar a notificação'); g.wait_for_timeout(300); T('UPA EXEMPLO NORTE' in g.input_value('#d_txt_area'),'notificacao')
    g.click('text=Salvar e continuar'); g.wait_for_timeout(700); g.select_option('#f_defesa','nao'); g.wait_for_timeout(400); g.click('text=Salvar e continuar'); g.wait_for_timeout(900); g.screenshot(path='5_decisao.png'); print('decisões:',g.evaluate('DESC.itens.map(x=>x.decisao)'))
    g.evaluate("DESC.itens[0].decisao='acatado';DESC.itens[0].valor_acatado='2000';DESC._redesenharItens=true;descRecalcular();descMudou()"); g.wait_for_timeout(400)
    g.click('text=Salvar e continuar'); g.wait_for_timeout(700); g.click('text=Gerar a Ata'); g.wait_for_timeout(300); ata=g.input_value('#d_txt_area'); T('16.511,08' in ata,'ata valor: '+ata[-420:]); g.screenshot(path='6_ata.png'); T(g.evaluate('descSalvar()'),'salva de novo'); 
    L=api(g,'descontos/listar')['descontos']; print(L[0]['resumo']); T(len(L)==1 and L[0]['resumo']['a_descontar']==16511.08,'lista')
    i=L[0]['id']; T(len(api(g,'descontos/obter',{'id':i})['eventos'])>3,'eventos')
    # outra pessoa + conflito
    h=abrir(b,'ana@t'); h.wait_for_selector('#dpan-corpo'); T(not h.is_visible('#nav-admin'),'analista sem menu usuarios')
    x=api(h,'descontos/obter',{'id':i}); y=api(h,'descontos/salvar',{'registro':x['desconto'],'itens':x['itens']}); T(y['ok'],y)
    r=api(g,'descontos/salvar',{'registro':g.evaluate('DESC.atual'),'itens':g.evaluate('DESC.itens')}); T(not r['ok'] and 'Outra pessoa' in r['erro'],r)
    r=api(h,'descontos/salvar',{'registro':{'unidade':'Upa Exemplo  Norte','ano':2025,'trimestre':1},'itens':[]}); T(not r['ok'] and 'Já existe' in r['erro'],r)
    T(not api(h,'historico/remover',{'id':l['pareceres'][5]['id']})['ok'],'analista não remove'); T(not api(h,'descontos/parametros-salvar',{'parametros':[{'chave':'dias_defesa','valor':'99','confirmado':'sim'}]})['ok'],'analista não muda parametros')
    r=h.evaluate("async()=>{const r=await sb.from('desconto_parametros').upsert({chave:'dias_defesa',valor:'99'});return !!r.error}"); T(r,'RLS parametros direto')
    r=h.evaluate("async()=>{const r=await sb.from('perfis').update({perfil:'admin'}).eq('id',usuarioAtual.id).select();return (r.data||[]).length}"); T(r==0,'não vira admin')
    pm=api(g,'descontos/parametros')['parametros']; pm=[{**q,'valor':'12'} if q['chave']=='dias_recurso' else q for q in pm]; r=api(g,'descontos/parametros-salvar',{'parametros':pm}); T([q for q in r['parametros'] if q['chave']=='dias_recurso'][0]['valor']=='12',r)
    r=api(g,'descontos/ref-importar',{'linhas':[{'fonte':'CNES-PF','cnes':'1234567','competencia':'2025-0%d'%k,'chave':'medicos','valor':'1.234,5'} for k in (1,2)]+[{'fonte':'x'}],'arquivo':'a.csv'}); T(r.get('novos')==2 and r['ignoradas']==1,r); T(api(g,'descontos/ref-resumo')['resumo'][0]['linhas']==2,'resumo ref')
    T(api(g,'historico/remover',{'id':l['pareceres'][5]['id']}).get('removido'),'admin remove')
    g.evaluate("DESC._sujo=false"); g.click('#nav-historico'); g.wait_for_timeout(600); g.screenshot(path='7_importar.png'); g.click('text=O que já foi guardado'); g.wait_for_timeout(300); g.screenshot(path='8_cobertura.png'); T('sem errata' not in '' ,'')
    m=abrir(b,'admin@t',390,800); m.wait_for_selector('#dpan-corpo'); m.wait_for_timeout(500); m.screenshot(path='10_cel.png'); m.locator('.dpan-cl').first.click(); m.wait_for_timeout(200); m.screenshot(path='11_cel.png')
    b.close()
print(ok,'ok',bad,'falhas'); print('erros de página:',errs)
