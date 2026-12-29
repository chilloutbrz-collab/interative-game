import { StoryState } from './engine/state.js';
import { createRenderer } from './screens/renderer.js';

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

async function boot() {
  const res = await fetch('/stories/ep1-ala-b.json');
  const story = await res.json();
  const state = new StoryState(story);
  const renderer = createRenderer(story, state);
  renderer.start();
}

boot().catch(err => {
  console.error('Erro ao inicializar ECOS:', err);
});
