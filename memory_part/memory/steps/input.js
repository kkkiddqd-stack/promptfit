// ② Memory-based Prompt Engineering. 요청과 찾은 기억을 합쳐 소형 모델에 넣을 글을 만듦.
// 학습 데이터도 이 파일로 만들어야 함. 학습할 때와 실제로 쓸 때의 형식이 다르면 모델의 성능이 떨어짐.
import { isAcross, LIMITS } from "../schema.js";

const ORDER = { "강": 0, "중": 1, "약": 2 }, MARK = { "강": "확실", "중": "반복", "약": "한 번" };

/** 기억만 글로 만듦. 기억이 없으면 '없음'. 일반 LLM에 메모리만 붙여 비교할 때도 씀 */
export function memoryText(found, limit = LIMITS.memoryLines) {
  const tasks = Object.entries(found.tasks).sort((a, b) => b[1] - a[1]).map(([task, count]) => `${task} ${count}`);
  const memories = withoutRepeats(found.memories).sort((a, b) => placeOf(a) - placeOf(b)).slice(0, limit);
  const lines = [
    ...(tasks.length ? [`지난 작업 유형 | ${tasks.join(", ")}`] : []),
    ...memories.map(one => `${one.from} | ${one.task} | ${one.slot}: ${one.value} (${noteOf(one)})`),
    ...found.past.map(one => `지난 요청 | ${one.task} | “${one.text.split("\n")[0].slice(0, 40)}” → ${valuesOf(one.slots)}`),
  ];
  return lines.join("\n") || "없음";
}
const isRecord = one => one.from === "작업 기록서";
const placeOf = one => (isRecord(one) ? 0 : 3) + ORDER[one.strength];       // 작업 기록서부터, 확실한 것부터
const noteOf = one => (one.like ? "본보기" : isRecord(one) ? "이 작업" : MARK[one.strength]);
const valuesOf = slots => Object.entries(slots).map(([slot, value]) => `${slot}: ${value}`).join(", ") || "정한 것 없음";
/** 이 작업에서 정한 슬롯은 습관을 함께 적지 않음 */
function withoutRepeats(memories) {
  const records = memories.filter(isRecord);
  return memories.filter(one => isRecord(one) || !records.some(row => row.slot === one.slot && (row.task === one.task || isAcross(one.slot))));
}

/** 소형 모델에 넣을 글. 문서는 길면 앞과 끝만 남김 */
export function buildInput({ request, document }, found, { memoryLines = LIMITS.memoryLines, documentLetters = LIMITS.documentLetters } = {}) {
  const text = document.text.trim(), head = Math.ceil(documentLetters * 0.7);
  const cut = text.length <= documentLetters ? text : `${text.slice(0, head)} … ${text.slice(-(documentLetters - head))}`;
  return [`[사용자 요청]\n${request}`, `[사용자 메모리]\n${memoryText(found, memoryLines)}`, `[원본 문서]\n${cut || "없음"}`].join("\n\n");
}
