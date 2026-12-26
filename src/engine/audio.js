import * as THREE from 'three';

const _toCar = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const GEARS = [0, 26, 36, 47, 58, 69, 80, 92, 112];

function gearFor(v) {
  for (let g = 1; g < GEARS.length - 1; g++) {
    if (v < GEARS[g]) return g;
  }
  return GEARS.length - 1;
}

/**
 * 真实赛车引擎采样循环 + 8 档序列式换挡、多普勒频移、左右立体声飞掠、空气低通与防爆音压限器：
 * 音频资源仅在用户首次点击开启声浪时按需加载（总计 ~116 KB），不点开时零下载、零运行开销。
 */
export function createEngineAudio() {
  let ctx = null;
  let master = null;
  let compressor = null;
  let rainGain = null;
  let rainFilter = null;
  let rainNoise = null;
  let crowdGain = null;
  let crowdFilter = null;
  let crowdNoise = null;
  let popBuffer = null;
  let lastPopTime = 0;
  let voices = [];
  let loadPromise = null;
  let enabled = false;
  let disposed = false;
  const nearest = [];

  function initContext() {
    if (ctx) return true;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    ctx = new AudioCtx();

    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 12;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.12;
    compressor.connect(ctx.destination);

    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(compressor);

    // 雨声底噪（粉噪通过带通滤波，雨天自动平滑混入）
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      ch[i] = (b0 + b1 + b2 + white * 0.18) * 0.25;
    }
    rainNoise = ctx.createBufferSource();
    rainNoise.buffer = buf;
    rainNoise.loop = true;
    rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1400;
    rainFilter.Q.value = 0.7;
    rainGain = ctx.createGain();
    rainGain.gain.value = 0;
    rainNoise.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(master);
    rainNoise.start();

    // 看台观众氛围底噪（温暖滤波粉噪 + 缓慢起伏，靠近看台或赛车飞掠时自然增强）
    const cLen = ctx.sampleRate * 3;
    const cBuf = ctx.createBuffer(1, cLen, ctx.sampleRate);
    const cCh = cBuf.getChannelData(0);
    let cb0 = 0, cb1 = 0, cb2 = 0;
    for (let i = 0; i < cLen; i++) {
      const w = Math.random() * 2 - 1;
      cb0 = 0.996 * cb0 + w * 0.038;
      cb1 = 0.980 * cb1 + w * 0.045;
      cb2 = 0.920 * cb2 + w * 0.055;
      const swell = 0.85 + 0.15 * Math.sin((i / ctx.sampleRate) * 1.4);
      cCh[i] = (cb0 + cb1 + cb2) * 0.34 * swell;
    }
    crowdNoise = ctx.createBufferSource();
    crowdNoise.buffer = cBuf;
    crowdNoise.loop = true;
    crowdFilter = ctx.createBiquadFilter();
    crowdFilter.type = 'bandpass';
    crowdFilter.frequency.value = 620;
    crowdFilter.Q.value = 0.55;
    crowdGain = ctx.createGain();
    crowdGain.gain.value = 0;
    crowdNoise.connect(crowdFilter);
    crowdFilter.connect(crowdGain);
    crowdGain.connect(master);
    crowdNoise.start();

    // 排气回火放炮 / 升挡断油爆破声采样（供近距离 Chase / T-Cam 视角增强质感）
    const pLen = Math.floor(ctx.sampleRate * 0.18);
    popBuffer = ctx.createBuffer(1, pLen, ctx.sampleRate);
    const pCh = popBuffer.getChannelData(0);
    for (let i = 0; i < pLen; i++) {
      const t = i / pLen;
      const env = Math.exp(-t * 24) * (1 + 0.65 * Math.sin(t * 95));
      const crack = Math.sin(i * 0.09) * 0.45 + (Math.random() * 2 - 1) * 0.55;
      pCh[i] = crack * env * 0.9;
    }
    return true;
  }

  function buildVoices(bufMid, bufHigh) {
    if (disposed || !ctx || voices.length) return;
    const hasStereo = typeof ctx.createStereoPanner === 'function';
    voices = Array.from({ length: 3 }, (_, i) => {
      const srcMid = ctx.createBufferSource();
      srcMid.buffer = bufMid;
      srcMid.loop = true;

      const srcHigh = ctx.createBufferSource();
      srcHigh.buffer = bufHigh;
      srcHigh.loop = true;

      const gainMid = ctx.createGain();
      const gainHigh = ctx.createGain();
      gainMid.gain.value = 0.5;
      gainHigh.gain.value = 0.4;

      const airFilter = ctx.createBiquadFilter();
      airFilter.type = 'lowpass';
      airFilter.frequency.value = 3600;
      airFilter.Q.value = 0.65;

      const voiceGain = ctx.createGain();
      voiceGain.gain.value = 0;

      srcMid.connect(gainMid);
      srcHigh.connect(gainHigh);
      gainMid.connect(airFilter);
      gainHigh.connect(airFilter);

      let panner = null;
      if (hasStereo) {
        panner = ctx.createStereoPanner();
        airFilter.connect(panner);
        panner.connect(voiceGain);
      } else {
        airFilter.connect(voiceGain);
      }
      voiceGain.connect(master);

      srcMid.start(0, (i * 0.21) % Math.max(0.05, bufMid.duration));
      srcHigh.start(0, (i * 0.19) % Math.max(0.05, bufHigh.duration));

      return {
        srcMid, srcHigh, gainMid, gainHigh, airFilter, panner, voiceGain,
        lastGear: 4, shiftCut: 0, blip: 0, rpmSmooth: 0.72, carRef: null,
      };
    });
  }

  function ensureSamples() {
    if (voices.length || !ctx) return loadPromise;
    if (!loadPromise) {
      const fetchDecode = async (url) => {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
        const raw = await res.arrayBuffer();
        return ctx.decodeAudioData(raw);
      };
      loadPromise = Promise.all([
        fetchDecode('./audio/engine-mid.wav'),
        fetchDecode('./audio/engine-high.wav'),
      ]).then(([mid, high]) => {
        buildVoices(mid, high);
      }).catch(() => {
        loadPromise = null;
      });
    }
    return loadPromise;
  }

  function triggerExhaustPop(voice, gainLevel, isDownshift) {
    if (!ctx || !popBuffer || !master || gainLevel < 0.025) return;
    const now = ctx.currentTime;
    if (now - lastPopTime < 0.065) return;
    lastPopTime = now;
    const src = ctx.createBufferSource();
    src.buffer = popBuffer;
    src.playbackRate.value = isDownshift ? (0.85 + Math.random() * 0.35) : (1.18 + Math.random() * 0.25);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = isDownshift ? 480 + Math.random() * 260 : 780 + Math.random() * 240;
    bp.Q.value = isDownshift ? 1.1 : 0.9;

    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.min(0.65, gainLevel), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isDownshift ? 0.17 : 0.09));

    src.connect(bp);
    bp.connect(g);
    if (voice.panner) g.connect(voice.panner);
    else g.connect(master);
    src.start(now);
    src.stop(now + 0.19);
  }

  function silence() {
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    master.gain.setTargetAtTime(0, now, 0.05);
    rainGain?.gain.setTargetAtTime(0, now, 0.05);
    crowdGain?.gain.setTargetAtTime(0, now, 0.08);
    for (const v of voices) v.voiceGain.gain.setTargetAtTime(0, now, 0.05);
  }

  const onVisibility = () => {
    if (!ctx) return;
    if (document.hidden || !enabled) silence();
  };
  document.addEventListener('visibilitychange', onVisibility);

  return {
    isEnabled: () => enabled,
    setEnabled(on) {
      enabled = Boolean(on);
      if (enabled) {
        if (!initContext()) { enabled = false; return false; }
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        void ensureSamples();
        master.gain.setTargetAtTime(0.32, ctx.currentTime, 0.08);
      } else {
        silence();
      }
      return enabled;
    },
    toggle() {
      return this.setEnabled(!enabled);
    },
    update(dt, camera, carsList, rainLevel = 0, stands = null) {
      if (!enabled || !ctx || document.hidden || !camera || !carsList?.length) {
        if (ctx && master && master.gain.value > 0.001) silence();
        return;
      }
      if (ctx.state === 'suspended') return;
      const now = ctx.currentTime;
      const stepDt = Math.min(Math.max(dt, 0), 0.1);
      master.gain.setTargetAtTime(0.32, now, 0.08);
      rainGain?.gain.setTargetAtTime(rainLevel * 0.42, now, 0.15);
      rainFilter?.frequency.setTargetAtTime(1050 + rainLevel * 1050, now, 0.15);

      if (!voices.length) return;

      nearest.length = 0;
      for (let i = 0; i < carsList.length; i++) {
        const c = carsList[i];
        const d2 = camera.position.distanceToSquared(c.pos);
        if (nearest.length < 3) {
          nearest.push({ c, d2 });
          nearest.sort((a, b) => a.d2 - b.d2);
        } else if (d2 < nearest[2].d2) {
          nearest[2] = { c, d2 };
          nearest.sort((a, b) => a.d2 - b.d2);
        }
      }

      _camRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
      const rpmAlpha = 1 - Math.exp(-stepDt * 18);

      for (let i = 0; i < voices.length; i++) {
        const v = voices[i];
        const entry = nearest[i];
        if (!entry) {
          v.voiceGain.gain.setTargetAtTime(0, now, 0.06);
          v.carRef = null;
          continue;
        }
        const dist = Math.sqrt(entry.d2);
        const att = 1 / (1 + (dist / 42) ** 1.68);
        if (att < 0.003) {
          v.voiceGain.gain.setTargetAtTime(0, now, 0.06);
          continue;
        }

        const c = entry.c;
        const g = gearFor(c.v);
        const lo = GEARS[g - 1], hi = GEARS[g];
        const ratio = THREE.MathUtils.clamp((c.v - lo) / Math.max(1, hi - lo), 0, 1);

        if (v.carRef !== c) {
          v.carRef = c;
          v.lastGear = g;
          v.shiftCut = 0;
          v.blip = 0;
        } else if (g !== v.lastGear) {
          if (g > v.lastGear) {
            v.shiftCut = 0.055;
            if (i === 0 && c.v > 45) triggerExhaustPop(v, att * 0.38, false);
          } else if (c.braking > 0.10) {
            v.blip = 0.12;
            if (i === 0) triggerExhaustPop(v, att * 0.58, true);
          }
          v.lastGear = g;
        }
        v.shiftCut = Math.max(0, v.shiftCut - stepDt);
        v.blip = Math.max(0, v.blip - stepDt);

        const rpmTarget = THREE.MathUtils.clamp(
          0.56 + ratio * 0.44 + (v.blip > 0 ? 0.14 * (v.blip / 0.11) : 0),
          0.45,
          1.05,
        );
        v.rpmSmooth += (rpmTarget - v.rpmSmooth) * rpmAlpha;

        _toCar.subVectors(c.pos, camera.position);
        const len = _toCar.length() || 1;
        const vRad = (_toCar.dot(c.dir) / len) * c.v;
        const doppler = THREE.MathUtils.clamp(343 / (343 + vRad), 0.78, 1.28);

        const midRate = (1.85 + v.rpmSmooth * 2.10) * doppler;
        const highRate = (2.55 + v.rpmSmooth * 2.95) * doppler;
        v.srcMid.playbackRate.setTargetAtTime(midRate, now, 0.035);
        v.srcHigh.playbackRate.setTargetAtTime(highRate, now, 0.035);

        const highMix = THREE.MathUtils.clamp((v.rpmSmooth - 0.52) / 0.48, 0, 1) * (1 - c.braking * 0.35);
        v.gainMid.gain.setTargetAtTime(0.62 - highMix * 0.24, now, 0.04);
        v.gainHigh.gain.setTargetAtTime(0.28 + highMix * 0.62, now, 0.04);

        const nearFrac = THREE.MathUtils.clamp(1 - dist / 240, 0, 1);
        const cutoff = THREE.MathUtils.lerp(750, 9200, Math.pow(nearFrac, 1.35)) * (1 - c.braking * 0.22);
        v.airFilter.frequency.setTargetAtTime(cutoff, now, 0.05);

        if (v.panner) {
          const pan = THREE.MathUtils.clamp((_toCar.dot(_camRight) / len) * 0.82, -0.82, 0.82);
          v.panner.pan.setTargetAtTime(pan, now, 0.04);
        }

        const cut = v.shiftCut > 0 ? 0.42 : 1.0;
        const level = att * (i === 0 ? 0.85 : 0.55) * cut;
        v.voiceGain.gain.setTargetAtTime(level, now, 0.035);
      }

      // 看台观众氛围底噪：靠近看台时柔和浮现，赛车从近旁飞掠时微幅沸腾
      if (crowdGain && crowdFilter) {
        let standProx = 0;
        if (Array.isArray(stands) && stands.length) {
          let bestDist = Infinity;
          for (let i = 0; i < stands.length; i++) {
            const st = stands[i];
            if (!st?.center) continue;
            const d = Math.hypot(camera.position.x - st.center.x, camera.position.z - st.center.z) - (st.radius || 30);
            if (d < bestDist) bestDist = d;
          }
          standProx = THREE.MathUtils.clamp(1 - Math.max(0, bestDist) / 210, 0, 1);
        } else {
          standProx = 0.18;
        }
        const passDist = nearest[0] ? Math.sqrt(nearest[0].d2) : 300;
        const passSwell = THREE.MathUtils.clamp(1 - passDist / 95, 0, 1);
        const crowdLevel = standProx * (0.09 + passSwell * 0.13) * (1 - rainLevel * 0.35);
        crowdGain.gain.setTargetAtTime(crowdLevel, now, 0.22);
        crowdFilter.frequency.setTargetAtTime(540 + passSwell * 240, now, 0.25);
      }
    },
    dispose() {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      try { rainNoise?.stop(); } catch {}
      try { rainNoise?.disconnect(); } catch {}
      try { crowdNoise?.stop(); } catch {}
      try { crowdNoise?.disconnect(); } catch {}
      for (const v of voices) {
        try { v.srcMid.stop(); } catch {}
        try { v.srcHigh.stop(); } catch {}
        try { v.srcMid.disconnect(); } catch {}
        try { v.srcHigh.disconnect(); } catch {}
      }
      if (ctx) {
        try { ctx.close(); } catch {}
        ctx = null;
      }
      voices = [];
      loadPromise = null;
    },
  };
}
