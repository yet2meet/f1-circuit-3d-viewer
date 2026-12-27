// Shared shift points for the running gear, cockpit display and audio.
export const GEAR_SPEEDS = [0, 85, 125, 165, 205, 245, 280, 312, 360].map(kmh => kmh / 3.6);

export function selectGear(speed, previous) {
  let gear = previous || 1;
  while (gear < 8 && speed >= GEAR_SPEEDS[gear]) gear++;
  while (gear > 1 && speed < GEAR_SPEEDS[gear - 1] - 1.8) gear--;
  return gear;
}

// All distances are metres, speeds m/s. These are model parameters, not
// measured telemetry. Drag and available downforce grow with speed squared.
const drive = v => Math.max(1.2, Math.min(15, 640 / Math.max(v, 1)) - 0.00064 * v * v);
const brake = (v, wet) => (21 + 0.003 * v * v) * (1 - 0.34 * wet);
// Integral of v / brake(v) from rest to current speed.
const stopDistance = (v, wet) => Math.log1p(0.003 * v * v / 21) / (0.006 * (1 - 0.34 * wet));
const mix = (a, b, t) => a + (b - a) * t;

export function createRacePace(track) {
  const line = track.racingLine;
  const count = Math.ceil(track.total / 2);
  const step = track.total / count;
  const lengths = new Float32Array(count), bends = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const s = i * step;
    lengths[i] = line.arcAt(s + step / 2) * step;
    bends[i] = Math.abs(line.steeringAt(s));
  }

  function plan(wet) {
    const speeds = new Float32Array(count);
    const grip = 1 - 0.33 * wet;
    for (let i = 0; i < count; i++) {
      // Solve v²/r <= mechanical grip + aerodynamic grip, with a lateral G cap.
      const k = Math.max(0.0001, bends[i]);
      speeds[i] = Math.min(94 - 13 * wet, Math.sqrt(50 * grip / k),
        Math.sqrt(19.5 * grip / Math.max(0.0001, k - 0.0054 * grip)));
    }
    // Propagate each apex speed backwards under braking, then forwards
    // under power. Two laps carry the limits across the timing line.
    for (let n = count * 2 - 1; n >= 0; n--) {
      const i = n % count, v = speeds[(i + 1) % count];
      speeds[i] = Math.min(speeds[i], Math.sqrt(v * v + 2 * brake(v, wet) * lengths[i]));
    }
    for (let n = 0; n < count * 2; n++) {
      const i = n % count, j = (i + 1) % count, v = speeds[i];
      speeds[j] = Math.min(speeds[j], Math.sqrt(v * v + 2 * drive(v) * grip * lengths[i]));
    }
    return speeds;
  }

  const dry = plan(0), rain = plan(1);
  function speedAt(s, wet) {
    const f = ((s % track.total + track.total) % track.total) / step;
    const i = Math.floor(f) % count, j = (i + 1) % count, t = f - Math.floor(f);
    return mix(mix(dry[i], dry[j], t), mix(rain[i], rain[j], t), wet);
  }
  return { speedAt, drive, brake, stopDistance };
}
