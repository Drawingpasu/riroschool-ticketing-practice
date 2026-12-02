import type { Settings } from "./settings";

// 모든 시간은 "오픈 시각 기준 ms" (0 = 오픈). 음수면 오픈 전.
export type ClubTimeline = {
  fills: number[]; // 경쟁자가 자리를 잡은 시각, 오름차순
  cancels: { at: number; refill: number }[];
};

export type World = { timelines: Record<string, ClubTimeline> };

function randn() {
  let u = 0,
    v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function pickWeighted<T>(items: T[], w: (t: T) => number): T | undefined {
  const total = items.reduce((a, t) => a + w(t), 0);
  if (total <= 0) return undefined;
  let r = Math.random() * total;
  for (const t of items) {
    r -= w(t);
    if (r <= 0) return t;
  }
  return items[items.length - 1];
}

export function buildWorld(s: Settings): World {
  const weight = (pop: number) => Math.pow(pop, 2.2);
  const clubs = s.clubs;
  const taken: Record<string, number> = {};
  const fills: Record<string, number[]> = {};
  clubs.forEach((c) => {
    taken[c.id] = 0;
    fills[c.id] = [];
  });

  type Attempt = { t: number; club: string; tries: number; tried: Set<string> };
  const queue: Attempt[] = [];
  const median = Math.max(0.05, s.medianReact) * 1000;
  for (let i = 0; i < s.students; i++) {
    if (Math.random() * 100 >= s.joinRate) continue;
    let t: number;
    if (Math.random() * 100 < s.lateRate) t = 5000 + Math.random() * 115000;
    else t = Math.max(30, median * Math.exp(s.spread * randn()));
    const c = pickWeighted(clubs, (c) => weight(c.pop));
    if (!c) continue;
    queue.push({ t, club: c.id, tries: 0, tried: new Set([c.id]) });
  }

  // 시간순 처리 (작은 규모라 매번 정렬해도 충분)
  queue.sort((a, b) => a.t - b.t);
  while (queue.length) {
    const a = queue.shift()!;
    const club = clubs.find((c) => c.id === a.club)!;
    if (taken[a.club] < club.cap) {
      taken[a.club]++;
      fills[a.club].push(a.t);
      continue;
    }
    if (!s.retry || a.tries >= 2) continue;
    const open = clubs.filter((c) => !a.tried.has(c.id) && taken[c.id] < c.cap);
    const next = pickWeighted(open, (c) => weight(c.pop));
    if (!next) continue;
    a.tried.add(next.id);
    const na = { ...a, club: next.id, tries: a.tries + 1, t: a.t + 1200 + Math.random() * 2500 };
    const idx = queue.findIndex((q) => q.t > na.t);
    if (idx < 0) queue.push(na);
    else queue.splice(idx, 0, na);
  }

  const timelines: Record<string, ClubTimeline> = {};
  for (const c of clubs) {
    const f = fills[c.id];
    const cancels: ClubTimeline["cancels"] = [];
    if (f.length >= c.cap && s.cancelRate > 0) {
      const fullAt = f[f.length - 1];
      for (let k = 0; k < s.cancelRate; k++) {
        const at = fullAt + 3000 + Math.random() * 90000;
        cancels.push({ at, refill: at + 300 + Math.random() * 2500 * (6 - s.heat) });
      }
    }
    timelines[c.id] = { fills: f, cancels };
  }
  return { timelines };
}

export function countAt(tl: ClubTimeline, t: number) {
  let n = 0;
  for (const f of tl.fills) {
    if (f <= t) n++;
    else break;
  }
  for (const c of tl.cancels) if (c.at <= t && t < c.refill) n--;
  return n;
}

export function fullAt(tl: ClubTimeline, cap: number): number | null {
  return tl.fills.length >= cap ? tl.fills[cap - 1] : null;
}

export function sampleRefresh(s: Settings, t: number) {
  const base = s.refreshMin + Math.random() * Math.max(0, s.refreshMax - s.refreshMin);
  const rush = t >= -1000 && t <= s.rushSeconds * 1000 ? s.rushFactor : 1;
  return base * rush;
}

export function isError(s: Settings, t: number) {
  const inRush = t >= -1000 && t <= s.rushSeconds * 1000;
  return inRush && Math.random() * 100 < s.errorRate;
}
