export class StoryState {
  constructor(story) {
    this.story = story;
    this.endingsUnlocked = new Set();
    this.resetRun();
  }

  resetRun() {
    const init = this.story.initial_state || {};
    this.metrics = { ...(init.metrics || {}) };
    this.vars = { ...(init.vars || {}) };
    this.flags = { ...(init.flags || {}) };
    this.decisionId = init.decision_id ?? null;
    this.endingId = init.ending_id ?? null;
    this.chatHistory = [];
    this.chatTurnsUsed = Number(init.chat_turns_used || 0);
    this.currentSceneId = this.story.scenes?.[0]?.id || this.story.entry_node || null;
  }

  resolveImage(imageKey) {
    if (!imageKey) return '';
    return this.story.assets?.images?.[imageKey] || '';
  }

  resolveAudio(audioKey) {
    if (!audioKey) return '';
    return this.story.assets?.audio?.[audioKey] || '';
  }

  getScene(sceneId) {
    if (Array.isArray(this.story.scenes)) {
      return this.story.scenes.find(s => s.id === sceneId) || null;
    }
    return this.story.nodes?.[sceneId] || null;
  }

  getEnding(endingId) {
    return this.story.endings?.[endingId] || null;
  }

  setFlag(flagName, value = true) {
    if (!flagName) return;
    this.flags[flagName] = value;
  }

  applyEffects(effects) {
    if (!effects || typeof effects !== 'object') return;

    // Suporte ao contrato ep01 (metrics diretos: { confianca: 2, tensao: 1 })
    for (const [k, delta] of Object.entries(effects)) {
      if (k === 'set_flags' || k === 'add_vars') continue;
      if (typeof delta === 'number' && Number.isFinite(delta)) {
        const cur = Number(this.metrics[k] ?? 0);
        this.metrics[k] = cur + delta;
      }
    }

    // Compatibilidade com formato anterior (set_flags / add_vars)
    if (effects.set_flags && typeof effects.set_flags === 'object') {
      Object.entries(effects.set_flags).forEach(([k, v]) => {
        this.flags[k] = v;
      });
    }
    if (effects.add_vars && typeof effects.add_vars === 'object') {
      Object.entries(effects.add_vars).forEach(([k, delta]) => {
        const cur = Number(this.vars[k] ?? 50);
        this.vars[k] = Math.max(0, Math.min(100, cur + Number(delta)));
      });
    }
  }

  unlockEnding(endingId) {
    if (endingId) {
      this.endingId = endingId;
      this.endingsUnlocked.add(endingId);
    }
  }
}
