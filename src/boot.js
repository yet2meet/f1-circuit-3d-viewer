// 先画出轻量地球，渲染器和初始赛道的模块并行载入。
import { applyStatic, initLang, t } from './engine/i18n.js';
import { CIRCUITS, CURRENT, circuit, rememberCircuit, switchCircuit } from './circuits/index.js';
import { startSplash, startTransition } from './ui/splash.js';
import { initSwitcher } from './ui/switcher.js';

const initialCircuit = circuit;
const loading = Promise.all([import('./main.js'), initialCircuit.load().then((mod) => mod.default)]);
initLang();
document.body.dataset.circuit = CURRENT;
const splash = startSplash();
splash.progress(1 / 24, t('正在加载渲染引擎', 'Loading render engine'));

async function start() {
  const [{ prefetchCircuit, prepareCircuit, mountCircuit }, initialProfile] = await loading;
  splash.progress(2 / 24, t(`正在准备${initialCircuit.city}`, `Preparing ${initialCircuit.cityEn}`));
  let entry = await prepareCircuit(initialCircuit, (p, label) => {
    splash.progress((2 + p * 21) / 24, label);
  }, initialProfile);

  let active = mountCircuit(entry);
  let switching = true;
  const others = CIRCUITS.filter((target) => target.id !== initialCircuit.id);
  let prefetchPending = false, prefetchTimer = 0;

  // 空闲时错峰逐个载入模块，避开开场俯冲动画与正在切台时的 GPU/CPU 高峰。
  function schedulePrefetch(delay = 900) {
    if (switching || prefetchPending || !others.length) return;
    prefetchPending = true;
    const queueIdle = () => {
      if (switching || !others.length) { prefetchPending = false; return; }
      if (document.hidden || !active.isIdle()) {
        prefetchTimer = window.setTimeout(queueIdle, 1500);
        return;
      }
      const loadNext = async () => {
        try {
          // Input can resume between scheduling and the idle callback.
          if (!switching && !document.hidden && active.isIdle() && others.length) await prefetchCircuit(others.shift());
        } catch {
          // 单个模块失败后继续预取队列。
        } finally {
          prefetchPending = false;
          schedulePrefetch(2200);
        }
      };
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(loadNext, { timeout: 4000 });
      } else {
        window.setTimeout(loadNext, 250);
      }
    };
    window.clearTimeout(prefetchTimer);
    prefetchTimer = window.setTimeout(queueIdle, delay);
  }

  const renderSwitcher = initSwitcher(async (id) => {
    if (switching || id === CURRENT) return;
    switching = true;
    const from = circuit;
    const target = CIRCUITS.find((item) => item.id === id);
    const transition = startTransition(from.id, target);
    document.body.classList.add('leaving');
    active.liftOff();
    void prefetchCircuit(target).catch(() => {});
    try {
      await transition.covered;
      active.pause();
      const next = await prepareCircuit(target, (p, label) => transition.progress(p, label));
      active.dispose();
      switchCircuit(id);
      document.body.dataset.circuit = CURRENT;
      applyStatic();
      active = mountCircuit(next);
      entry = next;
      renderSwitcher();
      await transition.finish();
      active.reveal();
    } catch (error) {
      console.error(error);
      active.dispose();
      switchCircuit(from.id);
      document.body.dataset.circuit = CURRENT;
      applyStatic();
      active = mountCircuit(entry);
      renderSwitcher();
      active.reveal({ recovering: true });
      transition.dismiss();
      active.notify(t('场地加载失败，请重试', 'Could not load the circuit. Please try again.'));
    } finally {
      document.body.classList.remove('leaving');
      switching = false;
      schedulePrefetch(15000);
    }
  }, { onOpen: () => schedulePrefetch(150) });

  await splash.finish();
  rememberCircuit();
  active.reveal({ startup: true, guide: true });
  switching = false;
  await splash.closed;
  schedulePrefetch(25000);
}

start().catch((error) => {
  console.error(error);
  splash.fail(t('加载失败，请刷新页面重试', 'Could not load the circuit. Please refresh to try again.'));
});
