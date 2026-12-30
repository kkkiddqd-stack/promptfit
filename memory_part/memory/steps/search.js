// ① 메모리 검색. 요청과 원본 문서를 보고 하던 작업인지 판단한 뒤, 관련된 기억을 모아 돌려줌.
// 작업 유형은 아직 모르는 때이므로 습관은 유형마다 모두 꺼내 둠. 유형이 정해지면 evidence.js가 맞는 것을 고름.
import { isAcross, LIMITS } from "../schema.js";
import { kindOf, printOf, rarity, samePart, sameTopic } from "../tools/document.js";
import { habitFor, same } from "../tools/habit.js";
import { asUsual, byModel, byName, byTime, nextPart, sameWay, slotsIn, withoutModel } from "../tools/refer.js";
import { alike } from "../tools/words.js";

export const MEMORIES = ["작업 기록서", "사용자 습관", "원문 기록"];

/**
 * 하던 작업인지 판단함. 위에서부터 차례로 보고 처음 맞는 곳에서 정함
 * 돌려주는 값 { relation: 이어쓰기 | 새 작업 | 애매, work, sure, candidates, why }
 *   sure   확실한지. 주제만 비슷해서 고른 것은 거짓이고, 근거를 한 단계 낮춤
 */
export function relate({ request, document, kind, print, works, here, chosen = null, now }) {
  const go = (work, why, sure = true) => ({ relation: "이어쓰기", work, sure, candidates: [], why });
  const fresh = why => ({ relation: "새 작업", work: null, sure: true, candidates: [], why });
  const unsure = (list, why) => ({ relation: "애매", work: null, sure: false, candidates: list.slice(0, 3), why });

  // 1. 사용자가 화면에서 고름
  if (chosen === "새 작업") return fresh("사용자가 새 작업으로 고름");
  if (chosen) { const work = works.find(one => one.id === chosen); if (work) return go(work, "사용자가 고름"); }
  if (!works.length) return fresh("아직 기록한 작업이 없음");

  // 2. 같은 글을 다시 넣음. 몇 문장을 고쳤거나 일부만 넣어도 찾음
  const page = print && closest(works, work => shareOf(work, old => samePart(print, old)), LIMITS.samePart);
  if (page) return go(page, "같은 글을 다시 넣음");

  // 3. '어제 하던 보고서', 4. '학술제 보고서'
  // 새 글을 함께 넣었으면 그 작업과 주제가 비슷할 때만 따름. '어제 쓴 글인데 봐 줘'는 하던 작업이 아님
  const weigh = print ? rarity(works) : null;
  const topicOf = work => shareOf(work, old => sameTopic(print, old, weigh));
  const fits = work => !print || nextPart(request) || topicOf(work) >= LIMITS.sameTopicHere;
  const timed = byTime(request, works, now);
  if (timed && fits(timed.work)) return go(timed.work, timed.why);
  const named = byName(withoutModel(request), works);
  const called = named.strong ? named.works.filter(fits) : [];
  if (called.length === 1) return go(called[0], "작업의 이름을 부름");
  if (called.length) return unsure(called, "이름이 비슷한 작업이 여럿");

  // 5. 같은 대화
  const sameKind = work => !(kind && work.kind && kind !== work.kind);
  if (here && !print) return go(here, "같은 대화에서 이어지는 요청");
  if (here && nextPart(request)) return go(here, "같은 대화에서 이어지는 글");
  if (here && sameKind(here) && topicOf(here) >= LIMITS.sameTopicHere) return go(here, "같은 대화에서 주제가 비슷한 글을 넣음");

  // 6. 다른 대화에서 이어짐. 짐작이므로 확실하지 않다고 표시함
  const near = print && closest(works.filter(sameKind), topicOf, LIMITS.sameTopic);
  if (near) return go(near, "주제가 비슷한 글을 넣음", false);
  if (print && nextPart(request)) return go(works[0], "이어지는 글이라고 해서 최근 작업으로 봄", false);

  // 7. 글이 있으면 새 작업, 글도 이름도 없으면 애매
  if (print) return fresh(here ? "같은 대화지만 다른 글을 넣음" : "기록에 없는 글");
  if (named.works.length === 1) return go(named.works[0], `기록한 ${named.works[0].kind}가 하나뿐임`, false);
  return unsure(named.works.length ? named.works : works, "원본 문서가 없고, 어느 작업인지 적혀 있지 않음");
}
const shareOf = (work, share) => Math.max(0, ...work.prints.map(share));
/** 점수가 기준을 넘는 작업 가운데 가장 높은 것 */
function closest(works, scoreOf, least) {
  const scored = works.map(work => ({ work, score: scoreOf(work) })).filter(one => one.score >= least);
  return scored.sort((a, b) => b.score - a.score)[0]?.work ?? null;
}

/** 찾은 것이 없을 때의 모양. 메모리를 끄고 견줄 때도 씀 */
export const nothing = () => ({ relation: "새 작업", why: "기억을 쓰지 않음", work: null, like: null, candidates: [], kind: null, memories: [], past: [], tasks: {} });

/** 하던 작업인지 판단하고 관련된 기억을 모음. t는 저장소의 한 묶음 */
export async function search(t, { request, document, chat, work: chosen, use = MEMORIES, now }) {
  const kind = kindOf(request, document), print = printOf(document.text);
  const works = (await t.all("works")).sort((a, b) => b.used - a.used || b.id - a.id);   // 최근에 쓴 순서
  const link = chat ? await t.get("chats", chat) : null;
  const here = works.find(work => work.id === link?.work) ?? null;          // 이 대화에서 하던 작업

  const place = relate({ request, document, kind, print, works, here, chosen, now });
  const others = works.filter(work => work.id !== place.work?.id);
  const also = place.relation === "새 작업" && here && sameWay(request);     // 같은 대화에서 '이것도'
  const like = byModel(request, others, now) ?? (also ? { work: here, slots: slotsIn(request) } : null);
  const kindNow = kind ?? place.work?.kind ?? null;

  const memories = [];
  if (use.includes("작업 기록서")) {
    if (place.work) memories.push(...recordOf(place.work, place.sure ? "강" : "중"));
    if (like) memories.push(...modelOf(like));
  }
  if (use.includes("사용자 습관")) memories.push(...habitsOf(await t.all("habits"), kindNow, asUsual(request)));
  for (const one of memories) one.said = one.request ? (await t.get("requests", one.request))?.text ?? null : null;

  const recent = use.includes("원문 기록") ? await t.latest("requests", 300) : [];
  const short = work => (work ? { id: work.id, title: work.title, kind: work.kind } : null);
  return {
    relation: place.relation, why: place.why, work: short(place.work), candidates: place.candidates.map(short), like: short(like?.work),
    kind: kindNow, memories, past: pastOf(request, recent), tasks: tasksOf(recent),
  };
}

/** 작업 기록서의 지금 값. 같은 유형과 슬롯에서 마지막에 정한 것 */
export function recordOf(work, strength) {
  const last = new Map();
  for (const row of work.values) {
    const key = isAcross(row.slot) ? row.slot : `${row.task}|${row.slot}`, old = last.get(key);
    last.set(key, { ...row, before: old && !same(old.value, row.value) ? old.value : old?.before ?? null });
  }
  const why = `‘${work.title}’에서 정한 값`;
  return [...last.values()].map(({ task, slot, value, before, request }) => ({ from: "작업 기록서", task, slot, value, strength, before, why, request }));
}

/** 본보기로 삼은 작업의 값. '학술제 보고서처럼' */
function modelOf({ work, slots }) {
  const rows = recordOf(work, "강").filter(one => !slots || slots.includes(one.slot));
  return rows.map(one => ({ ...one, like: true, why: `‘${work.title}’처럼 해 달라고 함` }));
}

/** 이 종류의 글에 맞는 습관. usual은 '평소처럼'이라고 했는지 */
function habitsOf(rows, kind, usual) {
  return rows.flatMap(({ task, slot, uses }) => {
    const habit = habitFor(uses, kind);
    if (!habit) return [];
    let strength = habit.status === "후보" ? "약" : habit.told && !habit.far ? "강" : "중";
    if (usual) strength = strength === "약" ? "중" : "강";
    const request = uses.findLast(one => same(one.value, habit.value))?.request ?? null;
    return [{ from: "사용자 습관", task, slot, value: habit.value, strength, before: habit.before, why: usual ? "평소처럼 해 달라고 함" : reasonOf(habit), request }];
  });
}
function reasonOf({ told, mixed, status, count, kind }) {
  if (told) return "직접 고른 값";
  if (mixed) return "글의 종류마다 다른 값을 씀";
  return (status === "확정" ? `작업 ${count}개에서 씀` : "한 번 씀") + (kind ? `(${kind})` : "");
}

/** 이번 요청과 비슷한 지난 요청 두 개까지. 결과를 보고 고친 값이 있으면 그 값으로 */
function pastOf(request, rows) {
  const near = rows.map(row => ({ row, share: alike(request, row.text) })).filter(({ share }) => share >= LIMITS.alike).sort((a, b) => b.share - a.share);
  return near.slice(0, 2).map(({ row }) => {
    const slots = Object.entries(row.slots).map(([slot, one]) => [slot, row.feedback?.[slot] ?? one.value]).filter(([, value]) => value);
    return { text: row.text, task: row.task, slots: Object.fromEntries(slots) };
  });
}
/** 최근 요청 50개의 작업 유형. { 교정: 3, 요약: 1 } */
function tasksOf(rows) {
  const count = {};
  for (const { task } of rows.slice(0, 50)) count[task] = (count[task] ?? 0) + 1;
  return count;
}
