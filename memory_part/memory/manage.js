// 기억 관리. 저장된 기억을 보고, 고치고, 지우고, 파일로 옮길 때 씀. 동의와 기록 끄기도 여기에 있음.
import { isAcross } from "./schema.js";
import { recordOf } from "./steps/search.js";
import { TABLE_NAMES } from "./store.js";
import { BY, same, settle } from "./tools/habit.js";
import { mask } from "./tools/privacy.js";
import { topicWords } from "./tools/words.js";

const setting = async (t, id) => (await t.get("settings", id))?.value;
const recent = async t => (await t.all("works")).sort((a, b) => b.used - a.used || b.id - a.id);
const text = value => mask(value ?? "").trim();

// ── 동의와 기록 ─────────────────────────────────────────────

/** 처음 한 번 받는 동의. 동의하기 전에는 아무것도 저장하지 않음 */
export const agree = t => t.put("settings", { id: "consent", value: true });

/** 기록을 끄고 켬. chat을 넣으면 그 대화만, 비우면 전체. 꺼도 이미 있는 기억은 씀 */
export async function setRecording(t, on, chat = null) {
  if (chat) await t.put("chats", { work: null, ...(await t.get("chats", chat)), id: chat, off: !on });
  else await t.put("settings", { id: "recording", value: Boolean(on) });
}

/** 저장해도 되는지. 동의하고, 기록을 켜 두고, 이 대화의 기록을 끄지 않았을 때만 */
export async function mayRecord(t, chat = null) {
  const { consent, recording, chatOff } = await switches(t, chat);
  return consent && recording && !chatOff;
}
const switches = async (t, chat) => ({
  consent: (await setting(t, "consent")) === true,
  recording: (await setting(t, "recording")) !== false,
  chatOff: Boolean(chat && (await t.get("chats", chat))?.off),
});

/** 동의, 기록 여부, 저장된 양 */
export async function status(t, chat = null) {
  const habits = (await t.all("habits")).map(row => settle(row.uses)?.status);
  return { ...(await switches(t, chat)), works: await t.count("works"), habits: habits.filter(one => one === "확정").length, requests: await t.count("requests") };
}

/** 새 대화의 주소가 나중에 정해졌을 때 작업과 이음. 이미 다른 작업과 이어진 대화는 그대로 둠 */
export async function linkChat(t, chat, work) {
  const row = await t.get("chats", chat);
  if (!row?.work) await t.put("chats", { off: false, ...row, id: chat, work });
}

// ── 보기 ───────────────────────────────────────────────────

/** 최근 작업의 이름만 */
export const works = async (t, limit) => (await recent(t)).slice(0, limit).map(({ id, title, kind }) => ({ id, title, kind }));

/** 관리 화면에 보여 줄 세 기억. 값마다 근거가 된 요청(said)을 함께 줌 */
export async function overview(t) {
  const requests = (await t.all("requests")).reverse(), works = await recent(t);
  const said = id => requests.find(row => row.id === id)?.text ?? null, titleOf = id => works.find(work => work.id === id)?.title ?? "지운 작업";
  return {
    works: works.map(work => ({
      id: work.id, title: work.title, kind: work.kind, created: work.created, used: work.used,
      values: recordOf(work, "강").map(({ task, slot, value, before, request }) => ({ task, slot, value, before, said: said(request) })),
    })),
    habits: (await t.all("habits")).map(row => {
      const habit = settle(row.uses);
      if (!habit) return null;
      const kinds = [...new Set(row.uses.map(use => use.kind).filter(Boolean))].map(kind => ({ kind, habit: settle(row.uses.filter(use => use.kind === kind)) }));
      return {
        id: row.id, task: row.task, slot: row.slot, value: habit.value, status: habit.status, count: habit.count, told: habit.told, before: habit.before,
        others: kinds.filter(one => one.habit?.status === "확정" && !same(one.habit.value, habit.value)).map(one => ({ kind: one.kind, value: one.habit.value })),   // 문서 종류마다 다르게 굳은 값
        said: said(row.uses.findLast(use => same(use.value, habit.value))?.request),
      };
    }).filter(Boolean),
    requests: requests.map(({ id, work, text, task, slots, feedback, target, at }) => ({ id, work: titleOf(work), text, task, slots, feedback, target, at })),
  };
}

// ── 고치기 ──────────────────────────────────────────────────

export async function renameWork(t, id, title) {
  const work = await t.get("works", id), name = text(title);
  if (work && name) await t.put("works", { ...work, title: name, words: topicWords(name) });
}

/** 작업 기록서의 값을 고침. 예전 값은 남음. 비우면 그 슬롯을 지움 */
export async function setValue(t, id, task, slot, value, now) {
  const work = await t.get("works", id), next = text(value);
  if (!work) return;
  if (next) work.values.push({ task, slot, value: next, by: BY.fixed, at: now, request: null });
  else work.values = work.values.filter(one => !(one.slot === slot && (one.task === task || isAcross(slot))));
  await t.put("works", work);
}

/** 습관을 직접 정함. 바로 확정됨. 비우면 그 습관을 지움 */
export async function setHabit(t, task, slot, value, now) {
  const id = `${task}|${slot}`, next = text(value);
  if (!next) return t.del("habits", id);
  const row = (await t.get("habits", id)) ?? { id, task, slot, uses: [] };
  await t.put("habits", { ...row, uses: [...row.uses, { value: next, by: BY.always, work: null, kind: null, at: now, request: null }] });
}

// ── 지우기 ──────────────────────────────────────────────────

/** 지난 요청 하나와, 그 요청이 근거인 값을 함께 지움. 습관은 남은 기록으로 다시 셈 */
export const removeRequest = (t, id) => drop(t, row => row.id === id, use => use.request === id);

/** 작업과, 그 작업에서 나온 습관의 기록과 요청을 모두 지움 */
export async function removeWork(t, id) {
  await t.del("works", id);
  for (const chat of await t.all("chats")) if (chat.work === id) await t.put("chats", { ...chat, work: null });
  await drop(t, row => row.work === id, use => use.work === id);
}

async function drop(t, isRequest, isUse) {
  for (const row of await t.all("requests")) if (isRequest(row)) await t.del("requests", row.id);
  for (const work of await t.all("works")) {
    const values = work.values.filter(one => !isUse(one));
    if (values.length < work.values.length) await t.put("works", { ...work, values });
  }
  for (const row of await t.all("habits")) {
    const uses = row.uses.filter(one => !isUse(one));
    if (!uses.length) await t.del("habits", row.id);
    else if (uses.length < row.uses.length) await t.put("habits", { ...row, uses });
  }
}

/** 모든 기억을 지움. 동의와 기록 설정은 남김 */
export async function removeAll(t) {
  for (const table of MEMORY_TABLES) await t.clear(table);
}
const MEMORY_TABLES = TABLE_NAMES.filter(table => table !== "settings");

// ── 파일로 옮기기 ─────────────────────────────────────────────

/** 파일로 내보낼 내용. 컴퓨터를 바꾸거나 평가에 쓸 때 */
export async function exportAll(t) {
  const tables = {};
  for (const table of MEMORY_TABLES) tables[table] = await t.all(table);
  return { app: "promptfit-memory", version: 1, tables };
}

/** 내보낸 파일로 바꿈. 지금 있는 기억은 지움 */
export async function importAll(t, file) {
  if (file?.app !== "promptfit-memory" || file.version !== 1 || !file.tables) throw new Error("PromptFit에서 내보낸 기억 파일이 아니에요");
  await removeAll(t);
  for (const table of MEMORY_TABLES) for (const row of file.tables[table] ?? []) await t.put(table, row);
}
