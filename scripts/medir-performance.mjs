// Mede Core Web Vitals no celular, em laboratório, sem Lighthouse (13/12/2026).
// Uso: node scripts/medir-performance.mjs [base] [rodadas]
//   base    padrão http://127.0.0.1:3995 (servidor local; ver growth/performance.md)
//   rodadas padrão 3 (o resultado é a mediana)
// Playwright (devDependency) com o throttling do perfil móvel do Lighthouse, via CDP:
// CPU 4x mais lenta e rede "4G lento" (150 ms de RTT, 1,6 Mbit/s de descida,
// 750 kbit/s de subida), tela de 375 px. Cada rodada é uma aba nova sem cache.
//   LCP e CLS: PerformanceObserver com buffered (o mesmo dado do web-vitals).
//   TBT: soma do que passa de 50 ms em cada long task até o load + 2 s.
//   INP aproximado: maior duração de evento com interactionId depois de um toque
//   num elemento da página (menu, FAQ, campo), como faria a primeira interação.
// Lighthouse de verdade só roda pelo proxy que tira COOP/CORP (ver performance.md).
import { chromium } from 'playwright';

const BASE = process.argv[2] || 'http://127.0.0.1:3995';
const RODADAS = Number(process.argv[3] || 3);
const PAGINAS = [
  ['/', '#navToggle'],
  ['/contratar', 'select, input'],
  ['/ead/curso/iso-9001-2015-interpretacao', 'details summary, .faq-q, button'],
  ['/blog/auditoria-interna-iso-9001-passo-a-passo', '#navToggle'],
];

const OBSERVADOR = () => {
  window.__m = { lcp: 0, cls: 0, tbt: 0, inp: 0 };
  new PerformanceObserver(l => { for (const e of l.getEntries()) window.__m.lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries()) window.__m.tbt += Math.max(0, e.duration - 50); }).observe({ type: 'longtask', buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.interactionId) window.__m.inp = Math.max(window.__m.inp, e.duration); }).observe({ type: 'event', buffered: true, durationThreshold: 16 });
};

const mediana = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

async function abrirNavegador() {
  try { return await chromium.launch(); } catch { return chromium.launch({ channel: 'msedge' }); }
}

const nav = await abrirNavegador();
const saida = [];
for (const [caminho, alvo] of PAGINAS) {
  const medidas = [];
  for (let i = 0; i < RODADAS; i++) {
    const ctx = await nav.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
      userAgent: 'Mozilla/5.0 (Linux; Android 11; moto g power) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36 medicao-local' });
    const pg = await ctx.newPage();
    const cdp = await ctx.newCDPSession(pg);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    let bytes = 0;
    cdp.on('Network.loadingFinished', e => { bytes += e.encodedDataLength || 0; });
    await pg.addInitScript(OBSERVADOR);
    const t0 = Date.now();
    // 'load' espera iframes de terceiros (o vídeo da HeyGen levava mais de 2 min no
    // 4G lento): espera o DOM e dá até 30 s para o load; o que passar disso conta 30 s.
    await pg.goto(BASE + caminho, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await pg.waitForLoadState('load', { timeout: 30000 }).catch(() => {});
    const load = Date.now() - t0;
    await pg.waitForTimeout(2000);
    // Primeira interação: um toque no elemento indicado, se ele estiver visível.
    const el = pg.locator(alvo).first();
    if (await el.count() && await el.isVisible().catch(() => false)) {
      await el.tap({ timeout: 5000 }).catch(() => {});
      await pg.waitForTimeout(800);
    }
    const m = await pg.evaluate(() => window.__m);
    medidas.push({ ...m, load, kb: bytes / 1024 });
    await ctx.close();
  }
  const r = {
    pagina: caminho,
    lcp_ms: Math.round(mediana(medidas.map(m => m.lcp))),
    cls: Number(mediana(medidas.map(m => m.cls)).toFixed(3)),
    tbt_ms: Math.round(mediana(medidas.map(m => m.tbt))),
    inp_ms: Math.round(mediana(medidas.map(m => m.inp))),
    load_ms: Math.round(mediana(medidas.map(m => m.load))),
    peso_kb: Math.round(mediana(medidas.map(m => m.kb))),
  };
  saida.push(r);
  console.log(JSON.stringify(r));
}
await nav.close();
console.log('\n| Página | LCP | CLS | TBT | INP aprox. | load | peso |\n|---|---|---|---|---|---|---|');
for (const r of saida) console.log(`| ${r.pagina} | ${(r.lcp_ms / 1000).toFixed(2)} s | ${r.cls} | ${r.tbt_ms} ms | ${r.inp_ms} ms | ${(r.load_ms / 1000).toFixed(1)} s | ${r.peso_kb} KB |`);
