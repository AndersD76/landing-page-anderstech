const ADAPTADOR = new URL('./neon-pglite.mjs', import.meta.url).href;
const SESSAO = new URL('./sessao-memoria.mjs', import.meta.url).href;
export async function resolve(especificador, contexto, proximo) {
  if (especificador === '@neondatabase/serverless') return { url: ADAPTADOR, shortCircuit: true };
  if (especificador === 'connect-pg-simple') return { url: SESSAO, shortCircuit: true };
  return proximo(especificador, contexto);
}
