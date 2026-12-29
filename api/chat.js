export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const {
    message = '',
    character_prompt = '',
    scene_prompt = '',
    history = [],
    vars = {},
    turn = 1,
    max_turns = 5,
    allowed_var_deltas = {}
  } = req.body || {};

  if (turn > max_turns) {
    return res.status(400).json({ error: 'Limite de turnos atingido.' });
  }

  const cleanMsg = String(message).slice(0, 300).trim();
  if (!cleanMsg) {
    return res.status(400).json({ error: 'Mensagem vazia.' });
  }

  const clampDeltas = (rawDeltas = {}) => {
    const safe = {};
    for (const [k, bounds] of Object.entries(allowed_var_deltas)) {
      if (Array.isArray(bounds) && bounds.length === 2 && typeof rawDeltas[k] === 'number') {
        safe[k] = Math.max(bounds[0], Math.min(bounds[1], Math.round(rawDeltas[k])));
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
      reply: `[Modo Simulacao • Turno ${turn}/${max_turns}] Entendi ("${cleanMsg}"). Configure GEMINI_API_KEY na Vercel para ativar respostas reais da IA.`,
      var_deltas: clampDeltas({ trust_helena: deltaTrust })
    });
  }

  try {
    const systemInstruction = [
      character_prompt,
      scene_prompt,
      `Estado atual: ${JSON.stringify(vars)}.`,
      'Responda SEMPRE em JSON valido com o formato: {"reply": "texto curto em pt-BR", "var_deltas": {"trust_helena": 0}}.'
    ].join('\n');

    const contents = [
      ...history.slice(-6).map(h => ({
        role: h.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(h.text || '') }]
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

    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = JSON.parse(rawText);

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
