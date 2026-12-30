// ④에 넘길 근거. 소형 모델이 유형과 슬롯을 예측한 뒤, 슬롯마다 기억에 어떤 근거가 있는지 알려 줌.
// 확정(CONFIRM), 추론(INFER), 질문(ASK) 중 무엇을 할지는 파이프라인이 정함. 메모리는 '정보의 출처'만 맡음.
//
// 근거의 세기
//   강    이 글에서 정한 값, 사용자가 직접 고른 습관                                   → 물어보지 않고 채워도 됨
//   중    두 글에서 되풀이한 습관, 다른 종류의 글에서 고른 습관, 주제만 비슷한 작업의 값  → 채우되 화면에 보여 줌
//   약    한 번 쓴 값, 다른 유형의 작업에서 쓴 값                                       → 영향이 크면 물어봄. 질문의 첫 보기로 씀
//   없음  기억이 없음                                                                  → 영향이 크면 물어봄
import { isAcross, nameOf, SLOTS } from "../schema.js";
import { same } from "../tools/habit.js";

const LEVELS = ["없음", "약", "중", "강"];
const valueIn = one => (one && typeof one === "object" ? one.value ?? null : one ?? null);

/**
 *   found       search()가 돌려준 것
 *   prediction  소형 모델의 예측 { task: "교정", slots: { 말투: "해요체" } }. 값은 { value, confidence }로 적어도 됨
 * 돌려주는 값 { 말투: { value, strength, from, why, said, before, conflict }, … }
 *   conflict    예측한 값과 기억이 다른지. 지금 요청에 적힌 값이면 요청이 우선
 */
export function evidence(found, prediction = {}) {
  const task = nameOf(valueIn(prediction.task) ?? "");
  const guesses = Object.fromEntries(Object.entries(prediction.slots ?? {}).map(([slot, one]) => [nameOf(slot), valueIn(one)]));
  const slots = new Set([...Object.keys(SLOTS), ...Object.keys(guesses), ...found.memories.map(one => one.slot)]);
  return Object.fromEntries([...slots].map(slot => [slot, proofOf(found.memories.filter(one => one.slot === slot), task, guesses[slot])]));
}

/** 한 슬롯의 기억 가운데 가장 믿을 만한 것 */
function proofOf(memories, task, guess) {
  const ranked = memories.map(one => {
    const fits = one.task === task || (one.from === "작업 기록서" && isAcross(one.slot));
    const place = one.from === "작업 기록서" ? (one.like ? 1 : 0) : 2;       // 이 작업 → 본보기 → 습관
    if (fits) return { ...one, place };
    return { ...one, place: place + 3, strength: "약", why: `${one.why}. ${one.task}에서 쓴 값` };   // 다른 유형에서 쓴 값은 후보로만
  }).sort((a, b) => a.place - b.place || LEVELS.indexOf(b.strength) - LEVELS.indexOf(a.strength));
  if (!ranked.length) return { value: null, strength: "없음", from: null, why: "기억이 없음", said: null, before: null, conflict: false };
  const { value, strength, from, why, said = null, before = null } = ranked[0];
  return { value, strength, from, why, said, before, conflict: Boolean(guess) && !same(guess, value) };
}
