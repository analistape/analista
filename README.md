# Analista

App único (Analista + CTAI + Descontos) sobre banco Supabase "Analista HUB SP".

- `index.html`, `app.js`, `style.css` — o app (sem build; abre direto no navegador / GitHub Pages).
- `lib/leitor.js` — leitor dos Pareceres Técnicos da CTAI em PDF (conferência de contas).
- `test/` — `node test/leitor.test.js <pasta de PDFs>` e `node test/ui.test.js <pasta de PDFs>` (precisa de playwright e pdfjs-dist).

Segurança: a chave do Supabase no `app.js` é pública por desenho; os dados são protegidos pela segurança por linha (RLS) do banco.
