/* Shared, deterministic simulation. Coordinates are logical pixels; time is seconds. */
(function (root) {
  'use strict';
  const WIDTH = 432, HEIGHT = 720, LANES = [108, 216, 324];
  const MODES = {
    easy: { speed: 185, gain: 3, maxGain: 90, interval: 2.05, minInterval: 1.65, recovery: .70, firstSpawn: .65 },
    medium: { speed: 300, gain: 5, maxGain: 130, interval: 1.45, minInterval: 1.05, recovery: .39, firstSpawn: .45 },
    hard: { speed: 420, gain: 7, maxGain: 175, interval: 1.02, minInterval: .72, recovery: .27, firstSpawn: .25 },
  };
  const TRAFFIC = {
    car: { halfWidth: 22, halfHeight: 37 },
    truck: { halfWidth: 27, halfHeight: 62 },
    barrier: { halfWidth: 37, halfHeight: 18 },
  };
  const PLAYER_HALF_HEIGHT = 32;
  const MAX_TRAFFIC_HEIGHT = Math.max(...Object.values(TRAFFIC).map(type => type.halfHeight));
  const pick = (items, random) => items[Math.floor(random() * items.length)];
  function speedFor(state) {
    const config = MODES[state.mode];
    return config.speed + Math.min(config.maxGain, state.score * config.gain);
  }
  function stageFor(state) { return 1 + Math.floor(state.score / 8); }
  function create(mode = 'easy') {
    if (!Object.hasOwn(MODES, mode)) mode = 'easy';
    return { mode, phase: 'ready', lane: 1, x: LANES[1], y: 526, score: 0, distance: 0, time: 0,
      spawnIn: MODES[mode].firstSpawn, obstacles: [], patterns: [], lastPattern: null, lastOpen: null };
  }
  function steer(state, direction) {
    if (state.phase === 'running') state.lane = Math.max(0, Math.min(2, state.lane + direction));
  }
  function dimensions(obstacle) { return TRAFFIC[obstacle.kind] || TRAFFIC.car; }
  function collision(state, obstacle) {
    const { halfWidth, halfHeight } = dimensions(obstacle);
    return Math.abs(state.x - LANES[obstacle.lane]) < 20 + halfWidth &&
      Math.abs(state.y - obstacle.y) < PLAYER_HALF_HEIGHT + halfHeight;
  }
  function nextPattern(state, random) {
    if (!state.patterns.length) {
      let patterns;
      if (state.mode === 'easy') {
        patterns = state.score < 8 ? ['car', 'car', 'truck', 'car'] : ['car', 'truck', 'car', 'gate', 'barrier'];
      } else if (state.mode === 'medium') {
        patterns = ['car', 'truck', 'gate', 'stagger', 'barrier', 'workzone'];
        if (state.score >= 8) patterns.push('truckgate', 'stagger');
      } else {
        patterns = ['switchback', 'switchback', 'truckgate', 'stagger', 'workzone', 'gate'];
      }
      state.patterns = patterns;
    }
    // Draw from a bag so every formation appears before another cycle starts.
    const choices = state.patterns.map((pattern, index) => ({ pattern, index }));
    const different = choices.filter(choice => choice.pattern !== state.lastPattern);
    const { pattern, index } = pick(different.length ? different : choices, random);
    state.patterns.splice(index, 1);
    state.lastPattern = pattern;
    return pattern;
  }
  function spawnWave(state, speed, random) {
    const pattern = nextPattern(state, random);
    const lanes = [0, 1, 2];
    let open = pick(lanes, random);
    if (pattern === 'switchback') {
      open = state.lastOpen === 0 ? 2 : state.lastOpen === 2 ? 0 : pick([0, 2], random);
    } else if (state.mode === 'hard' && state.lastOpen === open) {
      open = pick(lanes.filter(lane => lane !== open), random);
    }
    state.lastOpen = open;
    const blocked = lanes.filter(lane => lane !== open);
    const single = ['car', 'truck', 'barrier'].includes(pattern);
    const wave = { counted: false, open, pattern };
    const occupied = single ? [pick(blocked, random)] : blocked;
    const truckLane = pattern === 'truckgate' ? pick(occupied, random) : null;
    const staggerLane = pattern === 'stagger' ? pick(occupied, random) : null;
    let trailingEdge = 0;
    for (const lane of occupied) {
      const kind = single ? pattern : pattern === 'workzone' ? 'barrier' : lane === truckLane ? 'truck' : 'car';
      const offset = lane === staggerLane ? 62 : 0;
      const obstacle = { lane, kind, y: -100 - offset, color: Math.floor(random() * 4), wave, passed: false };
      state.obstacles.push(obstacle);
      trailingEdge = Math.max(trailingEdge, offset + dimensions(obstacle).halfHeight);
    }
    const config = MODES[state.mode];
    const interval = Math.max(config.minInterval, config.interval - state.score * .012);
    // Allow time to clear the longest vehicle and cross both lanes before the next wave.
    const safeInterval = (trailingEdge + MAX_TRAFFIC_HEIGHT + 2 * PLAYER_HALF_HEIGHT) / speed + config.recovery;
    state.spawnIn += Math.max(interval, safeInterval);
  }
  function update(state, dt, random = Math.random) {
    if (state.phase !== 'running' || !Number.isFinite(dt) || dt <= 0) return;
    state.time += dt;
    const speed = speedFor(state);
    state.distance += speed * dt;
    state.x += (LANES[state.lane] - state.x) * (1 - Math.exp(-19 * dt));
    state.spawnIn -= dt;
    if (state.spawnIn <= 0) spawnWave(state, speed, random);
    for (const obstacle of state.obstacles) obstacle.y += speed * dt;
    // Use the visible car position during lane changes, not the destination lane.
    if (state.obstacles.some(obstacle => collision(state, obstacle))) { state.phase = 'over'; return; }
    for (const obstacle of state.obstacles) {
      const wave = obstacle.wave;
      if (!obstacle.passed && obstacle.y - dimensions(obstacle).halfHeight > state.y + PLAYER_HALF_HEIGHT) {
        obstacle.passed = true;
        if (!wave.counted && state.obstacles.every(other => other.wave !== wave || other.passed)) {
          wave.counted = true;
          state.score += 1;
        }
      }
    }
    state.obstacles = state.obstacles.filter(obstacle => obstacle.y < HEIGHT + 110);
  }
  const api = { WIDTH, HEIGHT, LANES, MODES, TRAFFIC, create, steer, collision, update, speedFor, stageFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RaceCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
