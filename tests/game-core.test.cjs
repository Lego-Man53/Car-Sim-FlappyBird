const test = require('node:test');
const assert = require('node:assert/strict');
const { create, steer, collision, update, LANES, MODES, TRAFFIC, speedFor, stageFor } = require('../game-core.js');
function running(mode = 'easy') { const s = create(mode); s.phase = 'running'; return s; }
test('starts in a ready state and rejects unknown modes', () => { assert.equal(create().phase, 'ready'); assert.equal(create('unknown').mode, 'easy'); });
test('steering is ignored before start and bounded to the road', () => { const s=create(); steer(s,-1);assert.equal(s.lane,1);s.phase='running';for(let i=0;i<5;i++)steer(s,-1);assert.equal(s.lane,0);for(let i=0;i<5;i++)steer(s,1);assert.equal(s.lane,2); });
test('lane transitions move smoothly through actual road coordinates', () => { const s=running();steer(s,1);update(s,1/120);assert.ok(s.x>216&&s.x<324); });
test('collision uses actual position while changing lanes', () => { const s=running();steer(s,1);assert.equal(collision(s,{lane:1,y:s.y}),true);assert.equal(collision(s,{lane:2,y:s.y}),false);s.x=324;assert.equal(collision(s,{lane:2,y:s.y}),true); });
test('collision ends the run without awarding a point', () => { const s=running();s.obstacles=[{lane:1,y:s.y,color:0,wave:{counted:false}}];update(s,1/120);assert.equal(s.phase,'over');assert.equal(s.score,0); });
test('each traffic wave counts once even when it contains two cars', () => { const s=running();const wave={counted:false};s.obstacles=[{lane:0,y:620,wave},{lane:2,y:620,wave}];update(s,1/120);assert.equal(s.score,1);update(s,1/120);assert.equal(s.score,1); });
test('pause freezes score, movement, and spawning', () => { const s=running();update(s,.02);s.phase='paused';const before=JSON.stringify(s);update(s,10);steer(s,-1);assert.equal(JSON.stringify(s),before); });
test('every generated traffic wave leaves a lane open across all difficulties', () => { for(const mode of ['easy','medium','hard'])for(let seed=0;seed<90;seed++){const s=running(mode);s.spawnIn=0;update(s,1/120,()=>seed/90);const lanes=new Set(s.obstacles.map(o=>o.lane));assert.ok(lanes.size>=1&&lanes.size<=2);assert.ok([...lanes].every(l=>l>=0&&l<3));} });
test('60 Hz and 120 Hz rendering simulate the same distance', () => { function simulate(hz){const s=running();let bank=0;for(let i=0;i<hz*2;i++){bank+=1/hz;while(bank>=1/120){update(s,1/120,()=>.5);bank-=1/120;}}return s;}assert.deepEqual(simulate(60),simulate(120)); });
function drive(mode, seed, seconds = 60) {
  const s = running(mode);
  const patterns = new Set();
  let previousWave, crossovers = 0;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  for (let i = 0; i < 120 * seconds; i++) {
    const next = s.obstacles.find(obstacle => !obstacle.wave.counted)?.wave;
    if (next && next !== previousWave) {
      if (previousWave && Math.abs(next.open - previousWave.open) === 2) crossovers++;
      patterns.add(next.pattern);
      while (s.lane !== next.open) steer(s, Math.sign(next.open - s.lane));
      previousWave = next;
    }
    update(s, 1/120, random);
    assert.equal(s.phase, 'running', `${mode}, seed ${seed}, score ${s.score}`);
    assert.ok(s.obstacles.length < 14);
  }
  return { s, patterns, crossovers };
}
test('generated traffic is navigable across many long runs in each mode', () => {
  for (const mode of ['easy', 'medium', 'hard']) {
    for (let seed = 0; seed < 25; seed++) {
      assert.ok(drive(mode, seed).s.score > 20);
    }
  }
});
test('difficulty changes the speed, acceleration, spacing and traffic formations', () => {
  const easy = drive('easy', 23, 90);
  const medium = drive('medium', 23, 90);
  const hard = drive('hard', 23, 90);
  assert.ok(easy.s.score < medium.s.score && medium.s.score < hard.s.score);
  assert.ok(speedFor(easy.s) < speedFor(medium.s) && speedFor(medium.s) < speedFor(hard.s));
  assert.ok(MODES.easy.recovery > MODES.medium.recovery && MODES.medium.recovery > MODES.hard.recovery);
  assert.ok(easy.patterns.has('truck') && easy.patterns.has('gate'));
  assert.ok(medium.patterns.has('stagger') && medium.patterns.has('workzone'));
  assert.ok(hard.patterns.has('switchback') && hard.crossovers > 10);
  assert.equal(stageFor(create()), 1);
  assert.equal(stageFor({ score: 8 }), 2);
});
test('trucks and road barriers have different collision dimensions', () => {
  const s = running();
  const obstacle = { lane: 1, y: s.y - 80 };
  assert.equal(collision(s, { ...obstacle, kind: 'car' }), false);
  assert.equal(collision(s, { ...obstacle, kind: 'truck' }), true);
  s.x += 49;
  assert.equal(collision(s, { lane: 1, y: s.y, kind: 'car' }), false);
  assert.equal(collision(s, { lane: 1, y: s.y, kind: 'barrier' }), true);
});
test('a staggered wave only scores when its trailing vehicle is clear', () => {
  const s = running();
  const wave = { counted: false };
  s.obstacles = [{ lane: 0, kind: 'car', y: 610, wave }, { lane: 2, kind: 'car', y: 550, wave }];
  s.spawnIn = 10;
  update(s, 1/120);
  assert.equal(s.score, 0);
  s.obstacles[1].y = s.y + 32 + TRAFFIC.car.halfHeight + 1;
  update(s, 1/120);
  assert.equal(s.score, 1);
  update(s, 1/120);
  assert.equal(s.score, 1);
});
test('invalid time steps cannot corrupt state',()=>{const s=running();const before=JSON.stringify(s);for(const dt of [NaN,Infinity,-1,0])update(s,dt);assert.equal(JSON.stringify(s),before);});
