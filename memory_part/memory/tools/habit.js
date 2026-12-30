// 습관을 정하는 규칙. 언제 어느 작업에서 어떤 값을 썼는지(uses)를 보고, 지금의 습관을 셈.
//   확정  서로 다른 작업 2개에서 잇달아 같은 값을 씀. 또는 질문에 답하거나 '앞으로'라고 말함
//   후보  한 번만 씀
//   바뀜  굳은 습관과 다른 값을 작업 2개에서 잇달아 쓰면 새 값으로 바뀜. 한 번은 그 작업에만 적용
import { LIMITS } from "../schema.js";

/** 값이 정해진 경로 */
export const BY = {
  said: "요청",      // 요청에 적음
  answered: "답변",  // 질문에 답함
  fixed: "고침",     // 추론한 값이나 결과를 보고 고침
  kept: "그대로 둠", // 추론한 값을 그대로 둠
  removed: "뺌",     // 추론한 값을 뺌
  always: "앞으로",  // '앞으로는'이라고 말하거나 관리 화면에서 직접 정함
};
export const same = (a, b) => plain(a) === plain(b);
const plain = value => String(value).toLowerCase().replace(/[\s.,·'"“”]/g, "");
const isTold = use => use.by === BY.answered || use.by === BY.always;

/** 쓴 기록 → { value, status, told, count, before }. 기록이 없으면 null */
export function settle(uses) {
  const last = new Map();                                                   // 한 작업 안에서 여러 번 쓴 것은 마지막 하나만 셈
  uses.forEach((use, i) => { const key = use.work ?? `직접 ${i}`; last.delete(key); last.set(key, use); });
  let now = null, rival = null;                                             // 지금 습관과, 그와 다른 값
  let removed = 0;
  for (const { value, by, ...use } of last.values()) {
    if (by === BY.removed) {                                                // 서로 다른 작업에서 두 번 빼면 후보로 내림
      if (now && same(now.value, value) && ++removed >= LIMITS.confirm) { rival = { value: now.value, count: 0 }; now = null; }
      continue;
    }
    const told = isTold({ by, ...use });
    if (now && same(now.value, value)) { Object.assign(now, { count: now.count + 1, told: now.told || told }); rival = null; removed = 0; continue; }
    rival = rival && same(rival.value, value) ? { value, count: rival.count + 1 } : { value, count: 1 };
    if (told || rival.count >= LIMITS.confirm) { now = { value, count: rival.count, told, before: now?.value ?? null }; rival = null; removed = 0; }
  }
  if (now) return { ...now, status: "확정", rival: rival?.value ?? null };
  return rival ? { value: rival.value, count: rival.count, told: false, before: null, status: "후보", rival: null } : null;
}

/**
 * 이번 글에 맞는 습관. 같은 종류의 글에서 쓴 값을 먼저 보고, 없으면 전체에서 봄
 *   '보고서는 격식체, 감상문은 해요체'처럼 종류마다 다른 습관을 구분하기 위함
 */
export function habitFor(uses, kind) {
  const open = uses.filter(use => !(use.only && use.kind !== kind));         // '앞으로 보고서는'이라고 못 박은 것은 보고서에만
  const all = settle(open), mine = kind ? settle(open.filter(use => use.kind === kind)) : null;
  if (mine?.status === "확정") return { ...mine, kind };
  if (mine && all && !same(mine.value, all.value)) return { ...mine, kind };  // 이 종류의 글에서는 한 번 다른 값을 씀. 후보로 둠
  if (!all || all.status !== "확정") return all;
  const others = new Set(uses.map(use => use.kind).filter(Boolean)), values = new Set();
  for (const one of others) { const habit = settle(open.filter(use => use.kind === one)); if (habit?.status === "확정") values.add(plain(habit.value)); }
  if (values.size > 1 && !mine) return { ...all, status: "후보", mixed: true };   // 종류마다 값이 다른데 이 종류의 글은 처음
  return { ...all, far: !mine && !open.some(use => isTold(use) && !use.kind) };   // 다른 종류의 글에서 답한 값. 종류를 모르는 글도 같음
}
