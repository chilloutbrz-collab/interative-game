# STORY_SCHEMA.md — Contrato Oficial (`story.json`)

Cada episodio e um grafo de nos (`nodes`) com estado inicial (`initial_state`), personagens (`characters`) e desfechos (`endings`).

## Tipos de No Suportados
1. `push_notification`: Gancho inicial (ou notificacao agendada). Campos: `sender`, `body`, `delay_seconds`, `next_node`.
2. `phone_call`: Ligacao simulada com toque, vibracao, legendas sincronizadas (`subtitles[].at_ms`) e `audio_url` opcional.
3. `flashlight_scene`: Cena escura com parallax, lanterna virtual, giroscopio/acelerometro e LED real opcional.
   - `clues[]`: cada pista define `x_pct` (0-100), `y_pct` (0-100), `radius_px`, `required_to_advance`, `toast` e `effects`.
4. `timed_choice`: Decisao sob pressao com `duration_seconds`, `options[]` e `on_timeout` (silencio como escolha).
5. `ai_chat`: Chat livre limitado por `max_turns`, com `scene_prompt`, `quick_replies[]` e `ai_state_rules.allowed_var_deltas`.

## Efeitos (`effects`)
- `set_flags`: `{ "flag_name": true }`
- `add_vars`: `{ "trust_helena": 15, "tension": -10 }` (valores de 0 a 100).
