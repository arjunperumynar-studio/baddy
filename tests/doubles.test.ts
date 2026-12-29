import { describe, expect, it } from 'vitest';
import { Game, type GameEvent } from '../src/sim/game';
import { defaultProfile, effectiveStats } from '../src/sim/profile';
import { COURT } from '../src/sim/physics';
import { rng } from './rng';

function doubles(seed: number) {
  const g = new Game({ points: 11, difficulty: 'standard', lefty: false, format: 'doubles' }, rng(seed));
  g.autopilot = true;
  return g;
}

function play(seed: number) {
  const g = doubles(seed);
  const events: GameEvent[] = [];
  const servers: { slot: number; court: string; score: { p: number; a: number }; receiver: number }[] = [];
  let lastMode = '';
  for (let i = 0; i < 60 * 60 * 25 && g.mode !== 'over'; i++) {
    if (g.mode === 'serve' && lastMode !== 'serve') {
      servers.push({ slot: g.serverSlot, court: g.serverPlayer.court, score: { ...g.score }, receiver: g.receiverSlot });
    }
    lastMode = g.mode;
    g.update(1 / 60);
    events.push(...g.events.splice(0));
  }
  return { g, events, servers };
}

describe('doubles, four AI players', () => {
  it('has two players a side on the doubles court', () => {
    const g = doubles(1);
    expect(g.players.map((p) => p.team)).toEqual(['p', 'p', 'a', 'a']);
    expect(g.halfW).toBe(COURT.doublesHalfW);
  });

  it('finishes a match with rallies, and every player hits', () => {
    const { g, events } = play(11);
    expect(g.mode).toBe('over');
    const { p, a } = g.score;
    expect(Math.max(p, a)).toBeGreaterThanOrEqual(11);
    const hits = events.filter((e): e is Extract<GameEvent, { type: 'hit' }> => e.type === 'hit');
    const points = events.filter((e) => e.type === 'point').length;
    expect(points).toBe(p + a);
    expect(hits.length / points).toBeGreaterThan(3);
    for (const slot of [0, 1, 2, 3]) expect(hits.some((h) => h.slot === slot)).toBe(true);
  });

  it('serves from the court that matches the score, diagonally to the receiver', () => {
    const { g, servers } = play(5);
    for (const s of servers) {
      const team = g.players[s.slot]!.team;
      expect(s.court).toBe(s.score[team] % 2 === 0 ? 'R' : 'L');
      const rec = g.players[s.receiver]!;
      expect(rec.team).not.toBe(team);
    }
    // The same player keeps serving while their side keeps winning; the serve passes otherwise.
    for (let i = 1; i < servers.length; i++) {
      const prev = servers[i - 1]!, cur = servers[i]!;
      const prevTeam = g.players[prev.slot]!.team;
      const servingSideWon = cur.score[prevTeam] > prev.score[prevTeam];
      if (servingSideWon) expect(cur.slot).toBe(prev.slot);
      else expect(g.players[cur.slot]!.team).not.toBe(prevTeam);
    }
  });

  it('only the receiver returns a serve', () => {
    const { events, g } = play(9);
    let serveFrom = -1, receiverOk = true;
    for (const e of events) {
      if (e.type !== 'hit') continue;
      if (e.shot === 'serveLong' || e.shot === 'serveShort') { serveFrom = e.slot; continue; }
      if (serveFrom >= 0) {
        // The first return of a serve comes from the opposing team, never the server's partner.
        if (g.players[e.slot]!.team === g.players[serveFrom]!.team) receiverOk = false;
        serveFrom = -1;
      }
    }
    expect(receiverOk).toBe(true);
  });

  it('is deterministic for a seed', () => {
    expect(play(4).g.score).toEqual(play(4).g.score);
  });
});

describe('a human with an AI partner', () => {
  it('the partner returns shots that come to its side', () => {
    const g = new Game({ points: 11, difficulty: 'casual', lefty: false, format: 'doubles' }, rng(2));
    const hits: number[] = [];
    for (let i = 0; i < 60 * 60 * 3; i++) {
      g.update(1 / 60);
      for (const e of g.events.splice(0)) if (e.type === 'hit') hits.push(e.slot);
      // The human just stands there; serve when it's their turn.
      if (g.mode === 'serve' && g.serverSlot === g.you && g.modeT > 0.5) g.swing({ dir: 'up', long: false, aim: 0, power: 0.5 });
    }
    expect(hits.filter((s) => s === 1).length).toBeGreaterThan(3);
    expect(hits.includes(0)).toBe(true);
  });

  it('any slot can be driven from outside (remote controller)', () => {
    const g = new Game({ points: 11, difficulty: 'casual', lefty: false, format: 'doubles', controllers: ['human', 'ai', 'remote', 'ai'] }, rng(3));
    expect(g.isHuman(g.players[2]!)).toBe(true);
    g.server = 'a';
    expect(g.serverPlayer.team).toBe('a');
    // A remote far-side server serves through the same call a human uses.
    g.serverSlot = 2;
    g.swing({ dir: 'up', long: false, aim: 0, power: 0.5 }, 0, 2);
    expect(g.sh.lastSlot).toBe(2);
    expect(g.sh.v.z).toBeGreaterThan(0);
  });
});

describe('player stats and gear', () => {
  it('defaults to 1 and adds gear on top, within bounds', () => {
    const p = defaultProfile('You');
    expect(effectiveStats(p)).toEqual({ power: 1, speed: 1, stamina: 1, timing: 1, aim: 1 });
    p.gear.racket = { id: 'r1', name: 'Heavy head', slot: 'racket', mods: { power: 0.1, speed: -0.05 } };
    p.gear.shoes = { id: 's1', name: 'Court grip', slot: 'shoes', mods: { speed: 0.9 } };
    const s = effectiveStats(p);
    expect(s.power).toBeCloseTo(1.1);
    expect(s.speed).toBe(1.6);
  });

  it('a faster player covers more court', () => {
    const run = (speed: number) => {
      const prof = defaultProfile();
      prof.stats.speed = speed;
      const g = new Game({ points: 11, difficulty: 'casual', lefty: false, profiles: [prof] }, rng(1));
      g.server = 'a';
      for (let i = 0; i < 200; i++) g.update(1 / 120); // past the serve
      g.move.x = 1;
      const x0 = g.P.x;
      for (let i = 0; i < 30; i++) g.update(1 / 120);
      return g.P.x - x0;
    };
    expect(run(1.3)).toBeGreaterThan(run(1) * 1.15);
  });
});
