import fs from 'node:fs';
import path from 'node:path';
import { StoryState } from '../src/engine/state.js';
import chatHandler from '../api/chat.js';

const results = [];

async function test(id, name, fn) {
  try {
    await fn();
    results.push({ id, name, ok: true });
  } catch (err) {
    results.push({ id, name, ok: false, error: err?.message || String(err) });
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function mockRes() {
  return {
    code: 0,
    data: null,
    status(c) { this.code = c; return this; },
    json(d) { this.data = d; return this; }
  };
}

const ep01 = JSON.parse(fs.readFileSync('stories/ep01.json', 'utf8'));

await test('T01', 'Deploy Vercel e ausencia de conflito public/index.html', () => {
  const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
  assert(vercel.outputDirectory === '.', 'vercel.json precisa de outputDirectory "."');
  assert(!fs.existsSync('public/index.html'), 'public/index.html nao deve existir');
  const hasAssetsRewrite = (vercel.rewrites || []).some(r => r.source === '/assets/(.*)');
  assert(hasAssetsRewrite, 'vercel.json precisa do rewrite /assets/(.*)');
});

await test('T02', 'Contrato do ep01.json, rotas A/B/C e midias em disco', () => {
  const sceneIds = new Set(ep01.scenes.map(s => s.id));
  for (const sc of ep01.scenes) {
    if (sc.next_scene_id) assert(sceneIds.has(sc.next_scene_id), `next_scene_id invalido: ${sc.next_scene_id}`);
    if (sc.image_key) assert(ep01.assets.images[sc.image_key], `image_key ausente: ${sc.image_key}`);
    if (sc.audio_key) assert(ep01.assets.audio[sc.audio_key], `audio_key ausente: ${sc.audio_key}`);
  }
  for (const [key, urlPath] of Object.entries(ep01.assets.images)) {
    const disk = path.join('public', urlPath.replace(/^\//, ''));
    assert(fs.existsSync(disk), `Imagem ausente em disco (${key}): ${disk}`);
  }
  for (const [key, urlPath] of Object.entries(ep01.assets.audio)) {
    const disk = path.join('public', urlPath.replace(/^\//, ''));
    assert(fs.existsSync(disk), `Audio ausente em disco (${key}): ${disk}`);
  }
  const dec = ep01.scenes.find(s => s.id === 'decisao_pressao');
  assert(dec && dec.options.length === 2 && dec.timeout_option, 'decisao_pressao incompleta');
  const targetEndings = [...dec.options.map(o => o.ending_id), dec.timeout_option.ending_id];
  for (const eid of targetEndings) {
    assert(ep01.endings[eid], `Ending inexistente: ${eid}`);
  }
});

await test('T03', 'Motor StoryState (estado inicial, flags, metricas e reset)', () => {
  const st = new StoryState(ep01);
  assert(st.currentSceneId === 'intro_saguao', 'Cena inicial incorreta');
  assert(st.metrics.confianca === 0 && st.metrics.tensao === 1, 'Metricas iniciais incorretas');
  st.setFlag('achou_codigo_4092', true);
  assert(st.flags.achou_codigo_4092 === true, 'setFlag falhou');
  st.applyEffects({ confianca: -2, tensao: 3 });
  assert(st.metrics.confianca === -2 && st.metrics.tensao === 4, 'applyEffects falhou');
  st.unlockEnding('fogo_cruzado');
  st.resetRun();
  assert(st.metrics.confianca === 0 && st.flags.achou_codigo_4092 === false, 'resetRun nao zerou estado');
  assert(st.endingsUnlocked.has('fogo_cruzado'), 'resetRun apagou endingsUnlocked');
});

await test('T04', 'Quick replies condicionais (com e sem achou_bilhete_secreto)', () => {
  for (const [eid, ending] of Object.entries(ep01.endings)) {
    const condQr = (ending.quick_replies || []).find(q => q.requires_flag === 'achou_bilhete_secreto');
    assert(condQr, `Ending ${eid} sem quick_reply condicional`);
    assert(condQr.text && condQr.fallback_text, `Ending ${eid} sem fallback_text`);
    assert(condQr.text !== condQr.fallback_text, `Ending ${eid} com text igual ao fallback`);
  }
});

await test('T05', 'Backend /api/chat (trava de 5 turnos, JSON invalido e mock)', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const rGet = mockRes();
    await chatHandler({ method: 'GET' }, rGet);
    assert(rGet.code === 405, `GET esperado 405, veio ${rGet.code}`);

    const rBad = mockRes();
    await chatHandler({ method: 'POST', body: '{json-invalido' }, rBad);
    assert(rBad.code === 400, `JSON invalido esperado 400, veio ${rBad.code}`);

    const rOver = mockRes();
    await chatHandler({
      method: 'POST',
      body: { message: 'oi', ending_id: 'saida_limpa', current_turn: 6, max_turns: 99 }
    }, rOver);
    assert(rOver.code === 400, `Turno 6 esperado 400, veio ${rOver.code}`);

    const rOk = mockRes();
    await chatHandler({
      method: 'POST',
      body: {
        message: 'Quem estava no corredor?',
        ending_id: 'saida_limpa',
        base_system_prompt: ep01.ai_chat.base_system_prompt,
        style_rules: ep01.ai_chat.style_rules,
        ai_behavior_directive: ep01.endings.saida_limpa.ai_behavior_directive,
        metrics: { confianca: 2, tensao: 2 },
        flags: { achou_bilhete_secreto: true },
        current_turn: 1,
        max_turns: 5
      }
    }, rOk);
    assert(rOk.code === 200 && rOk.data?.mode === 'mock', `Mock esperado 200, veio ${rOk.code}`);
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  }
});

await test('T06', 'Zero hardcode de texto ou caminhos de midia nas telas', () => {
  const html = fs.readFileSync('src/index.html', 'utf8');
  const renderer = fs.readFileSync('src/screens/renderer.js', 'utf8');
  for (const [label, content] of [['src/index.html', html], ['src/screens/renderer.js', renderer]]) {
    assert(!content.includes('/assets/ep1/'), `Caminho de midia hardcoded em ${label}`);
    assert(!content.includes('Hotel Palace'), `Texto do ep01 hardcoded em ${label}`);
    assert(!content.includes('#4092'), `Codigo de pista hardcoded em ${label}`);
  }
});

const passed = results.filter(r => r.ok).length;
const failed = results.length - passed;

console.log('');
console.log('--- RELATORIO DE TESTES ANTI-REGRESSAO (ECOS) ---');
for (const r of results) {
  if (r.ok) {
    console.log(`[PASS] ${r.id} - ${r.name}`);
  } else {
    console.log(`[FAIL] ${r.id} - ${r.name}`);
    console.log(`       Motivo: ${r.error}`);
  }
}
console.log('-------------------------------------------------');
console.log(`RESUMO: ${passed}/${results.length} PASSARAM | FALHAS: ${failed} | STATUS: ${failed === 0 ? 'OK' : 'FALHOU'}`);

if (failed > 0) process.exit(1);
