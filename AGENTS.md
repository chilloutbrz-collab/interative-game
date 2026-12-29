# AGENTS.md — Guia Rápido do Repositório ECOS

**ECOS** é um PWA mobile-first de narrativas interativas de suspense (estilo *Duskwood* + *Bandersnatch*) orientado a `stories/*.json`, com interações reais de hardware (lanterna, sensores, LED, vibração) e chat curto com IA.

## Regras Inegociáveis (Vale para toda tarefa)

1. **Zero texto hardcoded:** Falas, pistas, escolhas e prompts de cena vivem exclusivamente em `stories/*.json`.
2. **Isolamento de módulos:** Edite apenas os arquivos do escopo pedido (`src/engine/` para lógica, `src/screens/` para UI, `api/` para serverless).
3. **Fallback de hardware obrigatório:** Giroscópio, acelerômetro, LED (`torch`), vibração e Web Push devem degradar silenciosamente no iOS/Safari sem travar a história.
4. **Limpeza de recursos:** Ao sair de `flashlight_scene`, encerrar imediatamente `requestAnimationFrame`, listeners de sensores e a track de câmera/LED (`stopTorch()`).
5. **Travas de custo no back-end:** `max_turns` e limites de delta de estado são validados em `api/chat.js`, nunca apenas no front-end.

## Documentação Sob Demanda (Leia só quando a tarefa exigir)

* **Criar ou editar episódios / nós:** leia `docs/STORY_SCHEMA.md`
* **Mexer em `/api/chat`, prompts, custos de IA, imagens ou escopo congelado:** leia `docs/AI_AND_ASSETS.md`

## Validação Obrigatória (Definition of Done)

Antes de encerrar qualquer tarefa, rode e confirme passagem sem erros:

```powershell
./scripts/check.ps1
```