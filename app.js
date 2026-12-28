(() => {
  'use strict';

  /* ==============================
     CONFIG & DEFAULTS
  ============================== */
  const STORAGE_KEY = 'maya_settings_v2';
  const HISTORY_KEY = 'maya_history_v1';
  const ORB_IMAGE_KEY = 'maya_orb_image_v1';

  const DEFAULT_SETTINGS = {
    provider: 'demo', // 'demo' | 'gemini' | 'openai'
    apiKey: '',
    model: 'gemini-3.5-flash-lite',
    baseUrl: 'https://api.openai.com/v1',
    theme: 'aurora', // 'aurora' | 'emerald' | 'amber'
    persona: 'calm', // 'calm' | 'concise' | 'coach'
    dialect: 'ar-EG', // 'ar-EG' | 'ar-SA' | 'en-US'
    memory: '',
    autoSpeak: true,
    muted: false,
    voiceURI: '',
    rate: 1.0
  };

  const ORB_PALETTES = {
    aurora: {
      c1: [82, 162, 188],   // ocean teal
      c2: [226, 194, 146],  // champagne gold
      c3: [178, 102, 118],  // smoked rosewood
      rim: [244, 238, 228],
      aura: [74, 144, 170]
    },
    emerald: {
      c1: [70, 162, 130],   // jade emerald
      c2: [218, 200, 158],  // pale gold
      c3: [58, 118, 136],   // slate aqua
      rim: [236, 244, 238],
      aura: [58, 138, 114]
    },
    amber: {
      c1: [204, 140, 86],   // burnished amber
      c2: [242, 214, 176],  // ivory champagne
      c3: [158, 82, 92],    // espresso rose
      rim: [248, 238, 226],
      aura: [182, 120, 74]
    }
  };

  const PROVIDER_DEFAULTS = {
    gemini: { model: 'gemini-3.5-flash-lite', hint: 'ممتاز ومجاني للاستخدام الشخصي. هات مفتاح من Google AI Studio (aistudio.google.com/apikey) وحطه هنا.' },
    openai: { model: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1', hint: 'يشتغل مع OpenAI أو Groq أو OpenRouter أو أي سيرفر محلي متوافق زي Ollama.' },
    demo: { hint: 'وضع تجريبي فوري بدون مفتاح API. لتشغيل الذكاء الكامل وفهم الصور والملفات، اختر Gemini أو OpenAI وأضف مفتاحك الخاص.' }
  };

  const PERSONA_PROMPTS = {
    calm: 'أنتِ "مايا"، مساعدة صوتية ذكية، هادئة، رايقة، وأنيقة. بتتكلمي بذوق ولطف ووضوح بدون مبالغة أو حشو.',
    concise: 'أنتِ "مايا"، مساعدة صوتية ذكية ومختصرة جداً. ردودك دقيقة ومباشرة وتوصل الفكرة في جملتين أو تلاتة.',
    coach: 'أنتِ "مايا"، مساعدة عملية ومنظمة تساعد المستخدم يرتب أفكاره ويقسم مهامه لخطوات بسيطة وواضحة.'
  };

  const DIALECT_PROMPTS = {
    'ar-EG': 'ردّي دايماً باللهجة المصرية الراقية والطبيعية والبسيطة، إلا لو طلب المستخدم لغة تانية.',
    'ar-SA': 'أجيبي دائماً باللغة العربية الفصحى السلسة والراقية والطبيعية.',
    'en-US': 'Always respond in natural, calm, refined English unless asked otherwise.'
  };

  /* ==============================
     STATE
  ============================== */
  let settings = loadSettings();
  let messages = loadHistory();
  let appState = 'idle'; // 'idle' | 'listening' | 'thinking' | 'speaking'
  let currentView = 'voice'; // 'voice' | 'chat'
  let pendingAttachment = null; // { kind: 'image'|'pdf'|'text', name, mimeType, base64?, dataUrl?, text?, sizeLabel }

  let recognition = null;
  let isRecognizing = false;
  let lastTranscript = '';
  let toastTimer = null;

  // Custom optional image inside the orb
  let customOrbImg = null;
  let customOrbImgLoaded = false;

  // Live audio reactivity
  let audioCtx = null;
  let analyser = null;
  let micStream = null;
  let micDataArray = null;
  let audioLevel = 0;

  /* ==============================
     DOM REFS
  ============================== */
  const $ = (id) => document.getElementById(id);

  const el = {
    providerBadge: $('providerBadge'),
    toggleViewBtn: $('toggleViewBtn'),
    openSettingsBtn: $('openSettingsBtn'),
    voiceStage: $('voiceStage'),
    chatStage: $('chatStage'),

    orbTrigger: $('orbTrigger'),
    orbCanvas: $('mayaOrb'),
    statusLabel: $('statusLabel'),
    liveUserCaption: $('liveUserCaption'),
    liveMayaCaption: $('liveMayaCaption'),
    suggestionsRow: $('suggestionsRow'),

    muteBtn: $('muteBtn'),
    muteIconOn: $('muteIconOn'),
    muteIconOff: $('muteIconOff'),
    micBtn: $('micBtn'),
    micIcon: $('micIcon'),
    stopIcon: $('stopIcon'),
    openTypeBtn: $('openTypeBtn'),

    chatCount: $('chatCount'),
    clearChatBtn: $('clearChatBtn'),
    messagesList: $('messagesList'),
    attachmentPreview: $('attachmentPreview'),
    attThumb: $('attThumb'),
    attName: $('attName'),
    attMeta: $('attMeta'),
    attRemoveBtn: $('attRemoveBtn'),
    chatFileInput: $('chatFileInput'),
    composerForm: $('composerForm'),
    composerMicBtn: $('composerMicBtn'),
    textInput: $('textInput'),

    settingsOverlay: $('settingsOverlay'),
    closeSettingsBtn: $('closeSettingsBtn'),
    providerSegments: $('providerSegments'),
    providerHint: $('providerHint'),
    apiConfigGroup: $('apiConfigGroup'),
    apiKeyInput: $('apiKeyInput'),
    toggleKeyVisBtn: $('toggleKeyVisBtn'),
    modelInput: $('modelInput'),
    baseUrlGroup: $('baseUrlGroup'),
    baseUrlInput: $('baseUrlInput'),
    testApiBtn: $('testApiBtn'),
    apiTestStatus: $('apiTestStatus'),
    themeSwatches: $('themeSwatches'),
    orbImageInput: $('orbImageInput'),
    clearOrbImageBtn: $('clearOrbImageBtn'),
    personaSegments: $('personaSegments'),
    dialectSegments: $('dialectSegments'),
    memoryInput: $('memoryInput'),
    autoSpeakToggle: $('autoSpeakToggle'),
    voiceSelect: $('voiceSelect'),
    rateSlider: $('rateSlider'),
    rateReadout: $('rateReadout'),
    testVoiceBtn: $('testVoiceBtn'),
    exportChatBtn: $('exportChatBtn'),
    resetAllBtn: $('resetAllBtn'),

    toast: $('toast')
  };

  /* ==============================
     STORAGE HELPERS (localStorage + IndexedDB backup)
  ============================== */
  const IDB_NAME = 'maya_local_db';
  const IDB_STORE = 'kv';

  function idbOpen() {
    return new Promise((resolve) => {
      if (!('indexedDB' in window)) return resolve(null);
      try {
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async function idbSet(key, value) {
    const db = await idbOpen();
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(value, key);
    } catch { /* noop */ }
  }

  async function idbGet(key) {
    const db = await idbOpen();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('maya_settings_v1');
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
      if (parsed.model === 'gemini-2.5-flash') parsed.model = 'gemini-3.5-flash-lite';
      return parsed;
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch { /* noop */ }
    idbSet(STORAGE_KEY, settings);
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(HISTORY_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveHistory() {
    const trimmed = messages.slice(-250);
    const lite = trimmed.slice(-60).map((m) => ({
      role: m.role,
      content: m.content,
      time: m.time,
      attachmentName: m.attachmentName || '',
      attachmentKind: m.attachmentKind || ''
    }));
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(lite)); } catch { /* noop */ }
    idbSet(HISTORY_KEY, trimmed);
  }

  function loadCustomOrbImage() {
    try {
      const dataUrl = localStorage.getItem(ORB_IMAGE_KEY);
      if (dataUrl) applyOrbImageDataUrl(dataUrl);
    } catch { /* noop */ }
  }

  function applyOrbImageDataUrl(dataUrl) {
    const img = new Image();
    img.onload = () => {
      customOrbImg = img;
      customOrbImgLoaded = true;
    };
    img.src = dataUrl;
  }

  function applyTheme(themeName) {
    const valid = ORB_PALETTES[themeName] ? themeName : 'aurora';
    settings.theme = valid;
    document.documentElement.setAttribute('data-theme', valid);
    if (el.themeSwatches) {
      el.themeSwatches.querySelectorAll('.palette-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.theme === valid);
      });
    }
  }

  /* ==============================
     DEEP LIQUID-GLASS JEWEL ORB
  ============================== */
  const orbCtx = el.orbCanvas.getContext('2d');
  let orbPhase = 0;
  let smoothEnergy = 0;

  function resizeOrbCanvas() {
    const rect = el.orbTrigger.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = Math.max(220, Math.round(rect.width));
    el.orbCanvas.width = size * dpr;
    el.orbCanvas.height = size * dpr;
    orbCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function sampleAudioLevel() {
    if (appState === 'listening' && analyser && micDataArray) {
      analyser.getByteFrequencyData(micDataArray);
      let sum = 0;
      for (let i = 0; i < micDataArray.length; i++) sum += micDataArray[i];
      audioLevel = Math.min(1, sum / (micDataArray.length * 115));
    } else if (appState === 'listening') {
      audioLevel = 0.28 + 0.16 * Math.sin(orbPhase * 3.1) + 0.09 * Math.sin(orbPhase * 5.7);
    } else if (appState === 'speaking') {
      audioLevel = 0.36 + 0.24 * Math.abs(Math.sin(orbPhase * 4.4)) + 0.12 * Math.sin(orbPhase * 7.2);
    } else if (appState === 'thinking') {
      audioLevel = 0.19 + 0.08 * Math.sin(orbPhase * 2.6);
    } else {
      audioLevel = 0.04;
    }
    smoothEnergy += (audioLevel - smoothEnergy) * 0.12;
  }

  function drawOrganicCircle(ctx, cx, cy, baseR, amp, phase, lobes, offset) {
    ctx.beginPath();
    const steps = 124;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const w =
        Math.sin(a * lobes + phase + offset) * 0.55 +
        Math.sin(a * (lobes + 2) - phase * 1.25 + offset) * 0.3 +
        Math.cos(a * (lobes - 1) + phase * 0.7) * 0.15;
      const r = baseR + w * amp;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function rgba(rgb, a) {
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a})`;
  }

  function renderOrb() {
    orbPhase += appState === 'thinking' ? 0.028 : appState === 'speaking' ? 0.032 : appState === 'listening' ? 0.024 : 0.011;
    sampleAudioLevel();

    const pal = ORB_PALETTES[settings.theme] || ORB_PALETTES.aurora;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = el.orbCanvas.width / dpr;
    const h = el.orbCanvas.height / dpr;
    const cx = w / 2;
    const cy = h / 2;
    const minDim = Math.min(w, h);
    const breath = Math.sin(orbPhase * 1.35) * (minDim * 0.008);
    const baseR = minDim * 0.31 + breath + smoothEnergy * (minDim * 0.03);

    orbCtx.clearRect(0, 0, w, h);

    // 1. Deep colored halo radiating gently behind the obsidian glass sphere
    const auraR = baseR * (1.72 + smoothEnergy * 0.4);
    const aura = orbCtx.createRadialGradient(cx, cy, baseR * 0.4, cx, cy, auraR);
    aura.addColorStop(0, rgba(pal.aura, 0.28 + smoothEnergy * 0.18));
    aura.addColorStop(0.45, rgba(pal.c3, 0.11 + smoothEnergy * 0.09));
    aura.addColorStop(0.75, rgba(pal.c2, 0.04 + smoothEnergy * 0.04));
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    orbCtx.fillStyle = aura;
    orbCtx.beginPath();
    orbCtx.arc(cx, cy, auraR, 0, Math.PI * 2);
    orbCtx.fill();

    // 2. Hairline acoustic orbital rings
    const ringCount = appState === 'idle' ? 2 : 3;
    for (let i = 0; i < ringCount; i++) {
      const progress = ((orbPhase * (appState === 'thinking' ? 0.34 : 0.2) + i * (1 / ringCount)) % 1);
      const ringR = baseR * (1.07 + progress * 0.56 + smoothEnergy * 0.14);
      const alpha = (1 - progress) * (appState === 'idle' ? 0.14 : 0.32 + smoothEnergy * 0.18);
      const ringColor = i % 2 === 0 ? pal.c2 : pal.c1;
      orbCtx.strokeStyle = rgba(ringColor, alpha);
      orbCtx.lineWidth = 1;
      drawOrganicCircle(orbCtx, cx, cy, ringR, smoothEnergy * 5 + 1.4, orbPhase * 1.25, 4, i * 1.9);
      orbCtx.stroke();
    }

    // 3. Main glass sphere clip
    const sphereAmp = appState === 'idle' ? 1.5 : 2.6 + smoothEnergy * 7.5;
    orbCtx.save();
    drawOrganicCircle(orbCtx, cx, cy, baseR, sphereAmp, orbPhase * 1.08, 3, 0);
    orbCtx.clip();

    if (customOrbImgLoaded && customOrbImg) {
      // Optional user photo nicely centered inside the glass orb
      const iw = customOrbImg.width;
      const ih = customOrbImg.height;
      const side = Math.min(iw, ih);
      const sx = (iw - side) / 2;
      const sy = (ih - side) * 0.3;
      const scale = 1.04 + smoothEnergy * 0.03;
      orbCtx.drawImage(
        customOrbImg,
        sx, sy, side, side,
        cx - baseR * scale, cy - baseR * scale, baseR * 2 * scale, baseR * 2 * scale
      );
      // Soft dark atmospheric vignette over photo so glass rim blends luxuriously
      const vig = orbCtx.createRadialGradient(cx, cy, baseR * 0.45, cx, cy, baseR * 1.08);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(0.75, 'rgba(4,5,8,0.22)');
      vig.addColorStop(1, 'rgba(4,5,8,0.68)');
      orbCtx.fillStyle = vig;
      orbCtx.fillRect(cx - baseR * 1.2, cy - baseR * 1.2, baseR * 2.4, baseR * 2.4);
    } else {
      // Velvety obsidian core
      const coreGrad = orbCtx.createRadialGradient(cx, cy, baseR * 0.08, cx, cy, baseR * 1.1);
      coreGrad.addColorStop(0, '#0a0d12');
      coreGrad.addColorStop(0.65, '#07080b');
      coreGrad.addColorStop(1, '#14171f');
      orbCtx.fillStyle = coreGrad;
      orbCtx.fillRect(cx - baseR * 1.4, cy - baseR * 1.4, baseR * 2.8, baseR * 2.8);

      // Swirling internal luminous silk pools (additive screen blending)
      orbCtx.globalCompositeOperation = 'screen';

      const drawPool = (ox, oy, radius, color, alpha) => {
        const g = orbCtx.createRadialGradient(ox, oy, radius * 0.05, ox, oy, radius);
        g.addColorStop(0, rgba(color, alpha));
        g.addColorStop(0.45, rgba(color, alpha * 0.48));
        g.addColorStop(1, rgba(color, 0));
        orbCtx.fillStyle = g;
        orbCtx.beginPath();
        orbCtx.arc(ox, oy, radius, 0, Math.PI * 2);
        orbCtx.fill();
      };

      const swirl = orbPhase * 0.72;
      drawPool(
        cx + Math.cos(swirl) * baseR * 0.36,
        cy + Math.sin(swirl * 1.1) * baseR * 0.28,
        baseR * (0.95 + smoothEnergy * 0.22),
        pal.c1,
        0.58 + smoothEnergy * 0.22
      );
      drawPool(
        cx + Math.cos(swirl + 2.2) * baseR * 0.34,
        cy + Math.sin(swirl * 0.85 + 2.1) * baseR * 0.34,
        baseR * (0.88 + smoothEnergy * 0.18),
        pal.c2,
        0.52 + smoothEnergy * 0.22
      );
      drawPool(
        cx + Math.cos(swirl + 4.3) * baseR * 0.38,
        cy + Math.sin(swirl * 1.25 + 4.2) * baseR * 0.26,
        baseR * (0.82 + smoothEnergy * 0.2),
        pal.c3,
        0.48 + smoothEnergy * 0.18
      );

      // Delicate silky internal ribbons
      for (let rIdx = 0; rIdx < 3; rIdx++) {
        orbCtx.save();
        orbCtx.translate(cx, cy);
        orbCtx.rotate(orbPhase * (0.28 + rIdx * 0.11) + rIdx * 1.4);
        orbCtx.strokeStyle = rgba(rIdx === 0 ? pal.c1 : rIdx === 1 ? pal.c2 : pal.c3, 0.32 + smoothEnergy * 0.28);
        orbCtx.lineWidth = 1.6 + smoothEnergy * 1.6;
        orbCtx.beginPath();
        orbCtx.ellipse(0, 0, baseR * (0.78 - rIdx * 0.12), baseR * (0.34 + Math.sin(orbPhase + rIdx) * 0.12), 0, 0, Math.PI * 2);
        orbCtx.stroke();
        orbCtx.restore();
      }

      // Deep dark center pupil contrast for sculptural depth
      orbCtx.globalCompositeOperation = 'source-over';
      const innerDepth = orbCtx.createRadialGradient(
        cx + Math.cos(swirl * 0.5) * baseR * 0.08,
        cy + Math.sin(swirl * 0.5) * baseR * 0.08,
        baseR * 0.04,
        cx,
        cy,
        baseR * 0.56
      );
      innerDepth.addColorStop(0, 'rgba(3, 4, 7, 0.62)');
      innerDepth.addColorStop(1, 'rgba(3, 4, 7, 0)');
      orbCtx.fillStyle = innerDepth;
      orbCtx.beginPath();
      orbCtx.arc(cx, cy, baseR * 0.58, 0, Math.PI * 2);
      orbCtx.fill();
    }

    // 4. Crisp top-left glass crescent specular reflection
    const specGrad = orbCtx.createRadialGradient(
      cx - baseR * 0.38, cy - baseR * 0.42, baseR * 0.02,
      cx - baseR * 0.22, cy - baseR * 0.24, baseR * 0.72
    );
    specGrad.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
    specGrad.addColorStop(0.32, 'rgba(255, 255, 255, 0.08)');
    specGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    orbCtx.fillStyle = specGrad;
    orbCtx.fillRect(cx - baseR * 1.2, cy - baseR * 1.2, baseR * 2.4, baseR * 2.4);

    // Subtle bottom inner bounce tint
    const bounce = orbCtx.createRadialGradient(
      cx + baseR * 0.28, cy + baseR * 0.58, baseR * 0.02,
      cx + baseR * 0.2, cy + baseR * 0.5, baseR * 0.65
    );
    bounce.addColorStop(0, rgba(pal.c2, 0.28));
    bounce.addColorStop(1, 'rgba(0,0,0,0)');
    orbCtx.fillStyle = bounce;
    orbCtx.fillRect(cx - baseR * 1.2, cy - baseR * 1.2, baseR * 2.4, baseR * 2.4);

    orbCtx.restore();

    // 5. Razor-sharp glass rim highlight
    drawOrganicCircle(orbCtx, cx, cy, baseR, sphereAmp, orbPhase * 1.08, 3, 0);
    const rimGrad = orbCtx.createLinearGradient(cx - baseR, cy - baseR, cx + baseR, cy + baseR);
    rimGrad.addColorStop(0, rgba(pal.rim, 0.46));
    rimGrad.addColorStop(0.38, rgba(pal.c1, 0.26));
    rimGrad.addColorStop(0.68, rgba(pal.c3, 0.22));
    rimGrad.addColorStop(1, rgba(pal.c2, 0.38));
    orbCtx.strokeStyle = rimGrad;
    orbCtx.lineWidth = 1.2;
    orbCtx.stroke();

    requestAnimationFrame(renderOrb);
  }

  /* ==============================
     MICROPHONE REACTIVITY
  ============================== */
  async function startMicMeter() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
      const source = audioCtx.createMediaStreamSource(micStream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.75;
      source.connect(analyser);
      micDataArray = new Uint8Array(analyser.frequencyBinCount);
    } catch { /* fallback to synthetic pulse */ }
  }

  function stopMicMeter() {
    if (micStream) {
      micStream.getTracks().forEach((t) => t.stop());
      micStream = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    analyser = null;
    micDataArray = null;
  }

  /* ==============================
     UI STATE HELPERS
  ============================== */
  function setAppState(next) {
    appState = next;
    el.micBtn.classList.toggle('listening', next === 'listening');
    el.micBtn.classList.toggle('speaking', next === 'speaking');
    el.composerMicBtn.classList.toggle('listening', next === 'listening');

    const active = next !== 'idle';
    el.micIcon.classList.toggle('hidden', active);
    el.stopIcon.classList.toggle('hidden', !active);
    el.statusLabel.classList.toggle('active', active);

    const labels = {
      idle: 'اضغط على الدائرة وتكلم',
      listening: 'بسمعك...',
      thinking: 'بفكر...',
      speaking: 'مايا بتتكلم...'
    };
    el.statusLabel.textContent = labels[next] || labels.idle;
  }

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add('hidden'), 2800);
  }

  function setView(view) {
    currentView = view;
    const isChat = view === 'chat';
    el.voiceStage.classList.toggle('hidden', isChat);
    el.chatStage.classList.toggle('hidden', !isChat);
    el.toggleViewBtn.classList.toggle('active', isChat);
    if (isChat) {
      renderMessages();
      scrollMessagesToBottom();
    }
  }

  function updateProviderBadge() {
    const names = {
      demo: 'وضع تجريبي',
      gemini: settings.apiKey ? 'Gemini • متصل' : 'Gemini • أضف المفتاح',
      openai: settings.apiKey ? (settings.baseUrl.includes('localhost') || settings.baseUrl.includes('127.0.0.1') ? 'سيرفر محلي' : 'OpenAI • متصل') : 'OpenAI • أضف المفتاح'
    };
    el.providerBadge.textContent = names[settings.provider] || 'وضع تجريبي';
  }

  function updateMuteUI() {
    el.muteBtn.classList.toggle('muted', settings.muted);
    el.muteIconOn.classList.toggle('hidden', settings.muted);
    el.muteIconOff.classList.toggle('hidden', !settings.muted);
  }

  /* ==============================
     SPEECH RECOGNITION (STT)
  ============================== */
  function getSpeechRecognitionCtor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  function stopSpeaking() {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (appState === 'speaking') setAppState('idle');
  }

  function stopListening() {
    if (recognition && isRecognizing) {
      try { recognition.stop(); } catch { /* noop */ }
    }
    isRecognizing = false;
    stopMicMeter();
    if (appState === 'listening') setAppState('idle');
  }

  function primeSpeechSynthesis() {
    if (!('speechSynthesis' in window)) return;
    try {
      const unlock = new SpeechSynthesisUtterance('');
      unlock.volume = 0;
      window.speechSynthesis.speak(unlock);
    } catch { /* noop */ }
  }

  async function startListening() {
    primeSpeechSynthesis();
    stopSpeaking();

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      showToast('المتصفح مش بيدعم الميكروفون، اكتب رسالتك هنا');
      setView('chat');
      setTimeout(() => el.textInput.focus(), 180);
      return;
    }

    lastTranscript = '';
    el.liveUserCaption.textContent = '';

    recognition = new Ctor();
    recognition.lang = settings.dialect || 'ar-EG';
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      isRecognizing = true;
      setAppState('listening');
      startMicMeter();
    };

    recognition.onresult = (event) => {
      let interim = '';
      let finalStr = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalStr += transcript;
        else interim += transcript;
      }
      const shown = (finalStr || interim).trim();
      if (shown) {
        lastTranscript = shown;
        if (currentView === 'voice') el.liveUserCaption.textContent = `«${shown}»`;
        else el.textInput.value = shown;
      }
    };

    recognition.onerror = (event) => {
      isRecognizing = false;
      stopMicMeter();
      setAppState('idle');
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        showToast('اسمح بالمايك من إعدادات Safari عشان تسمعك');
      } else if (event.error === 'no-speech') {
        showToast('مسمعتش صوت.. جرب تاني');
      }
    };

    recognition.onend = () => {
      isRecognizing = false;
      stopMicMeter();
      const text = lastTranscript.trim();
      lastTranscript = '';
      if (text) {
        if (currentView === 'chat') el.textInput.value = '';
        handleUserMessage(text);
      } else if (appState === 'listening') {
        setAppState('idle');
      }
    };

    try {
      recognition.start();
    } catch {
      showToast('اضغط تاني للتحدث');
      setAppState('idle');
    }
  }

  function handlePrimaryVoiceAction() {
    if (appState === 'listening') stopListening();
    else if (appState === 'speaking') stopSpeaking();
    else if (appState === 'idle') startListening();
  }

  /* ==============================
     SPEECH SYNTHESIS (TTS)
  ============================== */
  let availableVoices = [];

  function populateVoices() {
    if (!('speechSynthesis' in window)) return;
    availableVoices = window.speechSynthesis.getVoices() || [];
    const current = settings.voiceURI;
    el.voiceSelect.innerHTML = '';

    const autoOpt = document.createElement('option');
    autoOpt.value = '';
    autoOpt.textContent = 'تلقائي (أفضل صوت مناسب)';
    el.voiceSelect.appendChild(autoOpt);

    const sorted = [...availableVoices].sort((a, b) => {
      const aAr = a.lang.toLowerCase().startsWith('ar') ? 0 : 1;
      const bAr = b.lang.toLowerCase().startsWith('ar') ? 0 : 1;
      return aAr - bAr || a.name.localeCompare(b.name);
    });

    sorted.forEach((v) => {
      const opt = document.createElement('option');
      opt.value = v.voiceURI;
      opt.textContent = `${v.name} (${v.lang})`;
      el.voiceSelect.appendChild(opt);
    });

    el.voiceSelect.value = current || '';
  }

  function pickBestVoice() {
    if (!availableVoices.length) availableVoices = window.speechSynthesis.getVoices() || [];
    if (settings.voiceURI) {
      const found = availableVoices.find((v) => v.voiceURI === settings.voiceURI);
      if (found) return found;
    }
    const targetLang = (settings.dialect || 'ar-EG').toLowerCase();
    return (
      availableVoices.find((v) => v.lang.toLowerCase() === targetLang) ||
      availableVoices.find((v) => v.lang.toLowerCase().startsWith(targetLang.slice(0, 2))) ||
      null
    );
  }

  function cleanForSpeech(text) {
    return text.replace(/```[\s\S]*?```/g, ' ').replace(/[*_`#>~]+/g, '').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();
  }

  function speakText(text, force = false) {
    if (!('speechSynthesis' in window)) return;
    if (!force && (settings.muted || !settings.autoSpeak)) return;
    const clean = cleanForSpeech(text);
    if (!clean) return;

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    const voice = pickBestVoice();
    if (voice) utter.voice = voice;
    utter.lang = voice ? voice.lang : settings.dialect;
    utter.rate = Number(settings.rate) || 1.0;
    utter.pitch = 1.03;

    utter.onstart = () => setAppState('speaking');
    utter.onend = () => { if (appState === 'speaking') setAppState('idle'); };
    utter.onerror = () => { if (appState === 'speaking') setAppState('idle'); };

    try { window.speechSynthesis.speak(utter); } catch { setAppState('idle'); }
  }

  /* ==============================
     AI SYSTEM PROMPT & PROVIDERS
  ============================== */
  function buildSystemPrompt() {
    const persona = PERSONA_PROMPTS[settings.persona] || PERSONA_PROMPTS.calm;
    const dialect = DIALECT_PROMPTS[settings.dialect] || DIALECT_PROMPTS['ar-EG'];
    const nowStr = new Date().toLocaleString('ar-EG', { dateStyle: 'full', timeStyle: 'short' });
    const parts = [
      persona,
      dialect,
      'خلي كلامك مناسب للقراءة الصوتية (بدون رموز ماركداون أو قوائم طويلة إلا لو المستخدم طلب).',
      'التزم دايماً بالأمان واللطف وما تساعدش في أي محتوى ضار أو خطير.',
      `الوقت والتاريخ الحالي: ${nowStr}.`
    ];
    if (settings.memory.trim()) {
      parts.push(`معلومات مهمة يفضل تفتكريها عن المستخدم:\n${settings.memory.trim()}`);
    }
    return parts.join('\n');
  }

  function formatApiError(err, status) {
    const raw = (err?.message || '').trim();
    if (/failed to fetch|networkerror|load failed/i.test(raw)) {
      return 'المتصفح منع الاتصال الخارجي بالـ API (لو فاتح المعاينة جوه الشات، افتح التطبيق من رابط https على Safari على الآيفون).';
    }
    if (status === 401 || /api key not valid|invalid.*key|unauthenticated/i.test(raw)) {
      return 'مفتاح الـ API غير صحيح أو لسه بيتفعل (استنى دقيقة وجرب تاني أو راجع المفتاح من Google AI Studio).';
    }
    if (status === 403 || /permission|restricted|blocked/i.test(raw)) {
      return 'المفتاح ده مقفول أو مقيّد — اعمل مفتاح جديد من Google AI Studio وتأكد إنه مخصص لـ Gemini API.';
    }
    if (status === 404 || /not found/i.test(raw)) {
      return 'اسم الموديل غير موجود — جرب gemini-3.5-flash-lite أو gemini-3.6-flash.';
    }
    if (status === 429 || /quota|rate limit/i.test(raw)) {
      return 'وصلت لحد الاستخدام المؤقت للـ API — استنى شوية وجرب تاني.';
    }
    return raw || `خطأ في الاتصال (${status || 'غير معروف'})`;
  }

  async function askGemini(history, attachment) {
    if (!settings.apiKey.trim()) throw new Error('أضف مفتاح Gemini API من الإعدادات الأول');
    const model = (settings.model || 'gemini-3.5-flash-lite').trim();
    const key = settings.apiKey.trim();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;

    // Exclude error placeholders & enforce alternating user/model turns ending with user
    const cleanHist = history.filter((m) => !m.isError && (m.role === 'user' || m.role === 'assistant')).slice(-16);
    const merged = [];
    cleanHist.forEach((m, idx) => {
      const role = m.role === 'assistant' ? 'model' : 'user';
      const isLast = idx === cleanHist.length - 1 && m.role === 'user';
      const parts = [];
      let textContent = m.content || '';
      if (isLast && attachment) {
        if (attachment.kind === 'text' && attachment.text) {
          textContent = `${textContent ? textContent + '\n\n' : ''}محتوى الملف (${attachment.name}):\n${attachment.text.slice(0, 24000)}`;
        } else if ((attachment.kind === 'image' || attachment.kind === 'pdf') && attachment.base64) {
          parts.push({ inline_data: { mime_type: attachment.mimeType, data: attachment.base64 } });
        }
      }
      parts.push({ text: textContent || 'اشرح المرفق ده بإيجاز ووضوح.' });
      if (!merged.length && role === 'model') return;
      if (merged.length && merged[merged.length - 1].role === role) {
        merged[merged.length - 1].parts.push(...parts);
      } else {
        merged.push({ role, parts });
      }
    });

    const bodyPayload = {
      system_instruction: { parts: [{ text: buildSystemPrompt() }] },
      contents: merged,
      generationConfig: { maxOutputTokens: 900 }
    };

    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': key
        },
        body: JSON.stringify(bodyPayload)
      });
    } catch (netErr) {
      throw new Error(formatApiError(netErr));
    }

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(formatApiError({ message: errData?.error?.message }, res.status));
    }
    const data = await res.json();
    const reply = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
    if (!reply) throw new Error('مافيش رد واضح وصل من Gemini');
    return reply;
  }

  async function askOpenAI(history, attachment) {
    const base = (settings.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const isLocal = base.includes('localhost') || base.includes('127.0.0.1');
    if (!settings.apiKey.trim() && !isLocal) throw new Error('أضف مفتاح API من الإعدادات الأول');
    const model = (settings.model || 'gpt-4o-mini').trim();
    const headers = { 'Content-Type': 'application/json' };
    if (settings.apiKey.trim()) headers.Authorization = `Bearer ${settings.apiKey.trim()}`;

    const recent = history.slice(-16);
    const apiMessages = [
      { role: 'system', content: buildSystemPrompt() },
      ...recent.map((m, idx) => {
        const isLast = idx === recent.length - 1 && m.role === 'user';
        if (isLast && attachment) {
          if (attachment.kind === 'image' && attachment.dataUrl) {
            return {
              role: 'user',
              content: [
                { type: 'text', text: m.content || 'اشرح الصورة دي بإيجاز ووضوح.' },
                { type: 'image_url', image_url: { url: attachment.dataUrl } }
              ]
            };
          }
          if (attachment.kind === 'text' && attachment.text) {
            return {
              role: 'user',
              content: `${m.content ? m.content + '\n\n' : ''}محتوى الملف (${attachment.name}):\n${attachment.text.slice(0, 24000)}`
            };
          }
          if (attachment.kind === 'pdf') {
            return {
              role: 'user',
              content: `${m.content || ''}\n[أرفق المستخدم ملف PDF باسم ${attachment.name} — لقراءة ملفات PDF مباشرة استخدم Gemini API من الإعدادات.]`
            };
          }
        }
        return { role: m.role, content: m.content };
      })
    ];

    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, messages: apiMessages })
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData?.error?.message || `خطأ في الاتصال (${res.status})`);
    }
    const data = await res.json();
    const reply = data?.choices?.[0]?.message?.content?.trim();
    if (!reply) throw new Error('مافيش رد واضح وصل من السيرفر');
    return reply;
  }

  /* ==============================
     SMART AUTO-MEMORY EXTRACTION
  ============================== */
  function autoCaptureMemory(text) {
    const clean = text.trim();
    const patterns = [
      /(?:افتكري|افتكر|تذكري|تذكر|احفظي|احفظ|سجلي|سجل)\s+(?:إني|اني|إن|ان|ده|إننا|اننا)?\s*(.{3,120})/i,
      /(?:remember(?:\s+that)?)\s+(.{3,120})/i,
      /(?:^|[،,.]\s*)(اسمي\s+[^\s،,.]{2,30})/i,
      /(?:^|[،,.]\s*)(my name is\s+[A-Za-z\u0600-\u06FF]{2,30})/i
    ];
    for (const re of patterns) {
      const m = clean.match(re);
      if (m && m[1]) {
        const fact = m[1].replace(/[.،]+$/, '').trim();
        if (!fact) return null;
        const current = (settings.memory || '').trim();
        if (!current.includes(fact)) {
          settings.memory = current ? `${current}\n- ${fact}` : `- ${fact}`;
          saveSettings();
          if (el.memoryInput) el.memoryInput.value = settings.memory;
          showToast('تم الحفظ في ذاكرة مايا');
        }
        return fact;
      }
    }
    return null;
  }

  function extractNameFromMemory() {
    const m = settings.memory.match(/اسمي\s+([^\s،,.]+)/);
    return m ? m[1] : '';
  }

  function safeMathEval(text) {
    const normalized = text.replace(/[×x]/gi, '*').replace(/÷/g, '/').replace(/,/g, '').match(/(-?\d+(?:\.\d+)?)\s*([+\-*/])\s*(-?\d+(?:\.\d+)?)/);
    if (!normalized) return null;
    const a = parseFloat(normalized[1]), op = normalized[2], b = parseFloat(normalized[3]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    if (op === '+') return a + b;
    if (op === '-') return a - b;
    if (op === '*') return a * b;
    if (op === '/') return b === 0 ? null : Number((a / b).toFixed(4));
    return null;
  }

  function demoReply(userText, attachment, savedFact) {
    const t = userText.toLowerCase().trim();
    const name = extractNameFromMemory();
    const isEn = settings.dialect === 'en-US';
    const isMsa = settings.dialect === 'ar-SA';

    if (attachment) {
      return isEn
        ? `I received "${attachment.name}". To analyze images or files deeply, connect your Gemini or OpenAI API key in Settings.`
        : `استلمت «${attachment.name}». عشان أحللك الصور والملفات بذكاء حقيقي، اربطني بمفتاح Gemini (المجاني) أو OpenAI من الإعدادات.`;
    }
    if (savedFact) {
      return isEn
        ? `Got it, I saved "${savedFact}" in my local memory on your device.`
        : `تمام يا سيدي، حفظت «${savedFact}» في ذاكرتي على موبايلك عشان أفتكرها دايماً.`;
    }

    const mathAns = safeMathEval(t);
    if (mathAns !== null && /\d/.test(t)) return isEn ? `That equals ${mathAns}.` : `الناتج هو ${mathAns}.`;
    if (/الساعة|الوقت|time/.test(t)) {
      const time = new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
      return isEn ? `It's ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} right now.` : `الساعة دلوقتي ${time}.`;
    }
    if (/تاريخ|النهاردة|اليوم|date|today/.test(t) && !/رتب|نصيحة|خطة/.test(t)) {
      const date = new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      return isEn ? `Today is ${new Date().toDateString()}.` : `النهاردة ${date}.`;
    }
    if (/فاكرة|بتفتكري|ذاكرتك|memory|remember/.test(t)) {
      return settings.memory.trim()
        ? `أيوه، دي الحاجات اللي فاكراها عنك:\n${settings.memory.trim()}`
        : 'لسه ما حفظتش حاجة عنك.. قولي «افتكري إن...» أو اكتبها في الإعدادات وهفتكرها دايماً.';
    }
    if (/^(أهلا|اهلا|سلام|هاي|هالو|صباح|مساء|ازيك|عاملة|hi|hello|hey)/.test(t)) {
      if (isEn) return `Hey${name ? ' ' + name : ''}. Good to hear you. What's on your mind?`;
      if (isMsa) return `أهلاً بك${name ? ' يا ' + name : ''}. سعيدة بالتحدث معك، كيف أساعدك اليوم؟`;
      return `أهلاً${name ? ' يا ' + name : ''}، منورني. قولي تحب نبدأ بإيه؟`;
    }
    if (/اسمك|مين انت|انتي مين|who are you/.test(t)) {
      return isEn ? `I'm Maya, your personal voice assistant.` : `أنا مايا، مساعدتك الصوتية الخاصة. كل كلامنا وذاكرتي متسيفين على موبايلك لوحدك.`;
    }
    if (/رتب|يومي|خطة|مهام|plan/.test(t)) {
      return isEn
        ? `Pick one top priority right now, two lighter tasks after, and keep quiet breathing room tonight.`
        : `خلينا نرتبه بهدوء: اختار أهم حاجة واحدة تبدأ بيها دلوقتي، وبعدها مهمتين خفيفتين، وسيب ساعة لنفسك بالليل تفصل فيها. تحب نكتبهم سوا؟`;
    }
    if (/رسالة|اكتب|مسج|message/.test(t)) {
      return isEn
        ? `Tell me who it's for and the tone you want, and I'll draft it cleanly.`
        : `أكيد. قولي الرسالة لمين وتحب أسلوبها يكون رسمي ولا ودي، وأنا أصيغهالك بشياكة.`;
    }
    if (/نصيحة|حكمة|مخنوق|تعبان|advice/.test(t)) {
      const tips = [
        'خد نفس عميق دلوقتي.. مش لازم تخلص كل حاجة في نفس الوقت، خطوة هادية واحدة كفاية تبدأ بيها.',
        'ابعد عن التشتيت ربع ساعة بس، واكتب اللي شاغل بالك في سطرين، هتحس دماغك راقت فوراً.',
        'اشرب كوباية مية وافتح الشباك شوية، ساعات الراحة البسيطة بتغير المود كله.'
      ];
      return isEn ? `Pause for one slow breath. One calm step tonight is enough.` : tips[Math.floor(Math.random() * tips.length)];
    }
    if (isEn) return `I'm in Demo Mode right now. Add a free Gemini API key in Settings whenever you want full AI replies.`;
    if (isMsa) return `أنا حالياً في الوضع التجريبي. يمكنك إضافة مفتاح Gemini من الإعدادات لتفعيل الإجابات الذكية الكاملة.`;
    return `فهمتك${name ? ' يا ' + name : ''}. أنا حالياً في الوضع التجريبي لتجربة الصوت والتصميم العميق، وأول ما تضيف مفتاح Gemini من الإعدادات هرد عليك في أي موضوع بذكاء كامل وأقرأ الصور والملفات.`;
  }

  async function generateReply(history, attachment, savedFact) {
    if (settings.provider === 'gemini') return askGemini(history, attachment);
    if (settings.provider === 'openai') return askOpenAI(history, attachment);
    await new Promise((r) => setTimeout(r, 580));
    return demoReply(history[history.length - 1].content, attachment, savedFact);
  }

  /* ==============================
     CONVERSATION FLOW
  ============================== */
  function clearPendingAttachment() {
    pendingAttachment = null;
    if (el.attachmentPreview) el.attachmentPreview.classList.add('hidden');
    if (el.attThumb) {
      el.attThumb.classList.add('hidden');
      el.attThumb.style.backgroundImage = '';
    }
    if (el.chatFileInput) el.chatFileInput.value = '';
  }

  async function handleUserMessage(rawText) {
    const attachment = pendingAttachment;
    const text = (rawText || '').trim();
    if (!text && !attachment) return;
    stopSpeaking();

    const savedFact = text ? autoCaptureMemory(text) : null;
    const displayText = text || (attachment ? `تحليل المرفق: ${attachment.name}` : '');

    messages.push({
      role: 'user',
      content: displayText,
      time: nowTimeLabel(),
      attachmentName: attachment ? attachment.name : '',
      attachmentKind: attachment ? attachment.kind : '',
      previewDataUrl: attachment && attachment.kind === 'image' ? attachment.dataUrl : ''
    });
    saveHistory();
    clearPendingAttachment();

    el.liveUserCaption.textContent = `«${displayText}»`;
    el.liveMayaCaption.textContent = '...';
    el.suggestionsRow.classList.add('hidden');
    if (currentView === 'chat') { renderMessages(true); scrollMessagesToBottom(); }

    setAppState('thinking');
    try {
      const reply = await generateReply(messages, attachment, savedFact);
      messages.push({ role: 'assistant', content: reply, time: nowTimeLabel() });
      saveHistory();

      el.liveMayaCaption.textContent = reply;
      if (currentView === 'chat') { renderMessages(false); scrollMessagesToBottom(); }
      if (!settings.muted && settings.autoSpeak) speakText(reply);
      else setAppState('idle');
    } catch (err) {
      const errorMsg = err?.message || 'حصلت مشكلة في الاتصال، جرب تاني.';
      messages.push({ role: 'assistant', content: `⚠️ ${errorMsg}`, time: nowTimeLabel(), isError: true });
      el.liveMayaCaption.textContent = errorMsg;
      showToast(errorMsg);
      if (currentView === 'chat') { renderMessages(false); scrollMessagesToBottom(); }
      setAppState('idle');
    }
  }

  function nowTimeLabel() {
    return new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  }

  /* ==============================
     RENDER MESSAGES LIST
  ============================== */
  function renderMessages(showTyping = false) {
    el.messagesList.innerHTML = '';

    if (!messages.length && !showTyping) {
      const empty = document.createElement('div');
      empty.style.cssText = 'text-align:center;color:var(--text-muted);font-size:0.86rem;margin:auto;padding:24px;line-height:1.8;';
      empty.textContent = 'لسه مافيش رسائل. اكتب لمايا، أرفق صورة أو ملف 📎، أو ارجع للوضع الصوتي وتكلم براحتك.';
      el.messagesList.appendChild(empty);
      el.chatCount.textContent = 'بداية محادثة جديدة';
      return;
    }

    el.chatCount.textContent = `${messages.length} رسالة محفوظة على موبايلك`;

    messages.forEach((m) => {
      const row = document.createElement('div');
      row.className = `msg-row ${m.role}`;
      const bubble = document.createElement('div');
      bubble.className = 'msg-bubble';

      if (m.previewDataUrl) {
        const img = document.createElement('img');
        img.className = 'msg-attachment-img';
        img.src = m.previewDataUrl;
        img.alt = m.attachmentName || 'صورة مرفقة';
        bubble.appendChild(img);
      } else if (m.attachmentName) {
        const badge = document.createElement('div');
        badge.className = 'msg-attachment';
        badge.textContent = `📎 ${m.attachmentName}`;
        bubble.appendChild(badge);
      }

      const txt = document.createElement('div');
      txt.textContent = m.content;
      bubble.appendChild(txt);
      row.appendChild(bubble);

      const meta = document.createElement('div');
      meta.className = 'msg-meta';
      const timeSpan = document.createElement('span');
      timeSpan.textContent = m.time || '';
      meta.appendChild(timeSpan);

      if (m.role === 'assistant') {
        const speakBtn = document.createElement('button');
        speakBtn.type = 'button';
        speakBtn.className = 'msg-action-btn';
        speakBtn.textContent = 'استماع';
        speakBtn.addEventListener('click', () => speakText(m.content, true));
        meta.appendChild(speakBtn);

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'msg-action-btn';
        copyBtn.textContent = 'نسخ';
        copyBtn.addEventListener('click', () => {
          navigator.clipboard?.writeText(m.content).then(() => showToast('تم نسخ الرد'));
        });
        meta.appendChild(copyBtn);
      }

      row.appendChild(meta);
      el.messagesList.appendChild(row);
    });

    if (showTyping) {
      const row = document.createElement('div');
      row.className = 'msg-row assistant';
      const bubble = document.createElement('div');
      bubble.className = 'msg-bubble';
      bubble.innerHTML = '<div class="typing-dots"><span></span><span></span><span></span></div>';
      row.appendChild(bubble);
      el.messagesList.appendChild(row);
    }
  }

  function scrollMessagesToBottom() {
    requestAnimationFrame(() => { el.messagesList.scrollTop = el.messagesList.scrollHeight; });
  }

  /* ==============================
     SETTINGS SYNC
  ============================== */
  function syncSettingsUI() {
    el.providerSegments.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.provider === settings.provider);
    });
    el.apiConfigGroup.classList.toggle('hidden', settings.provider === 'demo');
    el.baseUrlGroup.classList.toggle('hidden', settings.provider !== 'openai');
    el.providerHint.textContent = PROVIDER_DEFAULTS[settings.provider]?.hint || '';
    el.apiKeyInput.value = settings.apiKey;
    el.modelInput.value = settings.model;
    el.baseUrlInput.value = settings.baseUrl;

    applyTheme(settings.theme);

    el.personaSegments.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.persona === settings.persona);
    });
    el.dialectSegments.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.dialect === settings.dialect);
    });

    el.memoryInput.value = settings.memory;
    el.autoSpeakToggle.checked = settings.autoSpeak;
    el.rateSlider.value = settings.rate;
    el.rateReadout.textContent = `${Number(settings.rate).toFixed(2).replace(/\.00$/, '.0')}×`;

    updateProviderBadge();
    updateMuteUI();
  }

  function openSettings() {
    populateVoices();
    syncSettingsUI();
    el.settingsOverlay.classList.remove('hidden');
  }

  function closeSettings() {
    settings.apiKey = el.apiKeyInput.value.trim();
    settings.model = el.modelInput.value.trim() || PROVIDER_DEFAULTS[settings.provider]?.model || 'gemini-3.5-flash-lite';
    settings.baseUrl = el.baseUrlInput.value.trim() || 'https://api.openai.com/v1';
    settings.memory = el.memoryInput.value;
    saveSettings();
    updateProviderBadge();
    el.settingsOverlay.classList.add('hidden');
  }

  function showAttachmentPreview(att) {
    if (!el.attachmentPreview) return;
    el.attName.textContent = att.name;
    el.attMeta.textContent = att.kind === 'image' ? 'صورة جاهزة للإرسال' : att.kind === 'pdf' ? 'ملف PDF (يدعمه Gemini)' : 'ملف نصي جاهز للتحليل';
    if (att.kind === 'image' && att.dataUrl) {
      el.attThumb.style.backgroundImage = `url("${att.dataUrl}")`;
      el.attThumb.classList.remove('hidden');
    } else {
      el.attThumb.style.backgroundImage = '';
      el.attThumb.classList.add('hidden');
    }
    el.attachmentPreview.classList.remove('hidden');
  }

  /* ==============================
     EVENTS
  ============================== */
  function bindEvents() {
    window.addEventListener('resize', resizeOrbCanvas);

    el.orbTrigger.addEventListener('click', handlePrimaryVoiceAction);
    el.micBtn.addEventListener('click', handlePrimaryVoiceAction);
    el.composerMicBtn.addEventListener('click', handlePrimaryVoiceAction);

    el.muteBtn.addEventListener('click', () => {
      settings.muted = !settings.muted;
      if (settings.muted) stopSpeaking();
      saveSettings();
      updateMuteUI();
      showToast(settings.muted ? 'تم كتم صوت مايا' : 'تم تشغيل صوت مايا');
    });

    el.toggleViewBtn.addEventListener('click', () => setView(currentView === 'voice' ? 'chat' : 'voice'));
    el.openTypeBtn.addEventListener('click', () => { setView('chat'); setTimeout(() => el.textInput.focus(), 160); });

    el.suggestionsRow.querySelectorAll('.suggestion-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        primeSpeechSynthesis();
        handleUserMessage(chip.dataset.prompt || chip.textContent);
      });
    });

    if (el.attRemoveBtn) {
      el.attRemoveBtn.addEventListener('click', clearPendingAttachment);
    }

    if (el.chatFileInput) {
      el.chatFileInput.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const maxMB = 8;
        if (file.size > maxMB * 1024 * 1024) {
          showToast(`حجم الملف كبير شوية (الحد الأقصى ${maxMB} ميجا)`);
          e.target.value = '';
          return;
        }
        const mime = file.type || '';
        const nameLower = file.name.toLowerCase();

        if (mime.startsWith('image/')) {
          const reader = new FileReader();
          reader.onload = () => {
            const img = new Image();
            img.onload = () => {
              const c = document.createElement('canvas');
              const max = 1024;
              const scale = Math.min(1, max / Math.max(img.width, img.height));
              c.width = Math.round(img.width * scale);
              c.height = Math.round(img.height * scale);
              c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
              const dataUrl = c.toDataURL('image/jpeg', 0.82);
              const base64 = dataUrl.split(',')[1] || '';
              pendingAttachment = { kind: 'image', name: file.name, mimeType: 'image/jpeg', dataUrl, base64 };
              showAttachmentPreview(pendingAttachment);
            };
            img.src = String(reader.result || '');
          };
          reader.readAsDataURL(file);
        } else if (mime === 'application/pdf' || nameLower.endsWith('.pdf')) {
          const reader = new FileReader();
          reader.onload = () => {
            const dataUrl = String(reader.result || '');
            const base64 = dataUrl.split(',')[1] || '';
            pendingAttachment = { kind: 'pdf', name: file.name, mimeType: 'application/pdf', base64 };
            showAttachmentPreview(pendingAttachment);
          };
          reader.readAsDataURL(file);
        } else {
          const reader = new FileReader();
          reader.onload = () => {
            pendingAttachment = { kind: 'text', name: file.name, mimeType: mime || 'text/plain', text: String(reader.result || '') };
            showAttachmentPreview(pendingAttachment);
          };
          reader.readAsText(file);
        }
      });
    }

    el.composerForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = el.textInput.value.trim();
      if (!val && !pendingAttachment) return;
      primeSpeechSynthesis();
      el.textInput.value = '';
      handleUserMessage(val);
    });

    el.clearChatBtn.addEventListener('click', () => {
      messages = [];
      saveHistory();
      el.liveUserCaption.textContent = '';
      el.liveMayaCaption.textContent = 'أهلاً بيك. أنا مايا، موجودة دايماً لو حابب تتكلم أو ترتب أفكارك.';
      el.suggestionsRow.classList.remove('hidden');
      renderMessages();
      showToast('تم مسح المحادثة');
    });

    el.openSettingsBtn.addEventListener('click', openSettings);
    el.providerBadge.addEventListener('click', openSettings);
    el.closeSettingsBtn.addEventListener('click', closeSettings);
    el.settingsOverlay.addEventListener('click', (e) => { if (e.target === el.settingsOverlay) closeSettings(); });

    el.providerSegments.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.provider;
        settings.provider = next;
        if (next === 'gemini' && !settings.model.includes('gemini')) settings.model = 'gemini-3.5-flash-lite';
        else if (next === 'openai' && settings.model.includes('gemini')) settings.model = 'gpt-4o-mini';
        saveSettings();
        syncSettingsUI();
      });
    });

    if (el.testApiBtn) {
      el.testApiBtn.addEventListener('click', async () => {
        settings.apiKey = el.apiKeyInput.value.trim();
        settings.model = el.modelInput.value.trim() || PROVIDER_DEFAULTS[settings.provider]?.model || 'gemini-3.5-flash-lite';
        settings.baseUrl = el.baseUrlInput.value.trim() || 'https://api.openai.com/v1';
        saveSettings();
        updateProviderBadge();

        el.apiTestStatus.textContent = 'جاري اختبار الاتصال...';
        el.apiTestStatus.style.color = 'var(--accent-text)';
        el.testApiBtn.disabled = true;
        try {
          const testHist = [{ role: 'user', content: 'قول مرحبا في كلمة واحدة فقط.' }];
          const reply = settings.provider === 'gemini' ? await askGemini(testHist) : await askOpenAI(testHist);
          el.apiTestStatus.textContent = `✅ متصل وشغال تمام! رد: ${reply.slice(0, 60)}`;
          el.apiTestStatus.style.color = '#86c9a5';
        } catch (err) {
          el.apiTestStatus.textContent = `⚠️ ${err?.message || 'فشل الاتصال'}`;
          el.apiTestStatus.style.color = 'var(--danger)';
        } finally {
          el.testApiBtn.disabled = false;
        }
      });
    }

    if (el.themeSwatches) {
      el.themeSwatches.querySelectorAll('.palette-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          applyTheme(btn.dataset.theme);
          saveSettings();
        });
      });
    }

    if (el.orbImageInput) {
      el.orbImageInput.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          const tmp = new Image();
          tmp.onload = () => {
            const c = document.createElement('canvas');
            const max = 512;
            const scale = Math.min(1, max / Math.max(tmp.width, tmp.height));
            c.width = Math.round(tmp.width * scale);
            c.height = Math.round(tmp.height * scale);
            c.getContext('2d').drawImage(tmp, 0, 0, c.width, c.height);
            const compressed = c.toDataURL('image/jpeg', 0.86);
            try { localStorage.setItem(ORB_IMAGE_KEY, compressed); } catch { /* noop */ }
            applyOrbImageDataUrl(compressed);
            showToast('تمت إضافة الصورة جوه مايا');
          };
          tmp.src = dataUrl;
        };
        reader.readAsDataURL(file);
        e.target.value = '';
      });
    }

    if (el.clearOrbImageBtn) {
      el.clearOrbImageBtn.addEventListener('click', () => {
        localStorage.removeItem(ORB_IMAGE_KEY);
        customOrbImg = null;
        customOrbImgLoaded = false;
        showToast('تم الرجوع للدائرة الزجاجية');
      });
    }

    el.personaSegments.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => { settings.persona = btn.dataset.persona; saveSettings(); syncSettingsUI(); });
    });

    el.dialectSegments.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => { settings.dialect = btn.dataset.dialect; saveSettings(); syncSettingsUI(); });
    });

    el.toggleKeyVisBtn.addEventListener('click', () => {
      const hidden = el.apiKeyInput.type === 'password';
      el.apiKeyInput.type = hidden ? 'text' : 'password';
      el.toggleKeyVisBtn.textContent = hidden ? 'إخفاء' : 'إظهار';
    });

    el.autoSpeakToggle.addEventListener('change', () => { settings.autoSpeak = el.autoSpeakToggle.checked; saveSettings(); });
    el.voiceSelect.addEventListener('change', () => { settings.voiceURI = el.voiceSelect.value; saveSettings(); });
    el.rateSlider.addEventListener('input', () => {
      settings.rate = Number(el.rateSlider.value);
      el.rateReadout.textContent = `${settings.rate.toFixed(2).replace(/\.00$/, '.0')}×`;
      saveSettings();
    });

    el.testVoiceBtn.addEventListener('click', () => {
      primeSpeechSynthesis();
      const sample = settings.dialect === 'en-US'
        ? 'Hi, I am Maya. Whenever you are ready, just tap and talk.'
        : settings.dialect === 'ar-SA'
        ? 'أهلاً بك، أنا مايا. متى أردت الحديث، اضغط وتكلم بهدوء.'
        : 'أهلاً بيك، أنا مايا. وقت ما تحب تتكلم، اضغط بس وأنا سمعاك.';
      speakText(sample, true);
    });

    el.exportChatBtn.addEventListener('click', () => {
      if (!messages.length) { showToast('مافيش محادثة لتصديرها'); return; }
      const lines = messages.map((m) => `[${m.time || ''}] ${m.role === 'user' ? 'أنت' : 'مايا'}: ${m.content}`).join('\n\n');
      const blob = new Blob([lines], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'maya-chat.txt'; a.click();
      URL.revokeObjectURL(url);
      showToast('تم تحميل المحادثة');
    });

    el.resetAllBtn.addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(HISTORY_KEY);
      localStorage.removeItem(ORB_IMAGE_KEY);
      idbSet(STORAGE_KEY, null);
      idbSet(HISTORY_KEY, []);
      settings = { ...DEFAULT_SETTINGS };
      messages = [];
      clearPendingAttachment();
      customOrbImg = null;
      customOrbImgLoaded = false;
      stopSpeaking();
      stopListening();
      syncSettingsUI();
      renderMessages();
      el.liveUserCaption.textContent = '';
      el.liveMayaCaption.textContent = 'أهلاً بيك. أنا مايا، موجودة دايماً لو حابب تتكلم أو ترتب أفكارك.';
      el.suggestionsRow.classList.remove('hidden');
      closeSettings();
      showToast('تمت إعادة الضبط');
    });

    if ('speechSynthesis' in window) window.speechSynthesis.onvoiceschanged = populateVoices;
  }

  /* ==============================
     INIT
  ============================== */
  async function init() {
    applyTheme(settings.theme);
    loadCustomOrbImage();
    resizeOrbCanvas();
    syncSettingsUI();
    populateVoices();
    bindEvents();

    // Hydrate larger history/settings from IndexedDB if available
    const [idbHist, idbSettings] = await Promise.all([idbGet(HISTORY_KEY), idbGet(STORAGE_KEY)]);
    if (Array.isArray(idbHist) && idbHist.length > messages.length) {
      messages = idbHist;
      if (currentView === 'chat') renderMessages();
    }
    if (idbSettings && !settings.apiKey && idbSettings.apiKey) {
      settings = { ...DEFAULT_SETTINGS, ...idbSettings };
      if (settings.model === 'gemini-2.5-flash') settings.model = 'gemini-3.5-flash-lite';
      syncSettingsUI();
    }

    if (messages.length) {
      const last = messages[messages.length - 1];
      if (last.role === 'assistant') {
        el.liveMayaCaption.textContent = last.content;
        el.suggestionsRow.classList.add('hidden');
      }
    }

    renderOrb();

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  init();
})();
