// 저장. 최적화 프롬프트를 보낸 뒤, 확인된 슬롯을 세 기억에 나누어 적음. 결과물을 보고 고친 것(피드백)도 여기에서 더함.
//
// 슬롯마다 정해진 경로와 저장하는 법
//   행동      사용자가 한 일        작업 기록서      사용자 습관
//   CONFIRM   요청에 적음           저장             1회로 셈. '앞으로는'이면 바로 확정
//   ASK       질문에 답함           저장             바로 확정
//   INFER     그대로 둠             저장             세지 않음. 추론한 값이 다시 근거가 되면 틀린 값도 굳어지기 때문
//   INFER     고침(edited)          저장             1회로 셈
//   INFER     뺌(edited, 값 없음)   그대로 둠        두 작업에서 빼면 후보로 내림
import { mayRecord } from "../manage.js";
import { isAcross, keepOf, LIMITS, nameOf } from "../schema.js";
import { headOf, kindOf, printOf, samePart, titleOf } from "../tools/document.js";
import { BY, same } from "../tools/habit.js";
import { isSecret, onlyNow, onward } from "../tools/orders.js";
import { clean, mask, strip } from "../tools/privacy.js";
import { dayOf } from "../tools/refer.js";
import { topicWords } from "../tools/words.js";

const ACTIONS = { CONFIRM: BY.said, ASK: BY.answered, INFER: BY.kept };

/**
 *   found   search()가 돌려준 것
 *   work    화면에서 작업을 바꿨으면 작업 번호나 "새 작업". 비우면 found의 판단을 따름
 *   task    확정한 작업 유형
 *   slots   { 말투: { value, action: "CONFIRM" | "INFER" | "ASK", edited } }
 *   target  쓴 AI. "GPT", "Claude", "Gemini"
 * 돌려주는 값 { id 요청 번호, work, saved: [{ slot, value, to }] }. 저장하지 않았으면 null
 */
export async function save(t, { found, request, document, chat, target = null, task, slots = {}, work: chosen = null, now }) {
  if (isSecret(request) || !(await mayRecord(t, chat))) return null;
  const type = nameOf(task), kind = kindOf(request, document), print = printOf(document.text), once = onlyNow(request);
  const rows = Object.entries(slots).map(([slot, one]) => readSlot(nameOf(slot), one, found, type)).filter(Boolean);
  const said = Object.fromEntries(rows.filter(row => row.by === BY.said).map(row => [row.slot, row.value]));
  const always = onward(request, said);
  for (const row of rows) if (always.slots.includes(row.slot)) Object.assign(row, { by: BY.always, only: Boolean(always.kind) });

  const old = chosen === "새 작업" ? null : chosen ?? found.work?.id ?? null;
  let work = old ? await t.get("works", old) : null;
  if (!work && !print && !rows.length) return null;                         // 글도 정한 것도 없는 요청은 남기지 않음
  if (!work) {
    const title = titleOf(request, document, kind, now), words = topicWords(mask(strip(`${title} ${headOf(document.text) ?? ""}`)));
    work = { title, kind, words, prints: [], values: [], days: [], created: now, used: now };
    work.id = await t.put("works", work);
  }

  const kept = rows.map(({ slot, value, action, edited, by }) => [slot, { value: by === BY.removed ? null : value, action, ...(edited && { edited }) }]);
  const id = await t.put("requests", { work: work.id, text: clean(request).slice(0, LIMITS.keepText), task: type, slots: Object.fromEntries(kept), feedback: null, target, at: now });

  const saved = once ? [] : await write(t, work, rows, { task: type, kind: always.kind ?? kind ?? work.kind, request: id, now });   // '이번만'이면 요청만 남김
  if (print && !work.prints.some(old => samePart(old, print) > 0.9)) work.prints = [...work.prints, print].slice(-4);
  await t.put("works", { ...work, kind: work.kind ?? kind, days: [...new Set([...work.days, dayOf(now)])].slice(-60), used: now });
  if (chat) await t.put("chats", { off: false, ...(await t.get("chats", chat)), id: chat, work: work.id });
  await tidy(t);
  return { id, work: { id: work.id, title: work.title }, saved };
}

/** 파이프라인이 준 슬롯 하나를 { slot, value, by }로 맞춤 */
function readSlot(slot, one, found, task) {
  const { value: raw = null, action = "CONFIRM", edited = false } = one && typeof one === "object" ? one : { value: one };
  if (!(action in ACTIONS)) throw new Error(`행동은 CONFIRM, INFER, ASK 중 하나여야 함: ${action}`);
  const value = raw === null || raw === undefined ? "" : mask(raw).trim();
  const by = edited && action !== "ASK" ? BY.fixed : ACTIONS[action];
  if (value && by !== BY.kept) return { slot, value, action, edited, by };
  if (value) return { slot, value, action, edited, by, source: found.memories.find(row => row.slot === slot && same(row.value, value))?.request ?? null };
  if (!edited) return null;                                                 // 값을 정하지 않은 슬롯
  const old = found.memories.find(row => row.from === "사용자 습관" && row.slot === slot && row.task === task);
  return old ? { slot, value: old.value, action, edited, by: BY.removed } : null;
}

/** 작업 기록서와 습관에 값을 적음 */
async function write(t, work, rows, { task, kind, request, now }) {
  const saved = [];
  for (const { slot, value, by, only, source = request } of rows) {         // source는 근거가 된 요청. 기억으로 채운 값이면 그 기억의 요청
    const to = [], base = { value, by, at: now, request: source };
    if (by !== BY.removed) {
      const old = work.values.findLast(one => one.slot === slot && (one.task === task || isAcross(slot)));
      if (!old || !same(old.value, value)) { work.values.push({ task, slot, ...base }); to.push("작업 기록서"); }
    }
    if (by !== BY.kept && (keepOf(slot, task) === "습관" || by === BY.always)) {
      const id = `${task}|${slot}`, habit = (await t.get("habits", id)) ?? { id, task, slot, uses: [] };
      const use = { ...base, work: work.id, kind: by === BY.always && !only ? null : kind, ...(only && { only }) };
      habit.uses = [...habit.uses, use].slice(-60);
      await t.put("habits", habit);
      if (by !== BY.removed) to.push("사용자 습관");
    }
    if (to.length) saved.push({ slot, value, to });
  }
  return saved;
}

/**
 * 결과물을 보고 고친 것을 더함. feedback(12, { 말투: "해요체" })
 *   id  save()가 돌려준 요청 번호
 */
export async function feedback(t, id, slots, now) {
  const row = await t.get("requests", id), work = row && (await t.get("works", row.work));
  if (!work || !(await mayRecord(t))) return null;
  const rows = Object.entries(slots).filter(([, value]) => value).map(([slot, value]) => ({ slot: nameOf(slot), value: mask(value).trim(), by: BY.fixed }));
  const saved = await write(t, work, rows, { task: row.task, kind: work.kind, request: id, now });
  await t.put("works", { ...work, used: now });
  await t.put("requests", { ...row, feedback: { ...row.feedback, ...Object.fromEntries(rows.map(one => [one.slot, one.value])) } });
  return { id, work: { id: work.id, title: work.title }, saved };
}

/** 지난 요청이 너무 많아지면 근거로 쓰이지 않는 오래된 것부터 지움 */
async function tidy(t) {
  if ((await t.count("requests")) <= LIMITS.keepRequests) return;
  const values = (await t.all("works")).flatMap(work => work.values), uses = (await t.all("habits")).flatMap(habit => habit.uses);
  const used = new Set([...values, ...uses].map(one => one.request));
  const free = (await t.all("requests")).filter(one => !used.has(one.id));
  for (const row of free.slice(0, Math.ceil(LIMITS.keepRequests / 10))) await t.del("requests", row.id);
}
