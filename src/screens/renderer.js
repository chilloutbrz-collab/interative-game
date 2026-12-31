import {
  initAudio, playTone, startRinging, stopRinging,
  startAmbience, stopAmbience, playSting, playHeartbeat,
  stopHeartbeat, playCallAudio, stopCallAudio, vibrate
} from '../engine/audio.js';
import { createSensorController } from '../engine/sensors.js';

export function createRenderer(story, state) {
  const phoneEl = document.getElementById('phone');
  const fadeCurtain = document.getElementById('fade-curtain');
  const statusTimeEl = document.getElementById('status-time');

  const screens = {
    cutscene: document.getElementById('screen-cutscene'),
    lock: document.getElementById('screen-lock'),
    call: document.getElementById('screen-call'),
    flashlight: document.getElementById('screen-flashlight'),
    choice: document.getElementById('screen-choice'),
    chat: document.getElementById('screen-chat')
  };

  let callTimerInt = null;
  let choiceTimerInt = null;
  let flickerInt = null;
  let callFallbackTimer = null;
  let timeouts = [];
  let activeHotspots = [];
  let dwellMap = new Map();
  let foundHotspotIds = new Set();

  const viewport = document.getElementById('scene-viewport');
  const maskEl = document.getElementById('darkness-mask');
  const clueToast = document.getElementById('clue-toast');
  const hudFound = document.getElementById('hud-found');
  const btnToChoice = document.getElementById('btn-to-choice');
  const clueModal = document.getElementById('clue-modal');

  function trackTimeout(fn, ms) {
    const id = setTimeout(fn, ms);
    timeouts.push(id);
    return id;
  }

  function showScreen(name) {
    Object.values(screens).forEach(s => s.classList.remove('active'));
    screens[name].classList.add('active');
  }

  function setClock(clockText) {
    if (clockText) statusTimeEl.textContent = clockText;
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

  function cleanupScene() {
    timeouts.forEach(clearTimeout);
    timeouts = [];
    clearInterval(callTimerInt);
    callTimerInt = null;
    clearInterval(choiceTimerInt);
    choiceTimerInt = null;
    clearInterval(flickerInt);
    flickerInt = null;
    clearTimeout(callFallbackTimer);
    callFallbackTimer = null;
    stopRinging();
    stopHeartbeat();
    stopCallAudio();
    sensors.stopLightLoop();
    sensors.stopGyro();
    sensors.stopTorch();
    fadeCurtain.classList.remove('on');
    clueModal.style.display = 'none';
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
      updateHotspotLit(pctX, pctY);
    }
  });

  viewport.addEventListener('pointermove', e => sensors.setPointer(e.clientX, e.clientY));
  viewport.addEventListener('pointerdown', e => sensors.setPointer(e.clientX, e.clientY));

  let activeDwellMs = 700;

  function updateHotspotLit(lightPctX, lightPctY) {
    const now = Date.now();
    activeHotspots.forEach(({ hs, el }) => {
      const dist = Math.hypot(lightPctX - hs.x_pct, lightPctY - hs.y_pct);
      const hitRadius = Math.max(14, Number(hs.radius_pct || 12) + 6);
      if (dist <= hitRadius) {
        if (!dwellMap.has(hs.id)) dwellMap.set(hs.id, now);
        const elapsed = now - dwellMap.get(hs.id);
        if (elapsed >= Math.min(250, activeDwellMs) || foundHotspotIds.has(hs.id)) {
          el.classList.add('lit');
        }
      } else {
        dwellMap.delete(hs.id);
        if (!foundHotspotIds.has(hs.id)) el.classList.remove('lit');
      }
    });
  }

  function goToScene(sceneId) {
    cleanupScene();
    const scene = state.getScene(sceneId);
    if (!scene) return;
    state.currentSceneId = scene.id;
    setClock(scene.clock_display);

    if (scene.type === 'narrative_cutscene') renderCutscene(scene);
    else if (scene.type === 'push_notification') renderPush(scene);
    else if (scene.type === 'live_call') renderLiveCall(scene);
    else if (scene.type === 'flashlight_investigation') renderFlashlight(scene);
    else if (scene.type === 'timed_decision') renderTimedDecision(scene);
  }

  function goToEnding(endingId) {
    cleanupScene();
    const ending = state.getEnding(endingId);
    if (!ending) return;
    state.unlockEnding(ending.id);
    renderEndingChat(ending);
  }

  /* ==================== CUTSCENE NARRATIVA ==================== */
  function renderCutscene(scene) {
    showScreen('cutscene');
    const bgImg = document.getElementById('cutscene-img');
    const imgSrc = state.resolveImage(scene.image_key);
    bgImg.src = imgSrc || '';
    bgImg.style.display = imgSrc ? 'block' : 'none';

    document.getElementById('cutscene-clock').textContent = scene.clock_display || '';
    document.getElementById('cutscene-location').textContent = scene.location_label || '';

    const beats = scene.beats || [];
    const textEl = document.getElementById('cutscene-text');
    const dotsEl = document.getElementById('beat-dots');
    const hintEl = document.getElementById('cutscene-hint');
    const cardEl = document.getElementById('screen-cutscene');

    let index = 0;
    let audioStarted = false;
    let advancing = false;

    const renderDots = () => {
      dotsEl.innerHTML = '';
      beats.forEach((_, i) => {
        const d = document.createElement('span');
        d.className = `beat-dot ${i === index ? 'active' : i < index ? 'done' : ''}`;
        dotsEl.appendChild(d);
      });
    };

    const showBeat = () => {
      const beat = beats[index];
      if (!beat) return;
      textEl.textContent = beat.text || '';
      if (beat.set_flag) state.setFlag(beat.set_flag, true);
      if (beat.sfx_cue === 'impacto_teto') {
        playSting();
        shakePhone();
      } else if (beat.sfx_cue === 'trava_fechando') {
        playTone(180, 0.25, 'square', 0.06);
        vibrate([80, 40, 120]);
      }
      hintEl.textContent = index === beats.length - 1 ? 'Toque para prosseguir →' : 'Toque para continuar →';
      renderDots();
    };

    showBeat();

    cardEl.onclick = () => {
      if (advancing) return;
      initAudio();
      if (!audioStarted) {
        audioStarted = true;
        const sfxUrl = state.resolveAudio(scene.audio_key);
        if (sfxUrl) playCallAudio(sfxUrl);
      }
      const currentBeat = beats[index];
      if (index < beats.length - 1) {
        index++;
        playTone(460, 0.05, 'sine', 0.03);
        showBeat();
      } else {
        advancing = true;
        if (currentBeat?.transition === 'fade_to_black') {
          fadeCurtain.classList.add('on');
          trackTimeout(() => goToScene(scene.next_scene_id), 680);
        } else {
          goToScene(scene.next_scene_id);
        }
      }
    };
  }

  /* ==================== PUSH NOTIFICATION ==================== */
  function renderPush(scene) {
    showScreen('lock');
    updateEndingsCounter();
    document.getElementById('lock-clock').textContent = scene.clock_display || '';
    document.getElementById('lock-date').textContent = story.episode?.title || '';
    document.getElementById('push-sender').textContent = scene.sender || '';
    document.getElementById('push-body').textContent = scene.message || '';
    document.getElementById('push-cta').textContent = scene.cta_label ? `${scene.cta_label} →` : '';

    const card = document.getElementById('push-card');
    card.classList.remove('show');
    trackTimeout(() => {
      card.classList.add('show');
      if (Array.isArray(scene.vibration_pattern_ms)) vibrate(scene.vibration_pattern_ms);
    }, 350);

    card.onclick = () => {
      initAudio();
      playTone(880, 0.12, 'sine', 0.06);
      goToScene(scene.next_scene_id);
    };
  }

  /* ==================== LIGACAO AO VIVO ==================== */
  function renderLiveCall(scene) {
    showScreen('call');
    const avatarImg = document.getElementById('caller-avatar-img');
    const avatarInitial = document.getElementById('caller-avatar-initial');
    const avatar = document.getElementById('caller-avatar');
    const sub = document.getElementById('caller-sub');
    const timer = document.getElementById('call-timer');
    const wave = document.getElementById('call-wave');
    const stageDir = document.getElementById('call-stage-dir');
    const box = document.getElementById('transcript-box');
    const actions = document.getElementById('call-actions');
    const btnDecline = document.getElementById('btn-decline');
    const btnAccept = document.getElementById('btn-accept');
    const btnNext = document.getElementById('btn-open-photo');

    const imgUrl = state.resolveImage(scene.avatar_key || story.character?.avatar_key);
    if (imgUrl) {
      avatarImg.src = imgUrl;
      avatarImg.style.display = 'block';
      avatarInitial.style.display = 'none';
    } else {
      avatarImg.style.display = 'none';
      avatarInitial.style.display = 'block';
      avatarInitial.textContent = (scene.caller_name || '?')[0];
    }

    avatar.classList.add('ringing');
    document.getElementById('caller-name').textContent = scene.caller_name || '';
    sub.textContent = scene.caller_subtitle || '';
    timer.textContent = '';
    wave.classList.remove('on');
    stageDir.style.display = 'none';
    stageDir.textContent = '';
    box.classList.remove('visible', 'reject-alert');
    box.textContent = '';
    actions.style.display = 'flex';
    btnDecline.disabled = false;
    btnAccept.disabled = false;
    btnNext.style.display = 'none';
    btnNext.textContent = scene.cta_after_call || '';
    startRinging();

    let callAccepted = false;
    let callFinished = false;
    let lastLineOrder = -1;

    const lines = scene.lines || [];
    const durationSec = Number(scene.duration_sec || 21);

    const updateSubtitleForTime = (tSec) => {
      const current = lines.find(l => tSec >= l.start_sec && tSec < l.end_sec)
        || (tSec >= durationSec ? lines[lines.length - 1] : null);
      if (current && current.order !== lastLineOrder) {
        lastLineOrder = current.order;
        box.textContent = current.text || '';
        if (current.stage_direction) {
          stageDir.textContent = current.stage_direction;
          stageDir.style.display = 'block';
        } else {
          stageDir.style.display = 'none';
        }
      }
    };

    const finishCall = () => {
      if (callFinished) return;
      callFinished = true;
      clearInterval(callTimerInt);
      clearTimeout(callFallbackTimer);
      wave.classList.remove('on');
      btnNext.style.display = 'block';
    };

    const startFallbackTimeline = () => {
      const startedAt = Date.now();
      clearInterval(callTimerInt);
      callTimerInt = setInterval(() => {
        const elapsed = (Date.now() - startedAt) / 1000;
        timer.textContent = `00:${String(Math.floor(elapsed)).padStart(2, '0')}`;
        updateSubtitleForTime(elapsed);
        if (elapsed >= durationSec) finishCall();
      }, 200);
    };

    btnDecline.onclick = () => {
      if (callAccepted) return;
      const rej = scene.on_reject;
      if (!rej) return;
      stopRinging();
      shakePhone();
      vibrate([180, 80, 180]);
      if (rej.set_flag) state.setFlag(rej.set_flag, true);

      box.classList.add('visible', 'reject-alert');
      box.textContent = rej.text || '';
      actions.style.display = 'none';

      const rejAudioUrl = state.resolveAudio(rej.audio_key);
      if (rejAudioUrl) playCallAudio(rejAudioUrl);

      const retryMs = Number(rej.retry_delay_ms || 2000);
      trackTimeout(() => {
        if (callAccepted) return;
        box.classList.remove('reject-alert');
        actions.style.display = 'flex';
        startRinging();
      }, retryMs);
    };

    btnAccept.onclick = () => {
      if (callAccepted) return;
      callAccepted = true;
      initAudio();
      stopRinging();
      stopCallAudio();
      startAmbience();
      avatar.classList.remove('ringing');
      actions.style.display = 'none';
      wave.classList.add('on');
      box.classList.remove('reject-alert');
      box.classList.add('visible');
      timer.textContent = '00:00';
      updateSubtitleForTime(0);

      const audioUrl = state.resolveAudio(scene.audio_key);
      let usingFallback = false;

      if (audioUrl) {
        callTimerInt = setInterval(() => {}, 1000);
        playCallAudio(audioUrl, {
          onTimeUpdate: (t) => {
            if (usingFallback) return;
            timer.textContent = `00:${String(Math.floor(t)).padStart(2, '0')}`;
            updateSubtitleForTime(t);
          },
          onEnded: finishCall,
          onError: () => {
            if (usingFallback || callFinished) return;
            usingFallback = true;
            startFallbackTimeline();
          }
        });
        callFallbackTimer = trackTimeout(() => {
          if (!callFinished && lastLineOrder <= 1) {
            usingFallback = true;
            startFallbackTimeline();
          }
        }, 2500);
      } else {
        usingFallback = true;
        startFallbackTimeline();
      }
    };

    btnNext.onclick = () => {
      playTone(620, 0.08, 'triangle', 0.06);
      goToScene(scene.next_scene_id);
    };
  }

  /* ==================== INVESTIGACAO LANTERNA 9:16 ==================== */
  function renderFlashlight(scene) {
    showScreen('flashlight');
    foundHotspotIds.clear();
    dwellMap.clear();
    clueToast.classList.remove('show');
    maskEl.classList.remove('flicker');
    clueModal.style.display = 'none';

    const cfg = scene.flashlight_config || {};
    activeDwellMs = Number(cfg.dwell_ms_to_highlight || 700);
    viewport.style.setProperty('--dark-op', String(cfg.darkness_opacity ?? 0.94));
    viewport.style.setProperty('--lx', '50%');
    viewport.style.setProperty('--ly', '50%');

    const bgImg = document.getElementById('flashlight-img');
    const imgUrl = state.resolveImage(scene.image_key);
    bgImg.src = imgUrl || '';
    bgImg.style.display = imgUrl ? 'block' : 'none';

    document.getElementById('hud-objective').textContent = scene.instruction || '';
    document.getElementById('btn-gyro').style.display = cfg.allow_gyro === false ? 'none' : '';
    document.getElementById('btn-torch').style.display = '';

    const advanceCfg = scene.advance_condition || {};
    const requiredFlags = advanceCfg.required_flags || [];
    btnToChoice.style.display = 'none';
    btnToChoice.textContent = advanceCfg.cta_label || '';

    const checkAdvanceUnlocked = () => {
      const unlocked = requiredFlags.every(flag => state.flags[flag] === true);
      btnToChoice.style.display = unlocked ? 'block' : 'none';
    };

    const layer = document.getElementById('hotspots-layer');
    layer.innerHTML = '';

    const hotspots = scene.hotspots || [];
    activeHotspots = hotspots.map(hs => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hotspot-btn ${hs.secret ? 'secret' : ''}`;
      btn.style.left = `${hs.x_pct}%`;
      btn.style.top = `${hs.y_pct}%`;
      const sizePct = Math.max(12, Number(hs.radius_pct || 12) * 1.6);
      btn.style.width = `${sizePct}%`;
      btn.style.aspectRatio = '1 / 1';
      btn.setAttribute('aria-label', hs.label || '');

      const dot = document.createElement('span');
      dot.className = 'hotspot-dot';
      btn.appendChild(dot);

      btn.onclick = (e) => {
        e.stopPropagation();
        if (!foundHotspotIds.has(hs.id)) {
          foundHotspotIds.add(hs.id);
          btn.classList.add('found', 'lit');
          if (hs.set_flag) state.setFlag(hs.set_flag, true);
          if (hs.secret) {
            playSting();
            shakePhone();
          } else {
            playTone(740, 0.14, 'sine', 0.08);
            playTone(980, 0.18, 'sine', 0.08, 0.1);
          }
          hudFound.textContent = `Pistas: ${foundHotspotIds.size}/${hotspots.length}`;
          checkAdvanceUnlocked();
        }
        document.getElementById('clue-modal-label').textContent = hs.label || '';
        document.getElementById('clue-modal-title').textContent = hs.overlay_title || '';
        document.getElementById('clue-modal-text').textContent = hs.overlay_text || '';
        document.getElementById('clue-modal-note').textContent = hs.note || '';
        clueModal.style.display = 'flex';
      };

      layer.appendChild(btn);
      return { hs, el: btn };
    });

    document.getElementById('btn-close-clue').onclick = () => {
      clueModal.style.display = 'none';
    };

    hudFound.textContent = `Pistas: 0/${hotspots.length}`;
    sensors.resetPosition();
    sensors.startLightLoop();
    checkAdvanceUnlocked();

    flickerInt = setInterval(() => {
      if (Math.random() < 0.28) {
        maskEl.classList.add('flicker');
        if (sensors.isTorchOn()) sensors.setTorchState(false);
        trackTimeout(() => {
          maskEl.classList.remove('flicker');
          if (sensors.hasTorchTrack()) sensors.setTorchState(true);
        }, 110);
      }
    }, 2800);

    btnToChoice.onclick = () => goToScene(scene.next_scene_id);
  }

  /* ==================== DECISAO SOB PRESSAO ==================== */
  function renderTimedDecision(scene) {
    showScreen('choice');
    const bgImg = document.getElementById('choice-bg-img');
    const imgUrl = state.resolveImage(scene.image_key);
    bgImg.src = imgUrl || '';
    bgImg.style.display = imgUrl ? 'block' : 'none';

    document.getElementById('choice-stage').textContent = scene.stage_direction || '';
    document.getElementById('choice-quote').textContent = scene.prompt_speech || '';
    document.getElementById('choice-context').textContent = '';

    const timeoutOverlay = document.getElementById('timeout-overlay');
    timeoutOverlay.style.display = 'none';

    const btnsWrap = document.getElementById('choice-buttons');
    btnsWrap.innerHTML = '';
    let decided = false;

    (scene.options || []).forEach(opt => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-btn';
      const titleEl = document.createElement('strong');
      titleEl.textContent = opt.label || '';
      const subEl = document.createElement('span');
      subEl.textContent = opt.sublabel || '';
      btn.append(titleEl, subEl);
      btn.onclick = () => {
        if (decided) return;
        decided = true;
        clearInterval(choiceTimerInt);
        state.decisionId = opt.id;
        state.applyEffects(opt.effects);
        playSting();
        shakePhone();
        stopAmbience();
        goToEnding(opt.ending_id);
      };
      btnsWrap.appendChild(btn);
    });

    const total = Number(scene.timer_seconds || 10);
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
      if (left <= 0 && !decided) {
        decided = true;
        clearInterval(choiceTimerInt);
        stopHeartbeat();
        stopAmbience();

        const to = scene.timeout_option;
        if (!to) return;
        state.decisionId = to.id;
        state.applyEffects(to.effects);
        playSting();
        shakePhone();

        document.getElementById('timeout-stage').textContent = to.stage_direction || '';
        document.getElementById('timeout-transcript').textContent = to.transcript ? `"${to.transcript}"` : '';
        timeoutOverlay.style.display = 'flex';

        const toAudioUrl = state.resolveAudio(to.audio_key);
        let routed = false;
        const routeNow = () => {
          if (routed) return;
          routed = true;
          goToEnding(to.ending_id);
        };

        if (toAudioUrl) {
          playCallAudio(toAudioUrl, {
            onEnded: () => trackTimeout(routeNow, 700),
            onError: () => trackTimeout(routeNow, 2600)
          });
          trackTimeout(routeNow, 5200);
        } else {
          trackTimeout(routeNow, 2800);
        }
      }
    }, 100);
  }

  /* ==================== DESFECHO + CHAT IA ==================== */
  function renderEndingChat(ending) {
    showScreen('chat');
    state.chatHistory = [];
    state.chatTurnsUsed = 0;

    const aiCfg = story.ai_chat || {};
    const maxTurns = Number(aiCfg.max_turns || 5);

    document.getElementById('chat-name').textContent = story.character?.name || '';
    document.getElementById('chat-status').textContent = 'online • chat interativo';
    document.getElementById('badge-ending').textContent = ending.title || '';
    document.getElementById('badge-tier').textContent = ending.tier ? `Final ${ending.tier}` : '';

    const coverImg = document.getElementById('chat-cover-img');
    const coverUrl = state.resolveImage(ending.image_key);
    coverImg.src = coverUrl || '';
    document.getElementById('chat-cover-wrap').style.display = coverUrl ? 'block' : 'none';

    const summaryEl = document.getElementById('episode-summary');
    summaryEl.style.display = 'none';
    summaryEl.innerHTML = '';

    const updateBadges = () => {
      document.getElementById('badge-confianca').textContent = `Confianca: ${state.metrics.confianca ?? 0}`;
      document.getElementById('badge-tensao').textContent = `Tensao: ${state.metrics.tensao ?? 0}`;
      document.getElementById('badge-turns').textContent = `Turnos: ${state.chatTurnsUsed}/${maxTurns}`;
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
      if (openingShown || !ending.first_message) return;
      openingShown = true;
      addMsg('bot', ending.first_message);
      state.chatHistory.push({ role: 'assistant', text: ending.first_message });
    };

    if (ending.system_notice) addMsg('system', ending.system_notice);
    const openingTimer = trackTimeout(showOpening, 420);

    const chipsWrap = document.getElementById('quick-replies');
    chipsWrap.innerHTML = '';
    const chipBtns = [];

    (ending.quick_replies || []).forEach(qr => {
      const hasReq = Boolean(qr.requires_flag);
      const passed = !hasReq || state.flags[qr.requires_flag] === true;
      const label = passed ? qr.text : qr.fallback_text;
      if (!label) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = label;
      b.onclick = () => sendChat(label);
      chipsWrap.appendChild(b);
      chipBtns.push(b);
    });

    const input = document.getElementById('chat-input');
    const form = document.getElementById('chat-form');
    const submitBtn = document.getElementById('chat-submit');
    input.disabled = false;
    submitBtn.disabled = false;

    const lockChatAndShowSummary = () => {
      input.disabled = true;
      submitBtn.disabled = true;
      chipBtns.forEach(b => { b.disabled = true; });
      document.getElementById('chat-status').textContent = 'offline';

      const onMax = aiCfg.on_max_turns_reached || {};
      if (onMax.system_notice) addMsg('system', onMax.system_notice);
      if (onMax.show_episode_summary) {
        const cluesCount = Object.entries(state.flags)
          .filter(([k, v]) => v === true && (k.startsWith('achou_') || k.startsWith('inspecionou_')))
          .length;
        const rows = [
          `Desfecho: ${ending.title || ending.id} (${ending.tier || '-'})`,
          `Pistas encontradas: ${cluesCount}`,
          `Metricas finais — Confianca: ${state.metrics.confianca ?? 0} | Tensao: ${state.metrics.tensao ?? 0}`
        ];
        summaryEl.innerHTML = '';
        rows.forEach(line => {
          const d = document.createElement('div');
          d.textContent = line;
          summaryEl.appendChild(d);
        });
        summaryEl.style.display = 'flex';
      }
    };

    async function sendChat(rawText) {
      const text = rawText.trim();
      if (!text || isSending || state.chatTurnsUsed >= maxTurns) return;

      clearTimeout(openingTimer);
      showOpening();

      isSending = true;
      submitBtn.disabled = true;
      chipBtns.forEach(b => { b.disabled = true; });

      const historySnapshot = state.chatHistory.slice(-6);
      addMsg('user', text);
      state.chatHistory.push({ role: 'user', text });
      state.chatTurnsUsed++;
      input.value = '';
      playTone(520, 0.06, 'sine', 0.04);
      updateBadges();

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            ending_id: ending.id,
            base_system_prompt: aiCfg.base_system_prompt || '',
            style_rules: aiCfg.style_rules || [],
            ai_behavior_directive: ending.ai_behavior_directive || '',
            history: historySnapshot,
            metrics: state.metrics,
            flags: state.flags,
            current_turn: state.chatTurnsUsed,
            max_turns: maxTurns
          })
        });
        const data = await res.json();
        const reply = data.reply || '...';
        addMsg('bot', reply);
        state.chatHistory.push({ role: 'assistant', text: reply });
        playTone(380, 0.08, 'sine', 0.05);
        updateBadges();
      } catch (_) {
        addMsg('bot', 'Sinal perdido... tente novamente.');
      } finally {
        isSending = false;
        if (state.chatTurnsUsed < maxTurns) {
          submitBtn.disabled = false;
          chipBtns.forEach(b => { b.disabled = false; });
        }
      }

      if (state.chatTurnsUsed >= maxTurns) {
        lockChatAndShowSummary();
      }
    }

    form.onsubmit = (e) => {
      e.preventDefault();
      sendChat(input.value);
    };

    document.getElementById('btn-replay').onclick = () => {
      state.resetRun();
      goToScene(state.currentSceneId);
    };
  }

  return { start: () => goToScene(state.currentSceneId) };
}
