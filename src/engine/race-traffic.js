import { createRacePace } from './race-pace.js';
import { MAX_LANE_OFFSET as PASS_WIDTH } from './racing-line.js';

const CLEAR = 11; // centre-to-centre gap before moving back in front
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));

// A rolling field with local battles. Roster order stays fixed for the
// camera, livery and driver controls, only progress determines race order.
export function placeField(cars, track) {
  const groups = Math.ceil(cars.length / 2);
  for (let i = 0; i < groups; i++) {
    const j = cars.length - 1 - i;
    const start = (i + 0.02) * track.total / groups;
    cars[i].s = start;
    if (i !== j) cars[j].s = start + 30 + i * 17 % 45;
  }
}

export function createRaceTraffic(track, cars, initialWet = 0) {
  const { total, racingLine: line } = track;
  const profile = createRacePace(track);
  const n = cars.length;
  const motions = cars.map((car, i) => {
    const pace = car.team.pace ?? 1;
    car.v = profile.speedAt(car.s, initialWet) * pace;
    car.lane = car.lateralSpeed = car.lateralAccel = 0;
    car.lap = 1;
    car.overtakes = 0;
    car.drs = false;
    car.braking = 0;
    return {
      car, pace, front: -1, gap: total, partner: -1, side: 0, phase: 0,
      yielding: false, returning: false, cooldown: 0, retry: i * 0.013, elapsed: 0,
      distance: 0, progress: 0, rate: 0, scale: 1, speed: 0, acceleration: 0, tow: 0,
    };
  });
  // Arc length on the smoothed line differs from centre-line mileage,
  // particularly through hairpins. Measure headway in physical metres.
  const arc = new Float64Array(Math.ceil(total) + 1);
  const stride = total / (arc.length - 1);
  for (let i = 1; i < arc.length; i++) arc[i] = arc[i - 1] + stride * line.arcAt((i - 0.5) * stride);
  const length = arc.at(-1);
  function distance(s) {
    const u = ((s % total + total) % total) / stride;
    const i = Math.min(arc.length - 2, Math.floor(u));
    return arc[i] + (u - i) * (arc[i + 1] - arc[i]);
  }

  // Initiate on straights and gentle bends only. Prefer the inside line
  // for the next corner, but allow both cars to brake side by side.
  function chooseSide(m, rival, wet) {
    const { s, v } = m.car;
    // A good exit can give an otherwise slower car a run. Discount speed
    // differences caused solely by reaching the braking zone later.
    const run = v - rival.car.v - Math.max(0, profile.speedAt(s, wet) - profile.speedAt(rival.car.s, wet));
    const advantage = Math.max(v * (m.pace - rival.pace) + m.tow, run);
    if (m.pace <= rival.pace + 0.001 && run < 2.5) return 0;
    if (advantage < 1.15 || v < 34 || m.gap > Math.min(26, v * 0.46)) return 0;
    const reach = clamp(v * (1.7 + wet * 0.6), 95, 185);
    let bend = 0;
    for (let d = 0; d <= reach + 70; d += 6) {
      const k = line.steeringAt(s + d);
      if (d < reach && Math.abs(k) > 0.006 * (1 - wet * 0.25)) return 0;
      if (line.roomAt(s + d, 0) * 2 < PASS_WIDTH + 0.4) return 0;
      bend += k;
    }
    return bend < 0 ? -1 : 1;
  }

  function planPass(i, wet) {
    const m = motions[i];
    if (m.partner >= 0 || m.cooldown > 0 || m.retry > 0 || m.front < 0) return;
    m.retry = 0.15;
    const rival = motions[m.front];
    if (rival.partner >= 0 || rival.cooldown > 0 || rival.gap < 24) return;
    const side = chooseSide(m, rival, wet);
    if (!side) return;
    m.partner = m.front;
    rival.partner = i;
    m.side = side;
    m.elapsed = 0;
  }

  function shift(car, side, weight, velocity, acceleration) {
    const share = line.leftShareAt(car.s);
    const target = PASS_WIDTH * (side > 0 ? share : share - 1);
    const span = clamp(car.v * 0.15, 5, 14);
    const prev = line.leftShareAt(car.s - span), next = line.leftShareAt(car.s + span);
    const drift = PASS_WIDTH * (next - prev) * car.v / (2 * span);
    car.lane = target * weight;
    car.lateralSpeed = target * velocity + drift * weight;
    car.lateralAccel = target * acceleration + 2 * velocity * drift +
      weight * PASS_WIDTH * (next + prev - 2 * share) * (car.v / span) ** 2;
  }

  function changeLane(m, dt, wet) {
    const rival = motions[m.partner], car = m.car;
    let gap = rival.distance - m.distance;
    if (Math.abs(gap) > length / 2) gap -= Math.sign(gap) * length;
    m.elapsed += dt;
    if (m.phase === 1 && !m.returning) {
      if (gap > 0 && (m.elapsed > 6 || rival.gap < 16 || gap > 32)) m.yielding = true;
      // Do not cross the other car's nose if it's still closing at speed.
      const closing = (car.v - rival.car.v) * Math.sign(gap);
      if ((gap < 0 || m.yielding) && Math.abs(gap) > CLEAR + Math.max(0, closing)) {
        m.returning = true;
        if (gap < 0) car.overtakes++;
      }
    }
    const duration = (m.returning ? 1.55 : 1.18) * (1 + wet * 0.25);
    const rate = (m.returning ? -1 : 1) / duration;
    const t = m.phase = clamp(m.phase + dt * rate, 0, 1);
    // Quintic path has zero lateral velocity and acceleration at each end.
    const weight = t * t * t * (10 + t * (6 * t - 15));
    const velocity = 30 * t * t * (1 - t) ** 2 * rate;
    const acceleration = 60 * t * (1 - t) * (1 - 2 * t) * rate * rate;
    shift(car, m.side, weight, velocity, acceleration);
    shift(rival.car, -m.side, weight, velocity, acceleration);
    if (m.returning && t === 0) {
      m.partner = rival.partner = -1;
      m.cooldown = rival.cooldown = 2.5;
      m.returning = m.yielding = false;
      m.side = 0;
    }
  }

  function step(dt, wet) {
    // All drivers read the same positions. Defer integration until all
    // passing decisions, throttle and braking commands have been computed.
    for (const m of motions) {
      const car = m.car;
      m.cooldown -= dt;
      m.retry -= dt;
      m.gap = length;
      m.front = -1;
      // Once clear laterally, the next car beyond the rival becomes the
      // braking reference. Waiting until the pass ends is too late in a pack.
      const alongside = m.side && m.phase >= 0.75 && !m.returning && !m.yielding;
      for (let j = 0; j < n; j++) {
        if (cars[j] === car || (alongside && j === m.partner)) continue;
        let gap = motions[j].distance - m.distance;
        if (gap < 0) gap += length;
        if (gap < m.gap) { m.gap = gap; m.front = j; }
      }
      const straight = Math.abs(line.steeringAt(car.s)) < 0.003;
      m.tow = straight && m.gap < 80 && m.front >= 0
        ? 3.8 * clamp(1 - m.gap / 85, 0, 1) * clamp(car.v / 70, 0, 1) * (1 - wet * 0.8) : 0;
    }
    for (let i = 0; i < n; i++) planPass(i, wet);

    for (const m of motions) {
      const c = m.car;
      const k = line.steeringAt(c.s);
      const radiusScale = 1 - k * c.lane;
      m.scale = Math.max(0.35, line.arcAt(c.s) * radiusScale);
      m.rate = Math.sqrt(Math.max(0, c.v * c.v - c.lateralSpeed ** 2)) / m.scale;
      const target = profile.speedAt(c.s + m.rate * 0.12, wet) * m.pace;
      const attacking = m.side && !m.returning && !m.yielding;
      const straight = Math.abs(k) < 0.003 && Math.abs(line.steeringAt(c.s + 32)) < 0.004;
      const tow = m.partner < 0 ? m.tow : 0;
      const boost = straight && attacking ? 4 * (1 - wet * 0.8) : tow;
      const power = profile.drive(c.v) * (1 - wet * 0.32) + boost * 0.56;
      const limit = Math.min(99, target * Math.min(1, Math.sqrt(radiusScale)) + boost);
      m.acceleration = clamp((limit - c.v) / 0.12, -profile.brake(c.v, wet) * 1.1, power);
      c.drs = straight && wet < 0.25 && c.v > 65 && (attacking || tow > 0.4) && m.acceleration >= 0;
    }
    for (const m of motions) {
      const c = m.car;
      const leader = motions[m.front];
      let accel = m.acceleration;
      if (leader && m.gap < 65) {
        const gap = m.gap;
        const desired = 9.5 + c.v * (0.07 + wet * 0.08);
        // The leader reaches a braking point first. Account for the
        // planned speed drop before treating it as unexpected traffic.
        const plannedDrop = Math.max(0, profile.speedAt(c.s, wet) - profile.speedAt(leader.car.s, wet));
        const closing = c.v - leader.car.v - plannedDrop * clamp((gap - 10) / 20, 0, 1);
        // Leave a braking reserve when approaching a slower car. A driver
        // pulling out still has to follow until both front wings are clear.
        const follow = 1.4 * (gap - desired) - 3.2 * closing + Math.min(0, leader.acceleration) * clamp((25 - gap) / 15, 0, 1);
        const reserve = gap - profile.stopDistance(c.v, wet) + profile.stopDistance(leader.car.v, wet);
        const emergency = profile.brake(c.v, wet) * 1.18;
        accel = Math.min(accel, Math.max(-emergency, follow));
        if (reserve < 10 && closing > 0) accel = Math.min(accel, -emergency * Math.min(1, (10 - reserve) / 2));
      }
      if (accel < 0) c.drs = false;
      c.braking = clamp(-accel / profile.brake(c.v, wet), 0, 1);
      const next = Math.max(0, c.v + accel * dt);
      m.progress = Math.max(0, (m.rate + 0.5 * (next - c.v) / m.scale) * dt);
      m.speed = next;
    }
    for (const m of motions) {
      const c = m.car;
      const lap = Math.floor(c.s / total);
      c.s += m.progress;
      c.v = m.speed;
      if (Math.floor(c.s / total) > lap) c.lap++;
      m.distance = distance(c.s);
    }
    for (const m of motions) if (m.side) changeLane(m, dt, wet);
  }
  for (const m of motions) m.distance = distance(m.car.s);
  return function advance(dt, wet) {
    const steps = Math.ceil(dt * 50);
    for (let i = 0; i < steps; i++) step(dt / steps, wet);
  };
}
