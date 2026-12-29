export class StoryState {
  constructor(story) {
    this.story = story;
    this.endingsUnlocked = new Set();
    this.resetRun();
  }

  resetRun() {
    this.vars = { ...(this.story.initial_state?.vars || {}) };
    this.flags = { ...(this.story.initial_state?.flags || {}) };
    this.currentNodeId = this.story.entry_node;
    this.chatHistory = [];
    this.chatTurns = 0;
  }

  applyEffects(effects) {
    if (!effects) return;
    if (effects.set_flags) {
      Object.entries(effects.set_flags).forEach(([k, v]) => {
        this.flags[k] = v;
      });
    }
    if (effects.add_vars) {
      Object.entries(effects.add_vars).forEach(([k, delta]) => {
        const cur = Number(this.vars[k] ?? 50);
        this.vars[k] = Math.max(0, Math.min(100, cur + Number(delta)));
      });
    }
  }

  unlockEnding(endingId) {
    if (endingId) this.endingsUnlocked.add(endingId);
  }
}
