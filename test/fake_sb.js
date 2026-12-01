// Banco de mentira (em memória) só para testar a tela no navegador sem internet.
window.__DB__ = { perfis: [{ id: 'u1', nome: 'Cleuton Vieira', email: 'c@x.com', setor_id: 1, perfil: 'admin', menus: [], ativo: true, criado_em: '2026-01-01' }], pareceres: [], parecer_apontamentos: [], analise_descontos: [], erros: [] };
(function () {
  var DB = window.__DB__, seq = 100;
  function q(t) {
    var st = { t: t, f: [], op: 'select', row: null, one: false, conf: null };
    var b = {
      select: function () { return b; }, range: function () { return b; }, order: function () { return b; }, limit: function () { return b; },
      eq: function (c, v) { st.f.push([c, v]); return b; },
      maybeSingle: function () { st.one = 'maybe'; return b; }, single: function () { st.one = 'single'; return b; },
      insert: function (r) { st.op = 'insert'; st.row = r; return b; },
      upsert: function (r, o) { st.op = 'upsert'; st.row = r; st.conf = o.onConflict; return b; },
      update: function (r) { st.op = 'update'; st.row = r; return b; },
      then: function (ok, no) { return Promise.resolve(run()).then(ok, no); }
    };
    function run() {
      var tab = DB[t] = DB[t] || [];
      var m = tab.filter(function (r) { return st.f.every(function (f) { return r[f[0]] === f[1]; }); });
      var out;
      if (st.op === 'insert') { var r = Object.assign({ id: ++seq }, st.row); tab.push(r); out = [r]; }
      else if (st.op === 'upsert') { var ex = tab.filter(function (r) { return r[st.conf] === st.row[st.conf]; })[0]; if (ex) { Object.assign(ex, st.row); out = [ex]; } else { var n = Object.assign({ id: ++seq }, st.row); tab.push(n); out = [n]; } }
      else if (st.op === 'update') { m.forEach(function (r) { Object.assign(r, st.row); }); out = m; }
      else out = m;
      if (st.one) return { data: out[0] || null, error: null };
      return { data: out, error: null };
    }
    return b;
  }
  window.__SB__ = {
    auth: { getSession: function () { return Promise.resolve({ data: { session: { user: { id: 'u1' } } } }); }, onAuthStateChange: function () { }, signOut: function () { return Promise.resolve(); } },
    from: q,
    storage: { from: function () { return { upload: function () { return Promise.resolve({ error: null }); }, remove: function () { return Promise.resolve({}); } }; } },
    rpc: function (n, a) {
      var p = a.p, id = ++seq; DB.pareceres.push({ id: id, numero: p.numero, ano_parecer: +p.ano_parecer, ano: +p.ano, trimestre: +p.trimestre, unidade: p.unidade, tipo_unidade: p.tipo_unidade, oss: p.oss, contrato: p.contrato, sei_documento: p.sei_documento, sei_documento_numero: p.sei_documento_numero, sei_processo: p.sei_processo, confere: p.confere, problemas: p.problemas, sem_desconto: p.sem_desconto, pdf_hash: p.pdf_hash });
      p.apontamentos.forEach(function (x) { DB.parecer_apontamentos.push(Object.assign({ id: ++seq, parecer_id: id }, x)); });
      return Promise.resolve({ data: id, error: null });
    }
  };
})();
