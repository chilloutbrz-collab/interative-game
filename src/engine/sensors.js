import { playTone } from './audio.js';

export function createSensorController({ viewport, btnGyro, btnRecenter, btnTorch, screenFlashEl, onPosition, onToast }) {
  let gyroActive = false;
  let baseAlpha = null, baseBeta = null;
  let baseAccX = null, baseAccY = null;
  let sensorMode = null;
  let gyroCheckTimeout = null;

  let targetX = 50, targetY = 50;
  let currentX = 50, currentY = 50;
  let rafId = null;
  const SMOOTHING = 0.14;

  let torchStream = null;
  let torchTrack = null;
  let torchOn = false;

  function triggerScreenFlash() {
    screenFlashEl.classList.add('on');
    setTimeout(() => screenFlashEl.classList.remove('on'), 110);
  }

  function startLightLoop() {
    if (rafId) return;
    const tick = () => {
      currentX += (targetX - currentX) * SMOOTHING;
      currentY += (targetY - currentY) * SMOOTHING;
      if (Math.abs(targetX - currentX) > 0.02 || Math.abs(targetY - currentY) > 0.02) {
        onPosition(currentX, currentY);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  function stopLightLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function recenter(silent = false) {
    baseAlpha = null;
    baseBeta = null;
    baseAccX = null;
    baseAccY = null;
    targetX = 50;
    targetY = 50;
    if (!silent) {
      playTone(660, 0.06, 'sine', 0.05);
      onToast('Posicao da lanterna centralizada na postura atual.');
    }
  }

  function handleOrientation(e) {
    if (!gyroActive || e.alpha === null || e.beta === null) return;
    if (sensorMode !== 'gyro') {
      sensorMode = 'gyro';
      clearTimeout(gyroCheckTimeout);
      btnGyro.textContent = 'Giroscopio: ON';
    }
    if (baseAlpha === null) {
      baseAlpha = e.alpha;
      baseBeta = e.beta;
    }
    const dAlpha = ((e.alpha - baseAlpha + 540) % 360) - 180;
    const dBeta = e.beta - baseBeta;
    targetX = Math.max(5, Math.min(95, 50 - (dAlpha / 30) * 50));
    targetY = Math.max(5, Math.min(95, 50 - (dBeta / 25) * 50));
  }

  function handleMotion(e) {
    if (!gyroActive || sensorMode === 'gyro') return;
    const acc = e.accelerationIncludingGravity;
    if (!acc || (acc.x === null && acc.y === null)) return;
    if (sensorMode !== 'accel') {
      sensorMode = 'accel';
      clearTimeout(gyroCheckTimeout);
      btnGyro.textContent = 'Acelerometro: ON';
    }
    if (baseAccX === null) {
      baseAccX = acc.x;
      baseAccY = acc.y;
    }
    const dX = acc.x - baseAccX;
    const dY = acc.y - baseAccY;
    targetX = Math.max(5, Math.min(95, 50 + (dX / 4) * 45));
    targetY = Math.max(5, Math.min(95, 50 - (dY / 4) * 45));
  }

  async function toggleGyro() {
    if (gyroActive) {
      stopGyro();
      return;
    }
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') {
          onToast('Permissao de movimento negada.');
          return;
        }
      }
      recenter(true);
      sensorMode = null;
      gyroActive = true;
      btnRecenter.style.display = 'block';
      window.addEventListener('deviceorientation', handleOrientation);
      window.addEventListener('devicemotion', handleMotion);
      btnGyro.classList.add('active');
      btnGyro.textContent = 'Detectando...';

      gyroCheckTimeout = setTimeout(() => {
        if (!sensorMode && gyroActive) {
          btnGyro.classList.remove('active');
          btnGyro.classList.add('warn');
          btnGyro.textContent = 'Sensor bloqueado';
          btnRecenter.style.display = 'none';
          onToast('Nenhum dado de movimento recebido. Verifique permissoes do site.');
        }
      }, 1000);
    } catch (_) {
      onToast('Erro ao ativar sensor de movimento.');
    }
  }

  function stopGyro() {
    gyroActive = false;
    sensorMode = null;
    clearTimeout(gyroCheckTimeout);
    window.removeEventListener('deviceorientation', handleOrientation);
    window.removeEventListener('devicemotion', handleMotion);
    btnRecenter.style.display = 'none';
    btnGyro.classList.remove('active', 'warn');
    btnGyro.textContent = 'Ativar Giroscopio';
  }

  async function setTorchState(on) {
    if (!torchTrack) return false;
    try {
      await torchTrack.applyConstraints({ advanced: [{ torch: on }] });
      torchOn = on;
      return true;
    } catch (_) {
      return false;
    }
  }

  async function toggleTorch() {
    if (torchOn) {
      stopTorch();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      btnTorch.classList.add('warn');
      btnTorch.textContent = 'LED: Flash Tela';
      triggerScreenFlash();
      onToast('LED indisponivel neste navegador. Usando flash na tela.');
      return;
    }
    try {
      torchStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } });
      torchTrack = torchStream.getVideoTracks()[0];
      const caps = torchTrack.getCapabilities ? torchTrack.getCapabilities() : {};
      if (!caps.torch) {
        stopTorch();
        btnTorch.classList.add('warn');
        btnTorch.textContent = 'LED: Flash Tela';
        triggerScreenFlash();
        onToast('Aparelho/navegador nao libera o LED. Usando flash na tela.');
        return;
      }
      await setTorchState(true);
      btnTorch.classList.remove('warn');
      btnTorch.classList.add('active');
      btnTorch.textContent = 'LED Real: ON';
      onToast('Lanterna fisica ativada!');
    } catch (_) {
      stopTorch();
      btnTorch.classList.add('warn');
      btnTorch.textContent = 'LED: Negado';
      onToast('Camera nao autorizada para controlar o LED.');
    }
  }

  function stopTorch() {
    if (torchTrack) {
      try { torchTrack.applyConstraints({ advanced: [{ torch: false }] }); } catch (_) {}
      torchTrack.stop();
      torchTrack = null;
    }
    if (torchStream) {
      torchStream.getTracks().forEach(t => t.stop());
      torchStream = null;
    }
    torchOn = false;
    btnTorch.classList.remove('active');
    btnTorch.textContent = 'Ligar LED Real';
  }

  function setPointer(clientX, clientY) {
    const rect = viewport.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, clientY - rect.top));
    targetX = (x / rect.width) * 100;
    targetY = (y / rect.height) * 100;
    startLightLoop();
  }

  btnGyro.addEventListener('click', toggleGyro);
  btnRecenter.addEventListener('click', () => recenter(false));
  btnTorch.addEventListener('click', toggleTorch);

  return {
    startLightLoop,
    stopLightLoop,
    stopGyro,
    stopTorch,
    setPointer,
    setTorchState,
    triggerScreenFlash,
    isTorchOn: () => torchOn,
    hasTorchTrack: () => Boolean(torchTrack),
    resetPosition: () => { targetX = 50; targetY = 50; currentX = 50; currentY = 50; }
  };
}
