// ── connect-pg-simple → sessão em memória (só para teste de integração) ──────
// O servidor guarda a sessão no Postgres com o driver `pg`, que o gancho do
// Neon → PGlite não alcança: sem isto, login e cadastro do EAD respondiam com
// a sessão perdida no teste e a compra do curso não dava para exercitar
// ponta a ponta (12/2026). A loja em memória do express-session basta: o que se
// testa é o fluxo de compra, não a persistência da sessão.
export default function pgSession(session) {
  return class LojaEmMemoria extends session.MemoryStore {
    constructor() { super(); }
  };
}
