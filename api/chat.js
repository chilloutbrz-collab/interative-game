const HARD_MAX_TURNS = 5;
const HARD_MAX_MESSAGE_LEN = 300;
const HARD_MAX_PROMPT_LEN = 600;
const HARD_MAX_DELTA = 25;
const HARD_MAX_VARS = 6;
const HARD_MAX_HISTORY = 6;

function parseBody(body) {
  if (!body) return {};
  if (typeof body === 'string') {
    return JSON.parse(body);
  }
  if (typeof body === 'object') return body;
  return {};
}

function sanitizeFlatObject(obj, maxKeys = HARD_MAX_VARS) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const out = {};
  for (const [k, v] of Object.entries(obj).slice(0, maxKeys)) {
    if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') {
      out[k] = typeof v === 'string' ? v.slice(0, 60) : v;
    }
  }
  return out;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let body;
  try {
    body = parseBody(req.body);
  } catch {
    return res.status(400).json({ error: 'JSON invalido.' });
  }

  const {
    message = '',
    character_prompt = '',
    scene_prompt = '',
    history = [],
    vars = {},
    flags = {},
    turn = 1,
    max_turns = HARD_MAX_TURNS,
    allowed_var_deltas = {}
  } = body;

  const requestedMaxTurns = Number.isFinite(Number(max_turns))
    ? Math.floor(Number(max_turns))
    : HARD_MAX_TURNS;
  const effectiveMaxTurns = Math.max(1, Math.min(HARD_MAX_TURNS, requestedMaxTurns));
  const currentTurn = Number.isFinite(Number(turn)) ? Math.floor(Number(turn)) : 0;

  if (currentTurn < 1) {
    return res.status(400).json({ error: 'Turno invalido.' });
  }

  if (currentTurn > effectiveMaxTurns) {
    return res.status(400).json({ error: 'Limite de turnos atingido.' });
  }

  const cleanMsg = String(message).slice(0, HARD_MAX_MESSAGE_LEN).trim();
  if (!cleanMsg) {
    return res.status(400).json({ error: 'Mensagem vazia.' });
  }

  const clampDeltas = (rawDeltas = {}) => {
    const safe = {};
    if (!allowed_var_deltas || typeof allowed_var_deltas !== 'object') return safe;
    for (const [k, bounds] of Object.entries(allowed_var_deltas).slice(0, HARD_MAX_VARS)) {
      if (
        Array.isArray(bounds) &&
        bounds.length === 2 &&
        Number.isFinite(Number(bounds[0])) &&
        Number.isFinite(Number(bounds[1])) &&
        typeof rawDeltas[k] === 'number' &&
        Number.isFinite(rawDeltas[k])
      ) {
        const lo = Math.max(-HARD_MAX_DELTA, Math.min(HARD_MAX_DELTA, Math.round(Number(bounds[0]))));
        const hi = Math.max(lo, Math.min(HARD_MAX_DELTA, Math.round(Number(bounds[1]))));
        safe[k] = Math.max(lo, Math.min(hi, Math.round(rawDeltas[k])));
      }
    }
    return safe;
  };

  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.LLM_MODEL || 'gemini-2.5-flash-lite';

  // Modo simulacao automatico quando GEMINI_API_KEY nao esta configurada
  if (!apiKey) {
    const lower = cleanMsg.toLowerCase();
    const deltaTrust = lower.includes('ajuda') || lower.includes('seguranca') ? -10 : 5;
    return res.status(200).json({
      mode: 'mock',
      reply: `[Modo Simulacao • Turno ${currentTurn}/${effectiveMaxTurns}] Entendi ("${cleanMsg}"). Configure GEMINI_API_KEY na Vercel para ativar respostas reais da IA.`,
      var_deltas: clampDeltas({ trust_helena: deltaTrust })
    });
  }

  try {
    const safeVars = sanitizeFlatObject(vars);
    const safeFlags = sanitizeFlatObject(flags);
    const systemInstruction = [
      String(character_prompt).slice(0, HARD_MAX_PROMPT_LEN),
      String(scene_prompt).slice(0, HARD_MAX_PROMPT_LEN),
      `Estado atual: vars=${JSON.stringify(safeVars)}, flags=${JSON.stringify(safeFlags)}.`,
      'Responda SEMPRE em JSON valido com o formato: {"reply": "texto curto em pt-BR", "var_deltas": {"trust_helena": 0}}.'
    ].join('\n');

    const safeHistory = Array.isArray(history)
      ? history
          .slice(-HARD_MAX_HISTORY)
          .filter(h => h && (h.role === 'user' || h.role === 'assistant'))
          .map(h => ({
            role: h.role,
            text: String(h.text || '').slice(0, HARD_MAX_MESSAGE_LEN).trim()
          }))
          .filter(h => h.text.length > 0)
      : [];

    // Evita duplicar a mensagem atual caso o cliente ja a tenha incluido no history
    const lastHist = safeHistory[safeHistory.length - 1];
    if (lastHist && lastHist.role === 'user' && lastHist.text === cleanMsg) {
      safeHistory.pop();
    }

    const contents = [
      ...safeHistory.map(h => ({
        role: h.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: h.text }]
      })),
      { role: 'user', parts: [{ text: cleanMsg }] }
    ];

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 180,
          responseMimeType: 'application/json'
        }
      })
    });

    if (!response.ok) {
      return res.status(502).json({
        reply: 'Sinal instavel no subsolo... tente novamente.',
        var_deltas: {}
      });
    }

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    let parsed = {};
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { reply: rawText };
    }

    return res.status(200).json({
      mode: 'live',
      reply: String(parsed.reply || '...').slice(0, 400),
      var_deltas: clampDeltas(parsed.var_deltas || {})
    });
  } catch (err) {
    return res.status(500).json({
      reply: 'Sinal instavel no subsolo... tente novamente.',
      var_deltas: {}
    });
  }
}
