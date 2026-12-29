import {
  initAudio, playTone, startRinging, stopRinging,
  startAmbience, stopAmbience, playSting, playHeartbeat,
  stopHeartbeat, playCallAudio, stopCallAudio
} from '../engine/audio.js';
import { createSensorController } from '../engine/sensors.js';

export function createRenderer(story, state) {
  const phoneEl = document.getElementById('phone');
  const screens = {
    lock: document.getElementById('screen-lock'),
    call: document.getElementById('screen-call'),
    flashlight: document.getElementById('screen-flashlight'),
    choice: document.getElementById('screen-choice'),
    chat: document.getElementById('screen-chat')
  };

  let callTimerInt = null;
  let choiceTimerInt = null;
  let flickerInt = null;
  let speechTimeouts = [];
  let activeClues = [];
  let foundClueIds = new Set();

  const viewport = document.getElementById('scene-viewport');
  const maskEl = document.getElementById('darkness-mask');
  const clueToast = document.getElementById('clue-toast');
  const hudFound = document.getElementById('hud-found');
  const btnToChoice = document.getElementById('btn-to-choice');

  function showScreen(name) {
    Object.values(screens).forEach(s => s.classList.remove('active'));
    screens[name].classList.add('active');
  }

  function shakePhone() {
    phoneEl.classList.remove('shake');
    void phoneEl.offsetWidth;
    phoneEl.classList.add('shake');
  }

  function showToast(msg) {
    clueToast.textContent = msg;
    clueToast.classList.add('show');
  }

  function updateEndingsCounter() {
    const total = Object.keys(story.endings || {}).length;
    document.getElementById('endings-counter').textContent =
      `Desfechos descobertos: ${state.endingsUnlocked.size} / ${total}`;
  }

  const sensors = createSensorController({
    viewport,
    btnGyro: document.getElementById('btn-gyro'),
    btnRecenter: document.getElementById('btn-recenter'),
    btnTorch: document.getElementById('btn-torch'),
    screenFlashEl: document.getElementById('screen-flash'),
    onToast: showToast,
    onPosition: (pctX, pctY) => {
      viewport.style.setProperty('--lx', `${pctX}%`);
      viewport.style.setProperty('--ly', `${pctY}%`);
      const normX = (pctX / 100 - 0.5) * -22;
      const normY = (pctY / 100 - 0.5) * -22;
      viewport.style.setProperty('--px', `${normX.toFixed(1)}px`);
      viewport.style.setProperty('--py', `${normY.toFixed(1)}px`);

      const rect = viewport.getBoundingClientRect();
      const x = (pctX / 100) * rect.width;
      const y = (pctY / 100) * rect.height;
      checkClues(x, y, rect);
    }
  });

  viewport.addEventListener('pointermove', e => sensors.setPointer(e.clientX, e.clientY));
  viewport.addEventListener('pointerdown', e => sensors.setPointer(e.clientX, e.clientY));

  function checkClues(lightX, lightY, vRect) {
    activeClues.forEach(({ clue, el }) => {
      if (foundClueIds.has(clue.id)) return;
      const cRect = el.getBoundingClientRect();
      const cx = (cRect.left - vRect.left) + cRect.width / 2;
      const cy = (cRect.top - vRect.top) + cRect.height / 2;
      if (Math.hypot(lightX - cx, lightY - cy) < (clue.radius_px || 78)) {
        foundClueIds.add(clue.id);
        el.classList.add('found');
        state.applyEffects(clue.effects);
        if (clue.sfx === 'sting') playSting();
        else {
          playTone(740, 0.14, 'sine', 0.08);
          playTone(980, 0.18, 'sine', 0.08, 0.1);
        }
        if (clue.shake) shakePhone();
        if (clue.flash_screen && !sensors.isTorchOn()) sensors.triggerScreenFlash();
        if (clue.toast) showToast(clue.toast);
        hudFound.textContent = `Pistas: ${foundClueIds.size}/${activeClues.length}`;

        const allRequiredFound = activeClues
          .filter(c => c.clue.required_to_advance)
          .every(c => foundClueIds.has(c.clue.id));
        if (allRequiredFound) btnToChoice.style.display = 'block';
      }
    });
  }

  function cleanupScene() {
    speechTimeouts.forEach(clearTimeout);
    speechTimeouts = [];
    clearInterval(callTimerInt);
    clearInterval(choiceTimerInt);
    clearInterval(flickerInt);
    stopRinging();
    stopHeartbeat();
    stopCallAudio();
    sensors.stopLightLoop();
    sensors.stopGyro();
    sensors.stopTorch();
  }

  function goToNode(nodeId) {
    cleanupScene();
    state.currentNodeId = nodeId;
    const node = story.nodes[nodeId];
    if (!node) return;

    if (node.type === 'push_notification') renderPush(node);
    else if (node.type === 'phone_call') renderCall(node);
    else if (node.type === 'flashlight_scene') renderFlashlight(node);
    else if (node.type === 'timed_choice') renderChoice(node);
    else if (node.type === 'ai_chat') renderChat(node);
  }

  function renderPush(node) {
    showScreen('lock');
    updateEndingsCounter();
    document.getElementById('lock-clock').textContent = node.clock || '02:14';
    document.getElementById('status-time').textContent = node.clock || '02:14';
    document.getElementById('lock-date').textContent = node.date_label || story.title;
    document.getElementById('push-sender').textContent = node.sender;
    document.getElementById('push-body').textContent = node.body;

    const card = document.getElementById('push-card');
    card.classList.remove('show');
    const delayMs = Number(node.delay_seconds) > 0 ? Number(node.delay_seconds) * 1000 : 350;
    speechTimeouts.push(setTimeout(() => card.classList.add('show'), delayMs));

    card.onclick = () => {
      initAudio();
      playTone(880, 0.12, 'sine', 0.06);
      goToNode(node.next_node);
    };
  }

  function renderCall(node) {
    showScreen('call');
    const char = story.characters[node.character_id] || { name: 'Desconhecido', initial: '?' };
    const avatar = document.getElementById('caller-avatar');
    const sub = document.getElementById('caller-sub');
    const timer = document.getElementById('call-timer');
    const wave = document.getElementById('call-wave');
    const box = document.getElementById('transcript-box');
    const actions = document.getElementById('call-actions');
    const btnNext = document.getElementById('btn-open-photo');

    avatar.textContent = char.initial || char.name[0];
    avatar.classList.add('ringing');
    document.getElementById('caller-name').textContent = char.name;
    sub.textContent = node.subtitle;
    timer.textContent = '';
    wave.classList.remove('on');
    box.classList.remove('visible');
    box.textContent = '...';
    actions.style.display = 'flex';
    btnNext.style.display = 'none';
    btnNext.textContent = node.action_label;
    startRinging();

    document.getElementById('btn-decline').onclick = () => {
      if (node.on_decline?.shake) shakePhone();
      playTone(220, 0.2, 'triangle', 0.08);
      sub.textContent = node.on_decline?.retry_subtitle || 'Ligando novamente...';
    };

    document.getElementById('btn-accept').onclick = () => {
      stopRinging();
      startAmbience();
      playCallAudio(node.audio_url);
      avatar.classList.remove('ringing');
      sub.textContent = 'Em chamada • Sinal fraco';
      actions.style.display = 'none';
      wave.classList.add('on');
      box.classList.add('visible');

      let sec = 0;
      timer.textContent = '00:00';
      callTimerInt = setInterval(() => {
        sec++;
        timer.textContent = `00:${String(sec).padStart(2, '0')}`;
      }, 1000);

      let lastAt = 0;
      (node.subtitles || []).forEach(line => {
        lastAt = Math.max(lastAt, line.at_ms);
        speechTimeouts.push(setTimeout(() => {
          box.textContent = line.text;
          playTone(320 + Math.random() * 80, 0.09, 'sine', 0.04);
        }, line.at_ms));
      });

      speechTimeouts.push(setTimeout(() => {
        btnNext.style.display = 'block';
      }, lastAt + 800));
    };

    btnNext.onclick = () => {
      playTone(620, 0.08, 'triangle', 0.06);
      goToNode(node.next_node);
    };
  }

  function renderFlashlight(node) {
    showScreen('flashlight');
    foundClueIds.clear();
    clueToast.classList.remove('show');
    maskEl.classList.remove('flicker');
    btnToChoice.style.display = 'none';
    btnToChoice.textContent = node.advance_button_label;

    document.getElementById('btn-gyro').style.display = node.allow_gyro === false ? 'none' : '';
    document.getElementById('btn-torch').style.display = node.allow_led_torch === false ? 'none' : '';

    const container = document.getElementById('clues-container');
    container.innerHTML = '';
    activeClues = (node.clues || []).map(clue => {
      const el = document.createElement('div');
      el.className = `clue-tag style-${clue.style || 'code'}`;
      el.style.left = `${clue.x_pct}%`;
      el.style.top = `${clue.y_pct}%`;
      el.textContent = clue.text;
      container.appendChild(el);
      return { clue, el };
    });

    hudFound.textContent = `Pistas: 0/${activeClues.length}`;
    sensors.resetPosition();
    sensors.startLightLoop();

    flickerInt = setInterval(() => {
      if (Math.random() < (node.flicker_chance ?? 0.35)) {
        maskEl.classList.add('flicker');
        if (sensors.isTorchOn()) sensors.setTorchState(false);
        speechTimeouts.push(setTimeout(() => {
          maskEl.classList.remove('flicker');
          if (sensors.hasTorchTrack()) sensors.setTorchState(true);
        }, 110));
      }
    }, 2600);

    btnToChoice.onclick = () => goToNode(node.next_node);
  }

  function renderChoice(node) {
    showScreen('choice');
    document.getElementById('choice-quote').textContent = node.quote;

    const ctxObj = (node.dynamic_context || []).find(c =>
      (c.if_flag && state.flags[c.if_flag]) || c.default
    );
    document.getElementById('choice-context').textContent = ctxObj ? ctxObj.text : '';

    const btnsWrap = document.getElementById('choice-buttons');
    btnsWrap.innerHTML = '';
    (node.options || []).forEach(opt => {
      const btn = document.createElement('button');
      btn.className = 'choice-btn';
      const titleEl = document.createElement('strong');
      titleEl.textContent = opt.label || '';
      const subEl = document.createElement('span');
      subEl.textContent = opt.sublabel || '';
      btn.append(titleEl, subEl);
      btn.onclick = () => {
        state.applyEffects(opt.effects);
        playSting();
        shakePhone();
        stopAmbience();
        goToNode(opt.next_node);
      };
      btnsWrap.appendChild(btn);
    });

    const total = Number(node.duration_seconds || 10);
    let left = total;
    const bar = document.getElementById('timer-bar');
    const secEl = document.getElementById('timer-seconds');
    bar.style.width = '100%';
    secEl.textContent = `${total.toFixed(1)}s`;
    playHeartbeat(720);

    choiceTimerInt = setInterval(() => {
      left = Math.max(0, left - 0.1);
      secEl.textContent = `${left.toFixed(1)}s`;
      bar.style.width = `${(left / total) * 100}%`;
      if (left <= 4.0 && left > 3.85) playHeartbeat(420);
      if (left <= 0) {
        clearInterval(choiceTimerInt);
        state.applyEffects(node.on_timeout?.effects);
        playSting();
        shakePhone();
        stopAmbience();
        goToNode(node.on_timeout.next_node);
      }
    }, 100);
  }

  function renderChat(node) {
    showScreen('chat');
    state.chatHistory = [];
    state.chatTurns = 0;
    state.unlockEnding(node.ending_id);
    updateEndingsCounter();

    const char = story.characters[node.character_id] || { name: 'Personagem' };
    const ending = story.endings?.[node.ending_id];
    const maxTurns = node.max_turns || 5;

    document.getElementById('chat-name').textContent = node.display_name || char.name;
    document.getElementById('badge-ending').textContent = ending ? ending.title : 'Desfecho';

    const updateBadges = () => {
      const trust = state.vars.trust_helena ?? 50;
      document.getElementById('badge-trust').textContent = `Confianca: ${trust}%`;
      document.getElementById('badge-turns').textContent = `Turnos: ${state.chatTurns}/${maxTurns}`;
    };
    updateBadges();

    const feed = document.getElementById('chat-feed');
    feed.innerHTML = '';

    const addMsg = (role, text) => {
      const div = document.createElement('div');
      div.className = `msg ${role}`;
      div.textContent = text;
      feed.appendChild(div);
      feed.scrollTop = feed.scrollHeight;
    };

    let openingShown = false;
    let isSending = false;

    const showOpening = () => {
      if (openingShown || !node.opening_message) return;
      openingShown = true;
      addMsg('bot', node.opening_message);
      state.chatHistory.push({ role: 'assistant', text: node.opening_message });
    };

    if (node.system_notice) addMsg('system', node.system_notice);
    const openingTimer = setTimeout(showOpening, 450);
    speechTimeouts.push(openingTimer);

    const chipsWrap = document.getElementById('quick-replies');
    chipsWrap.innerHTML = '';
    (node.quick_replies || []).forEach(text => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.textContent = text;
      b.onclick = () => sendChat(text);
      chipsWrap.appendChild(b);
    });

    const input = document.getElementById('chat-input');
    const form = document.getElementById('chat-form');
    const submitBtn = form.querySelector('button[type="submit"]');

    async function sendChat(rawText) {
      const text = rawText.trim();
      if (!text || isSending || state.chatTurns >= maxTurns) return;

      clearTimeout(openingTimer);
      showOpening();

      isSending = true;
      if (submitBtn) submitBtn.disabled = true;

      const historySnapshot = state.chatHistory.slice(-6);
      addMsg('user', text);
      state.chatHistory.push({ role: 'user', text });
      state.chatTurns++;
      input.value = '';
      playTone(520, 0.06, 'sine', 0.04);
      updateBadges();

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            character_prompt: char.base_prompt,
            scene_prompt: node.scene_prompt,
            history: historySnapshot,
            vars: state.vars,
            flags: state.flags,
            turn: state.chatTurns,
            max_turns: maxTurns,
            allowed_var_deltas: node.ai_state_rules?.allowed_var_deltas || {}
          })
        });
        const data = await res.json();
        if (res.ok && data.var_deltas) state.applyEffects({ add_vars: data.var_deltas });
        const reply = data.reply || '...';
        addMsg('bot', reply);
        state.chatHistory.push({ role: 'assistant', text: reply });
        playTone(380, 0.08, 'sine', 0.05);
        updateBadges();
      } catch (_) {
        addMsg('bot', 'Sinal perdido no subsolo... tente novamente.');
      } finally {
        isSending = false;
        if (submitBtn) submitBtn.disabled = false;
      }

      if (state.chatTurns >= maxTurns) {
        addMsg('system', 'Fim do Episodio 1. Toque em "Jogar de novo" para descobrir os outros desfechos.');
      }
    }

    form.onsubmit = (e) => {
      e.preventDefault();
      sendChat(input.value);
    };

    document.getElementById('btn-replay').onclick = () => {
      state.resetRun();
      goToNode(story.entry_node);
    };
  }

  return { start: () => goToNode(story.entry_node) };
}
