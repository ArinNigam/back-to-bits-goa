// caffeinate -dimsu node tests/traffic_check.mjs [--shots]
// Drive the real fixed-step game. No traffic clock overrides or forced admissions.
import { launch, openGame, sleep } from './lib.mjs';
import { fileURLToPath } from 'node:url';

const shots = process.argv.includes('--shots');
const { browser, page, logs } = await launch(shots ? {} : { width: 800, height: 450 });
const params = {
  only: shots ? 'traffic,nav,npc,vegetation,streets,walkways' : 'traffic',
  heroes: 'main_gate',
  freeze: '1',
  q: shots ? 'high' : 'low',
  w: 'clear',
  t: '9',
  at: '-241,388',
  cam: '-250.8,85.35,398,-247.7,84,407',
};

async function checks() {
  await openGame(page, params);
  const result = await page.evaluate(() => {
    const g = window.__game;
    g.setPaused(true);
    const { flow } = g.service('traffic');
    const { vehicles, arms } = flow;
    const gate = g.heroes.get('main_gate');
    const player = g.player.body.position;
    const assert = (ok, why) => {
      if (!ok) throw new Error(why);
    };
    const v = vehicles.find((v) => v.active && v.route.trip === 'in');
    const facts = {
      east: 0,
      west: 0,
      stopped: 0,
      closed: 0,
      lifting: 0,
      open: 0,
      cleared: 0,
      exited: 0,
      delivery: 0,
      horns: 0,
      greetings: 0,
      curfew: 0,
    };
    g.events.onAny('sfx', (e) => {
      if (e.name === 'horn') facts.horns++;
    });
    g.events.on('say', (e) => {
      if (e.who !== 'Guard') return;
      if (e.text.includes('curfew')) facts.curfew++;
      else facts.greetings++;
    });
    // Independent oriented rectangle check (separating axis theorem).
    function separated(a, b) {
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const cos = Math.abs(Math.cos(a.yaw - b.yaw)),
        sin = Math.abs(Math.sin(a.yaw - b.yaw));
      return (
        Math.abs(dx * Math.cos(a.yaw) - dz * Math.sin(a.yaw)) * 2 >= a.width + b.width * cos + b.length * sin ||
        Math.abs(dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw)) * 2 >= a.length + b.length * cos + b.width * sin
      );
    }
    const spot = {};
    v.route.sample(v.route.stop - 5.25, spot);
    g.bot.teleport(spot.x, spot.z);
    const start = g.boundary.breaches;
    const departing = vehicles.find((a) => a.active && a.route.trip === 'out');
    let armCheck = 0,
      edgeCheck = 0;
    facts.edgeStopped = 0;
    for (let step = 0; step < 7200; step++) {
      if (step === 360) g.bot.teleport(-241, 388);
      // Occupy the beam just after the rear bumper has passed. The arm
      // must stay up even when the guard withdraws the open request.
      if (facts.cleared && armCheck === 0) {
        const arm = arms.in.body;
        const stop = gate.marker('stop', 'in').position;
        g.bot.teleport(stop.x, arm.translation().z);
        armCheck = step + 150;
      }
      if (step === armCheck && armCheck > 0) g.bot.teleport(-241, 388);
      // Unlike the highway centreline, the outgoing slip road actually
      // crosses the invisible wall. Put a pedestrian right in the SUV's path.
      if (!edgeCheck && departing.x > -179 && departing.z > 430) {
        g.bot.teleport(-164, 440.05);
        edgeCheck = 1;
      }
      if (facts.edgeStopped === 120 && edgeCheck === 1) {
        g.bot.teleport(-241, 388);
        edgeCheck = 2;
      }
      g.stepFixed(1);
      if (step === armCheck - 1) assert(!arms.in.request, 'Safety beam check never reached the close command');
      if (step < armCheck) {
        assert(arms.in.fraction === 1 && Math.abs(player.y - g.campus.heightAt(player.x, player.z)) < 0.35, 'Boom closed on pedestrian');
      }
      if (edgeCheck === 1) {
        assert(
          Math.abs(player.x + 164) < 0.12 && g.boundary.contains(player.x, player.z) && g.boundary.distance(player.x, player.z) < 0.75,
          'Vehicle moved pedestrian at exit boundary',
        );
        if (departing.yielding && departing.speed < 0.01) facts.edgeStopped++;
      }
      if (step < 360) {
        const gap = Math.hypot(v.x - player.x, v.z - player.z) - v.length / 2;
        assert(gap > 0.65 && Math.abs(player.x - spot.x) < 0.2 && Math.abs(player.z - spot.z) < 0.2, 'Pedestrian moved or hit at ' + step);
        if (v.yielding && v.speed < 0.01 && gap < 2.2) facts.stopped++;
      }
      for (let i = 0; i < vehicles.length; i++) {
        const a = vehicles[i];
        if (!a.active) continue;
        if (a.main && Math.abs(a.x + 240) < 8) {
          const east = a.route.trip === 'east';
          assert(east ? a.z < 470 : a.z > 470, 'Wrong side of NH 566');
          if (east ? a.previous.x < -240 && a.x >= -240 : a.previous.x > -240 && a.x <= -240) facts[a.route.trip]++;
        }
        if (a.route.trip === 'delivery' && a.wait > 1 && a.speed < 0.01) facts.delivery++;
        if (a.route.trip === 'out' && a.cleared && a.s > a.route.stop + 7) facts.exited++;
        for (let j = 0; j < i; j++) {
          const b = vehicles[j];
          if (!b.active || Math.abs(a.x - b.x) > 11 || Math.abs(a.z - b.z) > 11) continue;
          assert(
            separated(a, b) || separated(b, a),
            'Overlap ' + [step, a.route.trip, a.kind, a.x, a.z, b.route.trip, b.kind, b.x, b.z].join(' '),
          );
        }
      }
      if (v.active && !facts.cleared) {
        const front = v.s + v.length / 2 - v.route.stop;
        const f = arms.in.fraction;
        assert(front < 0.01 || f === 1, 'Car passed a closed barrier');
        if (v.wait > 0 && v.speed < 0.01) {
          assert(Math.abs(front) < 0.01, 'Car missed MK_stop');
          if (f === 0) facts.closed++;
          else if (f < 1) facts.lifting++;
        }
        if (f === 1) {
          facts.open++;
          assert(arms.in.body.translation().y > gate.marker('stop', 'in').position.y + 2.8, 'Kinematic boom stayed down');
        }
        if (front > v.length + 2.87) facts.cleared++;
      }
    }
    assert(armCheck && edgeCheck === 2 && facts.edgeStopped === 120, 'Pedestrian safety checks incomplete');
    assert(facts.east >= 5 && facts.west >= 5, 'Insufficient through flow ' + JSON.stringify(facts));
    assert(facts.stopped > 150 && facts.horns > 0, 'Did not brake and sound horn ' + JSON.stringify(facts));
    assert(
      facts.closed > 120 &&
        facts.lifting > 65 &&
        facts.open > 0 &&
        facts.cleared &&
        facts.exited &&
        facts.delivery &&
        arms.in.fraction === 0,
      'Gate cycle incomplete ' + JSON.stringify(facts),
    );
    // Follow a fresh arrival from NH 566 all the way through the checkpoint.
    const arriving = vehicles.find((a) => a.route.trip === 'in' && a !== v);
    let highway = false,
      slip = false,
      stopped = false,
      entered = false;
    for (let i = 0; i < 7200 && !entered; i++) {
      g.stepFixed(1);
      if (!arriving.active) continue;
      if (arriving.s < arriving.route.junction - 5) highway = true;
      if (highway && arriving.s > arriving.route.junction + 10) slip = true;
      if (slip && arriving.wait > 1 && arriving.speed < 0.01 && arms.in.fraction === 0) stopped = true;
      if (stopped && arriving.cleared && arriving.s > arriving.route.stop + 10) entered = true;
    }
    assert(entered, 'No complete highway-to-avenue admission');
    facts.highwayAdmission = entered;
    const park = vehicles.find((v) => v.parked);
    g.bot.teleport(park.x - park.length * Math.sin(park.yaw), park.z - park.length * Math.cos(park.yaw));
    const hit = g.bot.simWalk(park.x, park.z, { hop: false, maxSteps: 150, tol: 0.25 });
    assert(!hit.reached && hit.dist > park.length / 2 && park.body.isKinematic(), 'Walked through parked auto');
    g.bot.teleport(-246.8, 407.5);
    g.bot.simWait(1);
    assert(facts.greetings > 0, 'Guard did not greet player');
    // Run into the highway wall, then stand still while traffic passes.
    g.env.setTime(23);
    g.bot.teleport(-240, 456);
    let closest = Infinity,
      passing = 0;
    for (let i = 0; i < 1500; i++) {
      if (i < 120) g.player.setWish(0.13, 1, true);
      g.stepFixed(1);
      if (i === 120) g.player.setWish(0, 0);
      closest = Math.min(closest, g.boundary.distance(player.x, player.z));
      assert(g.boundary.contains(player.x, player.z) && g.boundary.breaches === start, 'Southern limit breached');
      assert(Math.abs(player.y - g.campus.heightAt(player.x, player.z)) < 0.8, 'Player launched or sunk');
      for (const a of vehicles) if (a.main && a.active && Math.abs(a.x - player.x) < 4) passing++;
    }
    assert(
      closest < 0.7 && passing > 0 && facts.curfew > 0,
      'Missing wall contact, traffic or curfew ' + JSON.stringify({ closest, passing, facts }),
    );
    return { ...facts, closest, passing, breaches: g.boundary.breaches - start };
  });
  console.log('120 simulated seconds, then parking and boundary checks', result);
  await openGame(page, { ...params, load: 'bg', at: '26,36', t: '3' });
  await page.waitForFunction(() => window.__game.heroes.settled && window.__game.service('traffic'), null, { timeout: 30000 });
  const night = await page.evaluate(() => {
    const g = window.__game;
    const f = g.service('traffic').flow;
    g.setPaused(true);
    g.bot.teleport(-244, 391);
    g.bot.simWait(1);
    return [f.vehicles.filter((v) => v.active && v.main).length, f.vehicles.filter((v) => v.parked && v.solid).length];
  });
  if (night[0] > 4 || night[1] !== 3) throw new Error('Background load or 03:00 density failed ' + night);
  console.log('Background gate loaded at 03:00, moving and parked', night);
}

async function pictures() {
  for (const [name, t, cam, wait] of [
    ['gate_day', 9, '-250.8,85.35,398,-247.7,84,407', 3870],
    ['traffic_highway', 17.85, '-232,86.6,457.5,-248,84,470', 1160],
    ['gate_night', 21, '-250.26,84.15,401.35,-247.85,83.96,407', 6510],
    ['traffic_overhead', 9, '-243,168,434,-243,83,433', 2800],
  ]) {
    await openGame(page, { ...params, t: String(t), cam });
    await sleep(wait);
    const info = await page.evaluate(() => {
      const g = window.__game,
        { fleet, flow } = g.service('traffic');
      g.setPaused(true);
      return {
        fps: Math.round(g.fps),
        calls: g.renderer.info.render.calls,
        triangles: g.renderer.info.render.triangles,
        trafficCalls: fleet.calls,
        trafficTriangles: fleet.triangles,
        arm: flow.arms.in.fraction,
      };
    });
    console.log(name, info);
    if (info.trafficCalls >= 12 || info.trafficTriangles >= 60000) throw new Error('Exceeded traffic budget');
    await page.screenshot({ path: fileURLToPath(new URL('../screenshots/' + name + '.png', import.meta.url)) });
  }
}

try {
  if (shots) await pictures();
  else await checks();
  if (logs.some((s) => s.startsWith('[pageerror]') || s.startsWith('[error]'))) throw new Error(logs.join('\n'));
  console.log('TRAFFIC CHECK PASSED');
} finally {
  await browser.close();
}
