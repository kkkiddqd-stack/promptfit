// 시험 항목. 규칙마다 실제로 그렇게 동작하는지 확인함. 터미널(run.mjs)과 크롬(run.html)에서 같은 항목을 씀.
import { Memory } from "../memory/index.js";
import { evidence } from "../memory/steps/evidence.js";
import { nothing } from "../memory/steps/search.js";

// ── 시험에 쓰는 글과 도구 ─────────────────────────────────────
const REPORT = `학술제 운영 결과 보고서
이번 학술제에는 학생 320명이 참여했고, 체험 부스 12개를 운영했다. 참여자 만족도는 5점 만점에 4.3점으로 지난해보다 0.4점 올랐다. 다만 오후 시간대에 부스마다 줄이 길어 대기 시간이 길다는 의견이 많았다. 내년 학술제에는 부스별 예약제를 도입하고 안내 인원을 늘릴 계획이다.`;
const REPORT_END = `학술제 운영 결과를 종합하면 체험 부스의 만족도는 높았지만 대기 시간이 가장 큰 불만이었다. 부스 예약제와 안내 인원 확대를 먼저 추진하고, 참여 학생의 의견을 학기마다 모아 운영 방식에 반영한다.`;
const MARKET = `중고 거래 플랫폼 시장 보고서
국내 중고 거래 규모는 해마다 커지고 있다. 이용자는 가격보다 거래의 안전을 중요하게 여기며, 안전 결제를 제공하는 플랫폼의 재이용률이 높다. 판매자 인증과 분쟁 조정 제도가 경쟁력을 가르는 요소로 떠올랐다.`;
const NOVEL = `『아몬드』를 읽고
주인공 윤재는 감정을 느끼지 못한다. 그런 윤재가 곤이를 만나 조금씩 달라지는 모습이 오래 마음에 남았다. 다른 사람의 아픔을 안다는 것이 무엇인지 다시 생각하게 만드는 소설이다.`;
const MOVIE = `영화 리틀 포레스트 감상문
혜원은 도시에서 지친 마음을 안고 고향으로 돌아온다. 계절마다 직접 기른 재료로 밥을 지어 먹는 장면이 가장 좋았다. 쉬어 가도 괜찮다고 말해 주는 영화였다.`;
const CELL = `세포 호흡 정리
세포 호흡은 포도당을 분해해 에너지를 얻는 과정이다. 해당 과정, 시트르산 회로, 전자 전달계의 세 단계로 이루어진다. 산소가 있을 때 포도당 한 분자에서 가장 많은 에너지가 나온다.`;
const DAY = 86_400_000, START = new Date(2026, 11, 7, 10).getTime();        // 2026년 12월 7일 월요일 오전 10시

function equal(got, want) {
  const [a, b] = [got, want].map(one => JSON.stringify(one));
  if (a !== b) throw new Error(`기대한 값 ${b}, 나온 값 ${a}`);
}
const ok = (value, text = "참이어야 함") => { if (!value) throw new Error(text); };

/** 사용자 한 명. 요청을 보내고 저장하는 일을 한 줄로 줄임 */
class User {
  constructor(store) {
    this.time = START;
    this.memory = new Memory(store, () => this.time);
  }
  later(days) { this.time += days * DAY; }
  /** 요청 하나를 끝까지 처리함. slots는 { 말투: "해요체" }(요청에 적음) 또는 { 말투: ["해요체", "ASK"] } */
  async send(request, document, task, slots = {}, { chat = null, work = null, target = "GPT" } = {}) {
    this.time += 60_000;
    const found = await this.memory.search({ request, document, chat, work });
    const given = Object.fromEntries(Object.entries(slots).map(([slot, one]) => [slot, Array.isArray(one) ? { value: one[0], action: one[1], edited: one[2] ?? false } : { value: one, action: "CONFIRM" }]));
    return { found, saved: await this.memory.save({ request, document, chat, found, task, slots: given, target, work }) };
  }
  look(request, document, more = {}) { this.time += 60_000; return this.memory.search({ request, document, ...more }); }
  /** 유형과 슬롯의 근거 [값, 세기] */
  async proof(request, document, task, slot, more) {
    const one = this.memory.evidence(await this.look(request, document, more), { task })[slot];
    return [one.value, one.strength];
  }
}

// ── 항목 ───────────────────────────────────────────────────
/** [묶음, 확인할 것, 시험(user)] */
export const checks = [
  // ① 메모리 검색: 하던 작업인지
  ["① 검색", "기억이 없으면 새 작업", async u => equal((await u.look("이 보고서 다듬어 줘", REPORT)).relation, "새 작업")],
  ["① 검색", "같은 글을 다시 넣으면 하던 작업. 대화와 AI가 달라도 찾음", async u => {
    await u.send("이 보고서 다듬어 줘", REPORT, "교정", {}, { chat: "GPT 1" });
    const found = await u.look("세 문장으로 줄여 줘", REPORT, { chat: "Claude 9" });
    equal([found.relation, found.why, found.work.title], ["이어쓰기", "같은 글을 다시 넣음", "학술제 운영 결과 보고서"]);
  }],
  ["① 검색", "몇 문장을 고친 글도 같은 글로 봄", async u => {
    await u.send("이 보고서 다듬어 줘", REPORT, "교정");
    equal((await u.look("요약해 줘", REPORT.replace("참여했고", "참여하였으며").replace("올랐다", "상승하였다").replace("많았다", "다수 있었다"))).why, "같은 글을 다시 넣음");
  }],
  ["① 검색", "글의 일부만 넣어도 같은 글로 봄", async u => {
    await u.send("이 보고서 다듬어 줘", REPORT, "교정");
    equal((await u.look("이 부분만 더 짧게", REPORT.split("다만 ")[1])).why, "같은 글을 다시 넣음");
  }],
  ["① 검색", "다른 보고서는 새 작업", async u => {
    await u.send("이 보고서 다듬어 줘", REPORT, "교정");
    equal((await u.look("이 보고서 다듬어 줘", MARKET)).relation, "새 작업");
  }],
  ["① 검색", "작업의 이름을 부르면 찾음", async u => {
    await u.send("이 보고서 다듬어 줘", REPORT, "교정"); await u.send("이 보고서 다듬어 줘", MARKET, "교정");
    const found = await u.look("학술제 보고서 제목만 다시 지어 줘");
    equal([found.why, found.work.title], ["작업의 이름을 부름", "학술제 운영 결과 보고서"]);
  }],
  ["① 검색", "‘어제 하던 보고서’는 어제 쓴 작업", async u => {
    await u.send("이 보고서 다듬어 줘", MARKET, "교정"); u.later(1);
    await u.send("이 보고서 다듬어 줘", REPORT, "교정"); u.later(1);
    await u.send("감상문 다듬어 줘", NOVEL, "교정");
    equal((await u.look("어제 하던 보고서 이어서 요약해 줘")).work.title, "학술제 운영 결과 보고서");
  }],
  ["① 검색", "‘어제 쓴 글인데’라고 하며 새 글을 넣으면 새 작업", async u => {
    await u.send("이 보고서 다듬어 줘", REPORT, "교정"); u.later(1);
    equal((await u.look("어제 쓴 글인데 맞춤법 좀 봐 줘", MOVIE)).relation, "새 작업");
  }],
  ["① 검색", "같은 대화에서 글 없이 말하면 이어쓰기", async u => {
    await u.send("이 보고서 다듬어 줘", REPORT, "교정", {}, { chat: "GPT 1" });
    equal((await u.look("좀 더 짧게", "", { chat: "GPT 1" })).why, "같은 대화에서 이어지는 요청");
  }],
  ["① 검색", "같은 대화라도 종류가 다른 글이면 새 작업", async u => {
    await u.send("이 보고서 다듬어 줘", REPORT, "교정", {}, { chat: "GPT 1" });
    equal((await u.look("이 감상문도 다듬어 줘", MOVIE, { chat: "GPT 1" })).relation, "새 작업");
  }],
  ["① 검색", "같은 보고서의 결론은 주제로 이어 붙임", async u => {
    await u.send("이 보고서 다듬어 줘", REPORT, "교정", {}, { chat: "GPT 1" });
    const found = await u.look("이 결론 다듬어 줘", REPORT_END, { chat: "GPT 1" });
    equal(found.relation, "이어쓰기");
  }],
  ["① 검색", "다른 대화에서 주제로만 이어 붙인 작업은 근거를 한 단계 낮춤", async u => {
    await u.send("이 보고서 다듬어 줘", REPORT, "교정", { "수정 범위": "문장까지" }, { chat: "GPT 1" });
    const found = await u.look("이 결론 다듬어 줘", REPORT_END, { chat: "GPT 2" });
    equal([found.why, found.memories.find(one => one.from === "작업 기록서").strength], ["주제가 비슷한 글을 넣음", "중"]);
  }],
  ["① 검색", "글도 이름도 없으면 애매하다고 하고 최근 작업을 후보로 줌", async u => {
    await u.send("이 보고서 다듬어 줘", REPORT, "교정"); await u.send("이 감상문 다듬어 줘", NOVEL, "교정");
    const found = await u.look("더 짧게 해 줘");
    equal([found.relation, found.candidates.length, found.memories.filter(one => one.from === "작업 기록서").length], ["애매", 2, 0]);
  }],
  ["① 검색", "사용자가 고른 작업을 가장 먼저 따름", async u => {
    const { saved } = await u.send("이 보고서 다듬어 줘", REPORT, "교정");
    await u.send("이 감상문 다듬어 줘", NOVEL, "교정");
    equal((await u.look("더 짧게 해 줘", "", { work: saved.work.id })).work.title, "학술제 운영 결과 보고서");
    equal((await u.look("이 보고서 다듬어 줘", REPORT, { work: "새 작업" })).relation, "새 작업");
  }],
  ["① 검색", "‘학술제 보고서처럼’은 본보기로만 씀", async u => {
    await u.send("이 보고서 다듬어 줘", REPORT, "교정", { "수정 범위": "문장까지", "말투": "격식체" });
    const found = await u.look("이 보고서도 학술제 보고서처럼 다듬어 줘", MARKET);
    equal([found.relation, found.like.title, found.memories.find(one => one.like && one.slot === "수정 범위").value], ["새 작업", "학술제 운영 결과 보고서", "문장까지"]);
  }],
  ["① 검색", "같은 대화에서 ‘이 글도’라고 하면 앞 작업을 본보기로 씀", async u => {
    await u.send("이 보고서 다듬어 줘", REPORT, "교정", { "수정 범위": "문장까지" }, { chat: "GPT 1" });
    const found = await u.look("이 글도 다듬어 줘", CELL, { chat: "GPT 1" });
    equal([found.relation, found.like.title], ["새 작업", "학술제 운영 결과 보고서"]);
    equal((await u.look("이 글 다듬어 줘", CELL, { chat: "GPT 1" })).like, null);
  }],
  ["① 검색", "요청 칸에 글을 함께 적어도 나누어 읽음", async u => {
    await u.send(`이 보고서 다듬어 줘\n\n${REPORT}`, null, "교정");
    equal((await u.look("요약해 줘", REPORT)).why, "같은 글을 다시 넣음");
    equal((await u.memory.overview()).requests[0].text, "이 보고서 다듬어 줘");
  }],
  ["① 검색", "비슷한 지난 요청을 함께 줌. 결과를 보고 고친 값이 있으면 그 값으로", async u => {
    const { saved } = await u.send("이 글 자연스럽게 다듬어 줘", NOVEL, "교정", { "말투": "격식체" });
    await u.memory.feedback(saved.id, { "말투": "해요체" });
    const found = await u.look("이 글 좀 자연스럽게 다듬어 줘", MARKET);
    equal(found.past.map(one => [one.text, one.slots]), [["이 글 자연스럽게 다듬어 줘", { "말투": "해요체" }]]);
    equal(found.tasks, { "교정": 1 });
  }],
  ["① 검색", "use로 기억을 끄면 그 기억을 쓰지 않음", async u => {
    await u.send("이 보고서 다듬어 줘", REPORT, "교정", { "말투": "격식체" });
    equal((await u.look("요약해 줘", REPORT, { use: ["사용자 습관"] })).memories.map(one => one.from), ["사용자 습관"]);
    equal((await u.look("요약해 줘", REPORT, { use: [] })).memories, []);
  }],

  // ② 소형 모델에 넣을 글
  ["② 입력", "요청, 메모리, 문서의 순서로 적음", async u => {
    const input = { request: "이 보고서 다듬어 줘", document: REPORT };
    const text = u.memory.buildInput(input, await u.look(input.request, input.document));
    equal(text.match(/^\[.+\]$/gm), ["[사용자 요청]", "[사용자 메모리]", "[원본 문서]"]);
    ok(text.includes("[사용자 메모리]\n없음"));
  }],
  ["② 입력", "메모리는 한 줄에 하나씩 적음", async u => {
    await u.send("이 보고서 격식체로 다듬어 줘", REPORT, "교정", { "말투": "격식체" }, { chat: "GPT 1" });
    equal(u.memory.memoryText(await u.look("세 문장으로 요약해 줘", REPORT)).split("\n"), ["지난 작업 유형 | 교정 1", "작업 기록서 | 교정 | 말투: 격식체 (이 작업)"]);
  }],
  ["② 입력", "긴 문서는 앞과 끝만 넣음", async u => {
    const text = u.memory.buildInput({ request: "요약해 줘", document: "가".repeat(3000) + "끝" }, nothing(), { documentLetters: 100 });
    ok(text.length < 200 && text.endsWith("끝") && text.includes(" … "));
  }],

  // ④에 넘길 근거
  ["④ 근거", "이 작업에서 정한 값은 강", async u => {
    await u.send("이 보고서 격식체로 다듬어 줘", REPORT, "교정", { "말투": "격식체" });
    equal(await u.proof("더 다듬어 줘", REPORT, "교정", "말투"), ["격식체", "강"]);
  }],
  ["④ 근거", "교정하다가 요약해도 말투는 이어짐", async u => {
    await u.send("이 보고서 격식체로 다듬어 줘", REPORT, "교정", { "말투": "격식체", "수정 범위": "문장까지" });
    equal(await u.proof("요약해 줘", REPORT, "요약", "말투"), ["격식체", "강"]);
    equal(await u.proof("요약해 줘", REPORT, "요약", "수정 범위"), ["문장까지", "약"]);
  }],
  ["④ 근거", "새 글에서 한 번 쓴 값은 약, 두 작업에서 쓴 값은 중, 직접 답한 값은 강", async u => {
    await u.send("이 보고서 맞춤법만 고쳐 줘", REPORT, "교정", { "수정 범위": "맞춤법만" });
    equal(await u.proof("이 보고서 다듬어 줘", CELL, "교정", "수정 범위"), ["맞춤법만", "약"]);
    await u.send("이 보고서 맞춤법만 고쳐 줘", MARKET, "교정", { "수정 범위": "맞춤법만" });
    equal(await u.proof("이 보고서 다듬어 줘", CELL, "교정", "수정 범위"), ["맞춤법만", "중"]);
    await u.send("이 글 다듬어 줘", NOVEL, "교정", { "출력 형식": ["표", "ASK"] });
    equal(await u.proof("이 글 다듬어 줘", MOVIE, "교정", "출력 형식"), ["표", "강"]);
  }],
  ["④ 근거", "다른 종류의 글에서 직접 답한 값은 중", async u => {
    await u.send("이 감상문 다듬어 줘", NOVEL, "교정", { "말투": ["해요체", "ASK"] });
    equal(await u.proof("이 감상문 다듬어 줘", MOVIE, "교정", "말투"), ["해요체", "강"]);
    equal(await u.proof("이 보고서 다듬어 줘", MARKET, "교정", "말투"), ["해요체", "중"]);
  }],
  ["④ 근거", "기억이 없는 슬롯은 없음", async u => equal(await u.proof("이 보고서 다듬어 줘", REPORT, "교정", "말투"), [null, "없음"])],
  ["④ 근거", "예측이 기억과 다르면 알려 줌", async u => {
    await u.send("이 보고서 격식체로 다듬어 줘", REPORT, "교정", { "말투": "격식체" });
    const found = await u.look("이 보고서 다듬어 줘", REPORT);
    equal(["해요체", "격식체"].map(value => evidence(found, { task: "교정", slots: { "말투": { value, confidence: 0.6 } } })["말투"].conflict), [true, false]);
  }],
  ["④ 근거", "근거가 된 지난 요청을 함께 줌", async u => {
    await u.send("이 보고서 격식체로 다듬어 줘", REPORT, "교정", { "말투": "격식체" });
    equal(evidence(await u.look("이 보고서 다듬어 줘", REPORT), { task: "교정" })["말투"].said, "이 보고서 격식체로 다듬어 줘");
  }],
  ["④ 근거", "‘평소처럼’이라고 하면 습관을 한 단계 올려 봄", async u => {
    await u.send("이 감상문 해요체로 다듬어 줘", NOVEL, "교정", { "말투": "해요체" });
    equal(await u.proof("평소처럼 다듬어 줘", MOVIE, "교정", "말투"), ["해요체", "중"]);
  }],

  // 저장: 세 기억에 나누어 적기
  ["저장", "값을 바꾸면 지금 값과 예전 값을 함께 둠", async u => {
    await u.send("격식체로 다듬어 줘", REPORT, "교정", { "말투": "격식체" }); await u.send("해요체로 바꿔 줘", REPORT, "교정", { "말투": "해요체" });
    const [one] = (await u.memory.overview()).works[0].values;
    equal([one.value, one.before], ["해요체", "격식체"]);
  }],
  ["저장", "기억으로 채운 값을 그대로 두면 습관으로 세지 않음", async u => {
    await u.send("해요체로 다듬어 줘", NOVEL, "교정", { "말투": "해요체" });
    await u.send("이 감상문 다듬어 줘", MOVIE, "교정", { "말투": ["해요체", "INFER"] });
    const [habit] = (await u.memory.overview()).habits;
    equal([habit.value, habit.status, habit.count], ["해요체", "후보", 1]);
  }],
  ["저장", "기억으로 채운 값의 근거는 처음 정한 요청으로 남김", async u => {
    await u.send("앞으로는 해요체로 써 줘", NOVEL, "교정", { "말투": "해요체" });
    await u.send("이 감상문 다듬어 줘", MOVIE, "교정", { "말투": ["해요체", "INFER"] });
    equal((await u.memory.overview()).works[0].values.map(one => one.said), ["앞으로는 해요체로 써 줘"]);
  }],
  ["저장", "굳은 습관은 한 번 다르게 써도 그대로, 두 작업에서 다르게 쓰면 바뀜", async u => {
    const say = (document, value) => u.send(`${value}로 다듬어 줘`, document, "교정", { "말투": value }), habit = async () => (await u.memory.overview()).habits[0].value;
    await say(REPORT, "격식체"); await say(MARKET, "격식체"); await say(CELL, "해요체");
    equal(await habit(), "격식체");
    await say(NOVEL, "해요체");
    equal(await habit(), "해요체");
  }],
  ["저장", "보고서는 격식체, 감상문은 해요체처럼 종류마다 다른 습관을 구분함", async u => {
    const say = (request, document, value) => u.send(request, document, "교정", { "말투": value });
    await say("이 보고서 격식체로 다듬어 줘", REPORT, "격식체"); await say("이 보고서 격식체로 다듬어 줘", MARKET, "격식체");
    await say("이 감상문 해요체로 다듬어 줘", NOVEL, "해요체"); await say("이 감상문 해요체로 다듬어 줘", MOVIE, "해요체");
    equal((await u.proof("이 보고서 다듬어 줘", "서울시 자전거 이용 현황 보고서\n서울시의 공공 자전거 이용 건수는 해마다 늘고 있다. 출퇴근 시간대의 이용이 가장 많다.", "교정", "말투"))[0], "격식체");
    equal((await u.proof("이 감상문 다듬어 줘", "뮤지컬 관람 감상문\n무대가 열리는 순간 객석이 조용해졌다. 배우들의 노래가 오래 귀에 남았다.", "교정", "말투"))[0], "해요체");
  }],
  ["저장", "보고서와 감상문을 번갈아 써도 종류마다 습관이 굳음", async u => {
    for (const [document, value] of [[REPORT, "격식체"], [NOVEL, "해요체"], [MARKET, "격식체"]]) await u.send(`${document === NOVEL ? "이 감상문" : "이 보고서"} ${value}로 다듬어 줘`, document, "교정", { "말투": value });
    equal(await u.proof("이 보고서 다듬어 줘", "서울시 자전거 이용 현황 보고서\n서울시의 공공 자전거 이용 건수는 해마다 늘고 있다. 출퇴근 시간대의 이용이 가장 많다.", "교정", "말투"), ["격식체", "중"]);
  }],
  ["저장", "분량은 그 글에만 기억하고, 요약의 분량은 습관으로 둠", async u => {
    await u.send("이 보고서 500자로 고쳐 줘", REPORT, "교정", { "분량": "500자" }); await u.send("세 문장으로 요약해 줘", MARKET, "요약", { "분량": "3문장" });
    equal((await u.memory.overview()).habits.map(one => [one.task, one.slot, one.value]), [["요약", "분량", "3문장"]]);
  }],
  ["저장", "채운 값을 두 작업에서 빼면 습관이 후보로 내려감", async u => {
    await u.send("이 글 다듬어 줘", REPORT, "교정", { "출력 형식": ["표", "ASK"] });
    for (const document of [NOVEL, MOVIE]) await u.send("이 글 다듬어 줘", document, "교정", { "출력 형식": [null, "INFER", true] });
    const { habits, requests } = await u.memory.overview();
    equal([habits[0].status, requests[0].slots], ["후보", { "출력 형식": { value: null, action: "INFER", edited: true } }]);
  }],
  ["저장", "결과를 보고 고친 값을 더함", async u => {
    const { saved } = await u.send("이 보고서 다듬어 줘", REPORT, "교정", { "말투": "격식체" });
    await u.memory.feedback(saved.id, { "말투": "해요체" });
    const { works: [work], requests: [request] } = await u.memory.overview();
    equal([work.values[0].value, work.values[0].before, request.feedback], ["해요체", "격식체", { "말투": "해요체" }]);
  }],
  ["저장", "‘앞으로는’이라고 하면 한 번에 습관으로 정함", async u => {
    await u.send("앞으로는 해요체로 써 줘. 이번 글은 세 문장으로 줄여 줘", NOVEL, "요약", { "말투": "해요체", "분량": "3문장" });
    equal((await u.memory.overview()).habits.map(one => [one.slot, one.status]), [["말투", "확정"], ["분량", "후보"]]);
  }],
  ["저장", "‘앞으로 보고서는’이라고 하면 보고서에만 적용함", async u => {
    await u.send("앞으로 보고서는 격식체로 다듬어 줘", REPORT, "교정", { "말투": "격식체" });
    equal(await u.proof("이 보고서 다듬어 줘", MARKET, "교정", "말투"), ["격식체", "강"]);
    equal(await u.proof("이 감상문 다듬어 줘", MOVIE, "교정", "말투"), [null, "없음"]);
  }],
  ["저장", "‘이번만’이라고 하면 값을 남기지 않음", async u => {
    await u.send("이번만 해요체로 다듬어 줘", REPORT, "교정", { "말투": "해요체" });
    const { works: [work], habits } = await u.memory.overview();
    equal([work.values, habits], [[], []]);
  }],
  ["저장", "‘이건 기억하지 마’라고 하면 아무것도 저장하지 않음", async u => {
    equal((await u.send("이건 기억하지 마. 해요체로 다듬어 줘", REPORT, "교정", { "말투": "해요체" })).saved, null);
    equal((await u.memory.status()).requests, 0);
  }],
  ["저장", "화면에서 작업을 바꾸면 그 작업에 저장함", async u => {
    const { saved } = await u.send("이 보고서 다듬어 줘", REPORT, "교정");
    await u.send("해요체로", MARKET, "교정", { "말투": "해요체" }, { work: saved.work.id });
    equal((await u.memory.overview()).works.map(work => [work.title, work.values.length]), [["학술제 운영 결과 보고서", 1]]);
  }],

  // 동의와 개인정보
  ["개인정보", "동의하기 전에는 저장하지 않음", async u => {
    await u.memory.setRecording(true);
    const fresh = new User(u.fresh());
    equal((await fresh.send("이 보고서 격식체로 다듬어 줘", REPORT, "교정", { "말투": "격식체" })).saved, null);
    equal(await fresh.memory.status(), { consent: false, recording: true, chatOff: false, works: 0, habits: 0, requests: 0 });
  }],
  ["개인정보", "기록을 끄면 새로 저장하지 않고, 있는 기억은 씀", async u => {
    await u.send("격식체로 다듬어 줘", REPORT, "교정", { "말투": "격식체" }); await u.memory.setRecording(false);
    equal((await u.send("해요체로 다듬어 줘", REPORT, "교정", { "말투": "해요체" })).saved, null);
    equal((await u.proof("다듬어 줘", REPORT, "교정", "말투"))[0], "격식체");
  }],
  ["개인정보", "한 대화만 기록을 끌 수 있음", async u => {
    await u.memory.setRecording(false, "GPT 1");
    equal((await u.send("다듬어 줘", REPORT, "교정", {}, { chat: "GPT 1" })).saved, null);
    ok((await u.send("다듬어 줘", REPORT, "교정", {}, { chat: "GPT 2" })).saved);
  }],
  ["개인정보", "원본 문서의 내용은 저장하지 않음", async u => {
    await u.send("이 보고서 다듬어 줘", REPORT, "교정", { "말투": "격식체" });
    const file = JSON.stringify(await u.memory.exportAll());
    ok(["320명", "체험 부스", "예약제"].every(word => !file.includes(word)), "문서의 내용이 저장됨");
  }],
  ["개인정보", "전화번호와 이메일은 가리고 저장함", async u => {
    await u.send("담당자 010-1234-5678, kim@example.com을 넣어서 다듬어 줘", REPORT, "교정");
    equal((await u.memory.overview()).requests[0].text, "담당자 [전화번호], [이메일]을 넣어서 다듬어 줘");
  }],
  ["개인정보", "자기 이야기로 적은 민감한 내용은 문장을 남기지 않음", async u => {
    await u.send("제가 우울증 진단을 받아서 쓴 글인데 해요체로 다듬어 줘", NOVEL, "교정", { "말투": "해요체" });
    const file = JSON.stringify(await u.memory.exportAll());
    ok(!file.includes("우울증"), "민감한 내용이 저장됨");
    equal((await u.memory.overview()).works[0].values[0].value, "해요체");
  }],

  // 관리
  ["관리", "작업을 지우면 거기에서 나온 습관도 지워짐", async u => {
    const { saved } = await u.send("해요체로 다듬어 줘", REPORT, "교정", { "말투": "해요체" });
    await u.memory.removeWork(saved.work.id);
    equal(await u.memory.status(), { consent: true, recording: true, chatOff: false, works: 0, habits: 0, requests: 0 });
  }],
  ["관리", "지난 요청을 지우면 그 요청에서 나온 값도 지워짐", async u => {
    await u.send("격식체로 다듬어 줘", REPORT, "교정", { "말투": "격식체" });
    const { saved } = await u.send("해요체로 다듬어 줘", REPORT, "교정", { "말투": "해요체" });
    await u.memory.removeRequest(saved.id);
    equal((await u.memory.overview()).works[0].values[0].value, "격식체");
  }],
  ["관리", "직접 정한 습관은 바로 확정되고, 비우면 지워짐", async u => {
    await u.memory.setHabit("교정", "말투", "해요체");
    equal(await u.proof("이 글 다듬어 줘", NOVEL, "교정", "말투"), ["해요체", "강"]);
    await u.memory.setHabit("교정", "말투", "");
    equal(await u.proof("이 글 다듬어 줘", NOVEL, "교정", "말투"), [null, "없음"]);
  }],
  ["관리", "유형이 바뀌어도 이어지는 말투는 한 번에 지워짐", async u => {
    const { saved } = await u.send("격식체로 다듬어 줘", REPORT, "교정", { "말투": "격식체" });
    await u.send("해요체로 요약해 줘", REPORT, "요약", { "말투": "해요체" });
    await u.memory.setValue(saved.work.id, "요약", "말투", "");
    equal((await u.memory.overview()).works[0].values, []);
  }],
  ["관리", "이름을 바꾸면 새 이름으로 찾음", async u => {
    const { saved } = await u.send("이 글 다듬어 줘", REPORT, "교정");
    await u.memory.renameWork(saved.work.id, "가을 축제 정산");
    equal((await u.look("가을 축제 정산 글 제목 지어 줘")).work.title, "가을 축제 정산");
  }],
  ["관리", "내보낸 파일을 가져오면 그대로 돌아옴", async u => {
    await u.send("격식체로 다듬어 줘", REPORT, "교정", { "말투": "격식체" });
    const file = JSON.parse(JSON.stringify(await u.memory.exportAll())), before = await u.memory.overview();
    await u.memory.removeAll();
    equal((await u.memory.status()).works, 0);
    await u.memory.importAll(file);
    equal(await u.memory.overview(), before);
  }],
  ["관리", "다른 파일을 가져오면 기억을 그대로 두고 알려 줌", async u => {
    await u.send("격식체로 다듬어 줘", REPORT, "교정", { "말투": "격식체" });
    const error = await u.memory.importAll({ hello: 1 }).catch(one => one.message);
    equal([error, (await u.memory.status()).works], ["PromptFit에서 내보낸 기억 파일이 아니에요", 1]);
  }],
  ["관리", "나중에 생긴 대화 주소를 작업과 이음. 이미 이어진 대화는 그대로 둠", async u => {
    const first = (await u.send("다듬어 줘", REPORT, "교정")).saved, second = (await u.send("다듬어 줘", NOVEL, "교정")).saved;
    await u.memory.linkChat("GPT 1", first.work.id); await u.memory.linkChat("GPT 1", second.work.id);
    equal((await u.look("더 짧게", "", { chat: "GPT 1" })).work.id, first.work.id);
  }],

  // 양식
  ["양식", "다른 이름으로 받아도 같은 슬롯에 저장함", async u => {
    await u.send("해요체로 다듬어 줘", REPORT, "문장 교정", { "문체": "해요체", "길이": "500자" });
    equal((await u.memory.overview()).works[0].values.map(one => [one.task, one.slot]), [["교정", "말투"], ["교정", "분량"]]);
  }],
  ["양식", "양식에 없는 새 유형과 슬롯도 받음. 새 슬롯은 그 작업에만 기억함", async u => {
    await u.send("영어로 번역해 줘", REPORT, "번역", { "번역할 언어": "영어" });
    equal((await u.memory.overview()).habits, []);
    equal(await u.proof("이어서 번역해 줘", REPORT, "번역", "번역할 언어"), ["영어", "강"]);
  }],
  ["양식", "작업 유형이나 행동을 잘못 넣으면 알려 줌", async u => {
    const wrong = [{ request: "다듬어 줘" }, { request: "다듬어 줘", document: REPORT, task: "교정", slots: { "말투": { value: "해요체", action: "GUESS" } } }];
    equal(await Promise.all(wrong.map(one => u.memory.save(one).then(() => "저장함", error => error.message))), ["작업 유형(task)이 필요함", "행동은 CONFIRM, INFER, ASK 중 하나여야 함: GUESS"]);
  }],
];

/** 모두 돌림. makeStore는 빈 저장소를 만드는 함수. 결과는 [{ group, name, error }] */
export async function runChecks(makeStore) {
  const results = [];
  for (const [group, name, job] of checks) {
    const user = new User(await makeStore()), extra = [await makeStore()];
    user.fresh = () => extra.pop();
    await user.memory.agree();
    results.push({ group, name, error: await job(user).then(() => null, error => error.message) });
  }
  return results;
}
