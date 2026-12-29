# Regras de IA, Assets Visuais e Escopo — ECOS

Leia este documento antes de alterar `api/chat.js`, prompts de personagem, assets em `public/assets/` ou propor novas integrações.

## 1. Estratégias de Redução de Custo (Tokens e Mídia)

Nunca remova ou enfraqueça estas travas:

1. **Narrativa base com custo zero de IA:** Notificações, ligações, cenas de lanterna e decisões sob pressão são 100% estáticas no `story.json`. A LLM só roda nos nós `ai_chat`.
2. **Trava de turnos no back-end (`max_turns`):** `api/chat.js` bloqueia chamadas acima de `max_turns` (padrão: 5 turnos por cena) e limita o tamanho máximo da mensagem do usuário.
3. **Contexto enxuto:** Enviar à LLM apenas `base_prompt` + `scene_prompt` curto + resumo de `vars`/`flags` + histórico recente da cena atual. Nunca reenviar capítulos anteriores na íntegra.
4. **Juiz de estado na mesma chamada (Structured Output):** A LLM retorna em um único JSON a resposta textual e os deltas de variáveis (`allowed_var_deltas`). Proibido fazer uma segunda chamada separada para avaliar estado.
5. **Saída curta:** Prompts devem instruir respostas de no máximo 2 frases curtas (estilo mensagem de celular).
6. **Roteamento de modelos econômicos:** Usar modelos rápidos/baratos por padrão (ex.: Gemini Flash-Lite / nano) e manter o modo de simulação automático quando `GEMINI_API_KEY` não estiver definida.
7. **Mídia 100% pré-gerada:** Imagens e áudios (TTS) são gerados uma única vez e servidos de storage estático/CDN (ex.: Cloudflare R2). Proibido gerar imagem ou voz em tempo real por sessão.

## 2. Padrão de Assets Visuais (`public/assets/`)

* **Proporção:** Sempre vertical `9:16`.
* **Formato:** `WebP` otimizado (~100–200 KB) e áudios em `OGG`/`MP3` leve.
* **Cenas de lanterna:** Gerar com iluminação baixa/fria e texturas visíveis (nunca fundo preto sólido — a escuridão é aplicada pela máscara CSS do app).
* **Pistas sem texto na imagem:** Códigos e avisos são sobrepostos via HTML nas coordenadas `x_pct` e `y_pct` do `story.json`.

## 3. Escopo Propositalmente Mockado (NÃO implementar agora)

Estes itens estão congelados na fase de validação e só devem ser construídos quando solicitados explicitamente:

* Persistência em banco de dados (PostgreSQL/Supabase/Neon) e autenticação.
* Agendamento/fila real de Web Push no back-end (VAPID).
* Pagamentos (Pix/Stripe), assinaturas e moedas virtuais.
* Geração de áudio TTS em tempo real.