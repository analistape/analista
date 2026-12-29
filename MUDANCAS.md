# Registro de mudanças do Analista

## v27.0 — 29/12/2026 — o Analista sai do Google e passa para o Supabase

Situação: pronto no ramo `clone-supabase`, testado com um banco de teste. Ainda não publicado, e as tabelas ainda não foram criadas no Supabase.

### O que continua igual
As telas e as regras são as mesmas: caixas, checagem, perguntas ao processo, revisão final, encaminhar, mensageiro, Descontos, Pareceres CTAI e Administração. Nenhum dado antigo foi trazido.

### O que mudou por baixo
- O servidor do Google (Code.gs) foi trocado pela pasta `ponte/`, que lê e grava no Supabase e responde às telas no formato de antes.
- `sql/01_descontos.sql` e `sql/02_analista.sql` criam as tabelas e as regras de acesso. Só acrescentam; não apagam dados.
- O registro de atividades é gravado pelo próprio banco. Ninguém altera, apaga ou inventa registro pelo aplicativo.
- A segurança fica no banco, pedido a pedido: só quem está com o processo, quem o importou ou o administrador muda etapa e encaminha; só o destinatário responde a uma pergunta; mensagem individual só é vista pelos dois.

### O que mudou para quem usa
- Entrada com e-mail e senha, no lugar do login curto. Há "Pedir acesso" e "Esqueci a senha". Recarregar a página não pede a senha de novo.
- O administrador não cria mais senha de ninguém: a pessoa pede o acesso e ele libera em Administração > Usuários e IA.
- A Administração abre sem senha de novo, porque a sessão é a mesma.
- Voltou o botão "Devolver" no processo recebido (a função existia, mas nenhum botão a chamava).
- Os cartões mostram o nome das pessoas, e não o e-mail.
- No celular, o menu fica recolhido e abre por um botão.
- Saiu a tela "Meu trabalho" e, com ela, a aba "Mapa real" da Administração (pedido de Cleuton Vieira, 29/12/2026).
- Descontos: filtros por OSS, unidade, tipo, trimestre e natureza; detalhamento ao clicar; relatório em PDF.

### Defeitos herdados que foram corrigidos
- Processo sem unidade ou OSS era gravado como "HRA" e "ISG". Agora fica em branco.
- O histórico de checagens dos concluídos aparecia vazio ("• :"). Agora mostra o achado.
- Pergunta a um colega, resposta e checagem que não eram gravadas passavam em silêncio. Agora há aviso.
- O prazo de defesa não aparecia ao digitar a data da notificação.

### Limpeza do código
- Saíram o passe entre aplicativos, a conversa com o Google, a senha embaralhada no navegador e a biblioteca CryptoJS, que não era usada.
- As versões das bibliotecas ficaram fixas (antes, os ícones usavam "a mais nova").
- Os testes foram guardados em `testes/`.

### O que ainda não está ligado
- Leitura do contrato e das normas direto do Drive (a checagem avisa e segue; ela já procura no acervo do Supabase quando houver documentos nele).
- Cadastro do GAOCG.
- "Enviar a outro sistema" (já vinha desligado).
- Acervo e Raio-X (decisão de 01/12/2026: ficam para depois).

### Ponto de atenção
A chave de IA é entregue ao navegador de quem tem acesso, como já era. Passar as chamadas de IA pelo servidor é uma melhoria futura.
