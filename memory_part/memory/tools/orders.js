// 요청에 섞인, 기억을 어떻게 할지 시키는 말. '앞으로', '이번만', '이건 기억하지 마'.
import { kindIn } from "./document.js";

const ONWARD = /(?:앞으로|다음부터|이제부터)(?:는|도)?(?=\s)/;
const OFTEN = /(?:항상|언제나|매번|늘)\s/;
const ASKED = /(?:줘|줘요|주세요|부탁해|부탁해요|부탁드려요|하자|할래|해라)[\s.!~]*$/;
// '앞으로 5년 계획', '앞으로 쓸 글'은 글의 내용임
const LATER = /(?:앞으로|다음부터|이제부터)(?:는|도)?\s(?:\d|한 ?달|두 ?달|일주일|며칠|몇|남은|나아|다가|해야|\S*[할쓸낼볼될갈올들]\s)/;
const plain = text => String(text).replace(/\s/g, "").toLowerCase();

/**
 * 앞으로도 지키라고 한 슬롯. '앞으로 말투는 해요체로' → { slots: ["말투"], kind: null }
 *   given  요청에 적힌 슬롯과 값 { 말투: "해요체" }
 *   kind   '앞으로 보고서는 격식체로'처럼 문서 종류를 못 박았으면 그 종류
 */
export function onward(request, given) {
  const names = Object.keys(given), slots = new Set();
  let kind = null;
  for (const line of request.split(/(?<=[.!?])\s+|\n+/)) {
    const rest = ONWARD.test(line) && !LATER.test(line) ? line.slice(line.search(ONWARD)) : null;
    if (rest) {
      const named = names.filter(slot => rest.includes(slot) || plain(rest).includes(plain(given[slot])));
      for (const slot of named.length ? named : ASKED.test(rest) ? names : []) slots.add(slot);   // '앞으로는 격식 있게 써 줘'처럼 값의 이름이 없으면 모두
      if (/(?:은|는|에는|에선)\s/.test(rest.slice(4, 25))) kind = kindIn(rest) ?? kind;
    }
    // '항상 해요체로', '항상 말투는 해요체로'. '항상 늦는 친구에게 보낼 글을 해요체로'는 아님
    const often = OFTEN.test(line) ? plain(line.slice(line.search(OFTEN)).replace(OFTEN, "")) : "";
    for (const slot of names) if (often.startsWith(plain(given[slot]).slice(0, 2)) || often.startsWith(plain(slot))) slots.add(slot);
  }
  return { slots: [...slots], kind: slots.size ? kind : null };
}

/** 이번에만 쓰라는 말인지 */
export const onlyNow = request => /이번만|이번에만|이번엔만|지금만|이번 (?:글|것|거)만/.test(request);

/** 기억하지 말라는 말인지. '비밀번호는 저장하지 마'처럼 글의 내용에 대한 말은 아님 */
export const isSecret = request => FORGET.test(request) || NOT_THIS.test(request);
const FORGET = /기억(?:은)?\s*하지\s*(?:마|말)|(?:기억|기록)(?:에|에는)?\s*남기지\s*(?:마|말)/;
const THIS = "(?:이건|이거|이것|이번|방금|지금)(?:은|는)?\\s(?:(?:건|거|것|말|요청|내용|얘기|글)(?:은|는)?\\s)?|이 (?:말|요청|내용|얘기|대화|글)(?:은|는)?\\s";
const NOT_THIS = new RegExp(`(?:^|[.!?\\n]\\s*|${THIS})(?:저장|기록)(?:은)?\\s*하지\\s*(?:마|말(?!고))`);
