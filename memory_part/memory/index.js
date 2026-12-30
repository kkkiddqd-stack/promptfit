// 메모리의 창구. 파이프라인과 관리 화면이 부르는 함수가 모두 여기에 있음.
//
//   const found = await memory.search({ request, document, chat });      ① 메모리 검색
//   const input = memory.buildInput({ request, document }, found);       ② 소형 모델에 넣을 글
//   const guess = await model(input);                                    ③ 소형 모델 (파이프라인)
//   const proof = memory.evidence(found, guess);                         ④ 슬롯마다 기억에 있는 근거
//   …                                                                    ④~⑥ 질문, 조립, 검사 (파이프라인)
//   const saved = await memory.save({ request, document, chat, found, task, slots, target });   보낸 뒤 저장
//   await memory.feedback(saved.id, { 말투: "해요체" });                   결과물을 보고 고쳤을 때
import * as manage from "./manage.js";
import { evidence } from "./steps/evidence.js";
import { buildInput, memoryText } from "./steps/input.js";
import { feedback, save } from "./steps/save.js";
import { nothing, search } from "./steps/search.js";
import { readInput } from "./tools/document.js";

export class Memory {
  /** store는 저장소(store.js). clock은 지금 시각을 알려 주는 함수이고, 시험할 때만 바꿔 넣음 */
  constructor(store, clock = Date.now) {
    this.read = job => store.run("readonly", job);
    this.write = job => store.run("readwrite", job);
    this.clock = clock;
  }

  // ── 파이프라인이 부르는 함수 ────────────────────────────────

  /**
   * ① 관련된 기억을 찾음
   *   request   사용자 요청
   *   document  원본 문서. 글만 넣거나 { text, title, kind }로 넣음. 요청 칸에 함께 적혀 있으면 비워도 나누어 읽음
   *   chat      대화를 구분하는 이름. 같은 대화에서 이어지는 요청을 알아봄
   *   work      사용자가 화면에서 고른 작업 번호나 "새 작업"
   *   use       쓸 기억. 비교 실험에서 ["사용자 습관"]처럼 일부만 쓰거나 []로 끔
   * 돌려주는 값 { relation, why, work, candidates, like, kind, memories, past, tasks }
   */
  search(input) { return this.read(t => search(t, { ...input, ...readInput(input), now: this.clock() })); }

  /** ② 소형 모델에 넣을 글 */
  buildInput(input, found, options) { return buildInput(readInput(input), found, options); }

  /** 기억만 글로. 일반 LLM에 메모리를 붙여 비교할 때 */
  memoryText(found, lines) { return memoryText(found, lines); }

  /** ④ 슬롯마다 기억에 있는 근거. prediction은 소형 모델의 예측 { task, slots } */
  evidence(found, prediction) { return evidence(found, prediction); }

  /** 최적화 프롬프트를 보낸 뒤 저장함. { id, work, saved }, 저장하지 않았으면 null */
  async save(input) {
    if (!input.task) throw new Error("작업 유형(task)이 필요함");
    return this.write(t => save(t, { found: nothing(), ...input, ...readInput(input), now: this.clock() }));
  }

  /** 결과물을 보고 고친 값을 더함. id는 save()가 돌려준 번호 */
  feedback(id, slots) { return this.write(t => feedback(t, id, slots, this.clock())); }

  /** 최근 작업. 화면에서 작업을 바꿔 고르게 할 때 */
  works(limit = 10) { return this.read(t => manage.works(t, limit)); }

  /** 새 대화의 주소가 나중에 정해졌을 때 작업과 이음 */
  linkChat(chat, work) { return this.write(t => manage.linkChat(t, chat, work)); }

  /** 동의했는지, 기록을 켜 두었는지, 얼마나 저장했는지 */
  status(chat) { return this.read(t => manage.status(t, chat)); }

  /** 기록을 끄고 켬. chat을 넣으면 그 대화만 */
  setRecording(on, chat) { return this.write(t => manage.setRecording(t, on, chat)); }

  // ── 관리 화면이 부르는 함수 ─────────────────────────────────

  agree() { return this.write(t => manage.agree(t)); }
  overview() { return this.read(t => manage.overview(t)); }
  renameWork(id, title) { return this.write(t => manage.renameWork(t, id, title)); }
  setValue(id, task, slot, value) { return this.write(t => manage.setValue(t, id, task, slot, value, this.clock())); }
  setHabit(task, slot, value) { return this.write(t => manage.setHabit(t, task, slot, value, this.clock())); }
  removeRequest(id) { return this.write(t => manage.removeRequest(t, id)); }
  removeWork(id) { return this.write(t => manage.removeWork(t, id)); }
  removeAll() { return this.write(t => manage.removeAll(t)); }
  exportAll() { return this.read(t => manage.exportAll(t)); }
  importAll(file) { return this.write(t => manage.importAll(t, file)); }
}
