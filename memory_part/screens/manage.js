// 기억 관리 화면. 처음 열면 저장에 동의를 받고, 그다음부터 세 기억을 보고 고치고 지움.
import { Memory } from "../memory/index.js";
import { SLOTS, TASKS } from "../memory/schema.js";
import { openStore } from "../memory/store.js";

const memory = new Memory(await openStore());
const main = document.querySelector("#main"), nav = document.querySelector("nav");
const views = { work: workView, habit: habitView, request: requestView, setting: settingView };
let chosen = null;                                                          // 작업 기록서 화면에서 고른 작업

// ── 화면을 그리는 도구 ─────────────────────────────────────────

/** 화면 요소를 만듦. el("button", { onclick }, "저장") */
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.flat().filter(child => child !== null && child !== undefined && child !== false));
  return node;
}
const day = time => new Date(time).toLocaleDateString("ko-KR", { month: "long", day: "numeric" });
const quote = text => text && el("div", { className: "quote" }, `“${text}”`);
const select = (label, names) => el("select", { ariaLabel: label }, names.map(name => el("option", {}, name)));

function toast(text) {
  const box = el("div", { className: "toast", role: "status" }, text);
  document.body.append(box);
  setTimeout(() => box.remove(), 3500);
}

/** 기억을 바꾸는 일을 하고 화면을 다시 그림 */
async function act(job, done) {
  try { await job(); if (done) toast(done); } catch (error) { toast(error.message); }
  await render();
}

async function render() {
  const { consent } = await memory.status();
  nav.hidden = !consent;
  if (!consent) return main.replaceChildren(welcomeView());
  const name = location.hash.slice(1) in views ? location.hash.slice(1) : "work";
  for (const link of nav.querySelectorAll("a")) {
    if (link.hash === `#${name}`) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
  }
  main.replaceChildren(...[await views[name]()].flat());
}

// ── 처음 여는 화면 ───────────────────────────────────────────

function welcomeView() {
  const rows = [
    ["저장하는 것", "보낸 요청(앞 300자), 작업 이름, 말투와 분량 같은 조건, 쓴 AI와 시각"],
    ["저장하지 않는 것", "원본 문서의 내용, AI의 답변. 전화번호와 주민번호 같은 개인정보는 가리고, 건강이나 빚처럼 민감한 이야기가 든 요청은 문장을 남기지 않아요."],
    ["저장하는 곳", "이 컴퓨터의 크롬 안. 밖으로 보내지 않아요."],
  ];
  return el("div", { className: "welcome" },
    el("h2", {}, "지난 작업을 기억해도 될까요?"),
    el("p", { className: "sub" }, "PromptFit은 지난 작업에서 정한 조건을 기억해 두었다가, 다음 요청에서 빠진 조건을 채워요."),
    el("dl", {}, rows.flatMap(([name, text]) => [el("dt", {}, name), el("dd", {}, text)])),
    el("button", { className: "main", onclick: () => act(() => memory.agree(), "이제부터 기억해요") }, "동의하고 시작하기"),
    el("p", { className: "sub small" }, "동의하기 전에는 아무것도 저장하지 않아요. 시작한 뒤에도 설정에서 기록을 끄거나 모두 지울 수 있어요."));
}

// ── 작업 기록서 ──────────────────────────────────────────────

async function workView() {
  const head = [el("h2", {}, "작업 기록서"), el("p", { className: "sub" }, "글마다 정한 조건이에요. 같은 글을 이어서 작업할 때 써요. 값을 누르면 고칠 수 있어요.")];
  const { works } = await memory.overview();
  if (!works.length) return [...head, el("p", { className: "empty" }, "아직 기록한 작업이 없어요.")];
  const now = works.find(work => work.id === chosen) ?? works[0];
  const list = works.map(work => {
    const button = el("button", { onclick: () => { chosen = work.id; render(); } }, work.title, el("small", {}, [work.kind, day(work.used)].filter(Boolean).join(" · ")));
    button.setAttribute("aria-current", work === now);
    return button;
  });
  const rows = now.values.map(({ task, slot, value, before, said }) => el("tr", {},
    el("td", { className: "name" }, slot, el("div", { className: "small" }, task)),
    el("td", {},
      el("input", { type: "text", value, ariaLabel: `${task} ${slot}`, onchange: event => act(() => memory.setValue(now.id, task, slot, event.target.value)) }),
      before && el("span", { className: "old" }, `전: ${before}`), quote(said)),
    el("td", {}, el("button", { className: "plain danger", onclick: () => act(() => memory.setValue(now.id, task, slot, ""), "값을 지웠어요") }, "지우기"))));
  const removeNow = () => confirm(`‘${now.title}’의 기록과 여기에서 나온 습관을 모두 지울까요?`) && act(() => memory.removeWork(now.id), "작업을 지웠어요");
  const detail = el("div", {},
    el("input", { type: "text", className: "title", value: now.title, ariaLabel: "작업 이름", onchange: event => act(() => memory.renameWork(now.id, event.target.value)) }),
    el("p", { className: "sub small" }, `${day(now.created)}에 시작`),
    rows.length ? el("table", {}, el("tr", {}, el("th", {}, "조건"), el("th", {}, "값과 근거가 된 요청"), el("th")), rows) : el("p", { className: "empty" }, "정한 조건이 없어요."),
    adding((task, slot, value) => act(() => memory.setValue(now.id, task, slot, value))),
    el("button", { className: "danger", onclick: removeNow }, "이 작업 지우기"));
  return [...head, el("div", { className: "split" }, el("div", { className: "list" }, list), detail)];
}

/** 유형, 슬롯, 값을 골라 더하는 줄 */
function adding(add) {
  const task = select("작업 유형", TASKS), slot = select("조건", Object.keys(SLOTS));
  const value = el("input", { type: "text", placeholder: "값", ariaLabel: "값" });
  const onsubmit = event => { event.preventDefault(); if (value.value.trim()) add(task.value, slot.value, value.value); };
  return el("form", { className: "bar", onsubmit }, task, slot, value, el("button", {}, "더하기"));
}

// ── 사용자 습관 ──────────────────────────────────────────────

async function habitView() {
  const { habits } = await memory.overview();
  const rows = habits.map(({ task, slot, value, status, count, told, before, others, said }) => el("tr", {},
    el("td", { className: "name" }, slot, el("div", { className: "small" }, task)),
    el("td", {},
      el("input", { type: "text", value, ariaLabel: `${task} ${slot}`, onchange: event => act(() => memory.setHabit(task, slot, event.target.value)) }),
      el("div", { className: "small sub", style: "margin:0" }, told ? "직접 고른 값" : `작업 ${count}개에서 씀`, others.map(one => ` · ${one.kind}에서는 ${one.value}`)),
      before && el("span", { className: "old" }, `전: ${before}`), quote(said)),
    el("td", {},
      el("span", { className: status === "확정" ? "tag" : "tag weak" }, status),
      status === "후보" && el("button", { className: "plain", onclick: () => act(() => memory.setHabit(task, slot, value), "이제부터 새 글에도 써요") }, "확정하기"),
      el("button", { className: "plain danger", onclick: () => act(() => memory.setHabit(task, slot, ""), "습관을 지웠어요") }, "지우기"))));
  return [
    el("h2", {}, "사용자 습관"), el("p", { className: "sub" }, "여러 글에서 되풀이한 조건이에요. 두 작업에서 같은 값을 쓰거나 질문에 답하면 확정되고, 새 글에도 써요."),
    rows.length ? el("table", {}, rows) : el("p", { className: "empty" }, "아직 쌓인 습관이 없어요."),
    el("h3", {}, "늘 원하는 방식을 직접 더하기"), adding((task, slot, value) => act(() => memory.setHabit(task, slot, value), "이제부터 새 글에도 써요")),
  ];
}

// ── 원문 기록 ────────────────────────────────────────────────

const HOW = { CONFIRM: "요청에 적음", INFER: "기억으로 채움", ASK: "물어보고 정함" };
const howOf = ({ value, action, edited }) => (!value ? "채운 값을 뺌" : edited && action === "INFER" ? "채운 값을 고침" : HOW[action]);
async function requestView() {
  const { requests } = await memory.overview();
  const rows = requests.slice(0, 200).map(({ id, work, text, task, slots, feedback, target, at }) => el("tr", {},
    el("td", {}, text, el("div", { className: "small sub", style: "margin:0" }, [work, task, target, day(at)].filter(Boolean).join(" · "))),
    el("td", { className: "small" },
      Object.entries(slots).map(([slot, one]) => el("div", {}, `${slot}: ${one.value ?? ""} `, el("span", { className: "quote" }, howOf(one)))),
      Object.entries(feedback ?? {}).map(([slot, value]) => el("div", {}, `${slot}: ${value} `, el("span", { className: "old" }, "결과를 보고 고침")))),
    el("td", {}, el("button", { className: "plain danger", onclick: () => act(() => memory.removeRequest(id), "요청과 여기에서 나온 값을 지웠어요") }, "지우기"))));
  return [
    el("h2", {}, "원문 기록"), el("p", { className: "sub" }, "보낸 요청과 그때 정한 조건이에요. 위의 두 기억이 어디에서 나왔는지 보여 줘요."),
    rows.length ? el("table", {}, el("tr", {}, el("th", {}, "요청"), el("th", {}, "정한 조건"), el("th")), rows) : el("p", { className: "empty" }, "아직 보낸 요청이 없어요."),
  ];
}

// ── 설정 ───────────────────────────────────────────────────

async function settingView() {
  const { recording, works, habits, requests } = await memory.status();
  const file = el("input", { type: "file", accept: ".json", hidden: true, onchange: () => {
    if (file.files[0] && confirm("지금 기억을 모두 지우고 이 파일의 기억으로 바꿀까요?")) act(async () => memory.importAll(JSON.parse(await file.files[0].text())), "기억을 가져왔어요");
  } });
  const removeAll = () => confirm("모든 기억을 지울까요? 되돌릴 수 없어요.") && act(() => memory.removeAll(), "모두 지웠어요");
  const row = (name, text, ...buttons) => el("div", { className: "row" },
    el("div", {}, el("strong", {}, name), el("p", { className: "sub" }, text)), el("div", { className: "bar" }, buttons));
  return [
    el("h2", {}, "설정"),
    row("기록", recording ? "보낸 요청에서 정한 조건을 저장하고 있어요. 끄면 새로 저장하지 않고, 이미 있는 기억만 써요." : "지금은 새로 저장하지 않아요. 이미 있는 기억은 계속 써요.",
      el("button", { className: recording ? "" : "main", onclick: () => act(() => memory.setRecording(!recording)) }, recording ? "끄기" : "켜기")),
    row("저장된 기억", `작업 ${works}개, 확정된 습관 ${habits}개, 지난 요청 ${requests}개`,
      el("button", { onclick: exportFile }, "내보내기"), el("button", { onclick: () => file.click() }, "가져오기"), file),
    row("모두 지우기", "세 기억을 모두 지워요. 되돌릴 수 없어요.",
      el("button", { className: "danger", onclick: removeAll }, "모두 지우기")),
  ];
}

async function exportFile() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(await memory.exportAll(), null, 1)], { type: "application/json" }));
  el("a", { href: url, download: `PromptFit_기억_${new Date().toLocaleDateString("sv-SE")}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

addEventListener("hashchange", render);
addEventListener("focus", () => { if (!document.activeElement?.matches("input, select")) render(); });   // 다른 창에서 저장한 것을 바로 보여 줌
await render();
