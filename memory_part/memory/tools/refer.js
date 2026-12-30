// 지난 작업을 가리키는 말을 풀이함. '어제 하던 보고서'(때), '학술제 보고서'(이름), '지난번처럼'(본보기).
import { KINDS, SLOTS } from "../schema.js";
import { kindIn } from "./document.js";
import { isIn, topicWords } from "./words.js";

// ── 때 ────────────────────────────────────────────────────

const DAY = 86_400_000, WEEK = "일월화수목금토";
/** 날짜를 하루에 1씩 커지는 수로 나타냄 */
export function dayOf(time) {
  const date = new Date(time);
  return Math.floor((date.getTime() - date.getTimezoneOffset() * 60_000) / DAY);
}

const WHEN = "(방금|아까|오늘|어제|그저께|그제|엊그제"
  + "|(?:\\d+|이틀|사흘|나흘|며칠)\\s?일?\\s?전"
  + "|(?:지난|저번)\\s?(?:주말?|달)"
  + "|[월화수목금토일]요일"
  + "|\\d{1,2}월\\s?\\d{1,2}일)";
const DOING = "(?:다\\s)?(?:하|쓰|고치|다듬|보내|작성하|정리하|요약하|수정하|교정하)던\\s?";
const DONE = "(?:쓴|한|고친|보낸|작성한|정리한|요약한|수정한|다듬은|했던|썼던|고쳤던|보냈던)\\s";
const TIMED = new RegExp(`${WHEN}(?:에|날)?\\s*(?:까지\\s*)?(?:그\\s|${DOING}|${DONE})`);

/** 가리키는 날짜의 범위 [처음, 끝] */
function rangeOf(word, now) {
  const text = word.replace(/\s/g, ""), today = dayOf(now), weekday = new Date(now).getDay(), monday = today - ((weekday + 6) % 7);
  const ago = text.match(/^(\d+|이틀|사흘|나흘|며칠)일?전$/)?.[1];
  if (ago === "며칠") return [today - 7, today - 2];
  if (ago) { const day = today - ({ "이틀": 2, "사흘": 3, "나흘": 4 }[ago] ?? Number(ago)); return [day, day]; }
  if (/^(?:지난|저번)주말/.test(text)) return [monday - 2, monday - 1];
  if (/^(?:지난|저번)주/.test(text)) return [monday - 7, monday - 1];
  if (/^(?:지난|저번)달/.test(text)) {
    const date = new Date(now), year = date.getFullYear(), month = date.getMonth();
    return [dayOf(new Date(year, month - 1, 1)), dayOf(new Date(year, month, 0))];
  }
  const date = text.match(/^(\d{1,2})월(\d{1,2})일$/);
  if (date) {
    const that = new Date(new Date(now).getFullYear(), date[1] - 1, date[2]);
    if (that > now) that.setFullYear(that.getFullYear() - 1);               // 아직 오지 않은 날이면 지난해
    return [dayOf(that), dayOf(that)];
  }
  if (/요일$/.test(text)) { const back = (weekday - WEEK.indexOf(text[0]) + 7) % 7 || 7; return [today - back, today - back]; }
  return { "방금": [today - 1, today], "아까": [today - 1, today], "오늘": [today, today], "어제": [today - 1, today - 1], "그저께": [today - 2, today - 2], "그제": [today - 2, today - 2], "엊그제": [today - 3, today - 1] }[text];
}
const usedIn = (works, [from, to]) => works.filter(work => work.days.some(day => day >= from && day <= to));

/** '어제 하던 보고서' → 그날 쓴 작업 { work, why }. works는 최근에 쓴 순서. 없으면 null */
export function byTime(request, works, now) {
  const found = request.match(TIMED), range = found && rangeOf(found[1], now);
  if (!range) return null;
  const that = usedIn(works, range), rest = request.slice(found.index + found[0].length);
  const kind = kindIn(rest.split(/\s+/).slice(0, 3).join(" "));             // '어제 하던 보고서'의 보고서
  const work = byName(rest, that).works[0] ?? (kind ? that.find(one => one.kind === kind) : that[0]);
  return work ? { work, why: `‘${found[1]}’에 하던 작업` } : null;
}

// ── 이름 ───────────────────────────────────────────────────

/** 요청에 이름이 나온 작업. { works, strong } strong은 문서 종류만이 아니라 고유한 낱말까지 맞은 것 */
export function byName(request, works) {
  const words = topicWords(request);
  const scored = words.length ? works.map(work => ({ work, hit: hitsOf(work.words, words) })) : [];
  const near = scored.filter(({ work, hit }) => hit && hit / Math.min(work.words.length, words.length) >= 0.5);
  if (near.length) {
    const best = Math.max(...near.map(({ hit }) => hit));
    return { works: near.filter(({ hit }) => hit === best).map(({ work }) => work), strong: true };
  }
  const kind = kindIn(request);
  return { works: kind ? works.filter(work => work.kind === kind) : [], strong: false };
}
/** 작업 이름의 낱말 가운데 요청에 나온 수. '중고 거래'를 '중고거래'로 붙여 써도 셈 */
function hitsOf(name, words) {
  const joined = name.join("");
  const isGlued = word => words.some(one => one.length > word.length && one.includes(word) && joined.includes(one));
  return name.filter(word => isIn(word, words) || isGlued(word)).length;
}

// ── 본보기 ──────────────────────────────────────────────────

const PAST = /^(?:지난번|저번|전번|이전|예전|전|아까|어제|그때|방금)(?:에)?(?:\s*(?:쓴|고친|한|했던|썼던|고쳤던|보낸|다듬은|요약한))?\s*/;
const LIKE = new RegExp("((?:\\S+\\s){0,3}?\\S*?)"
  + "(?:처럼|때처럼|(?:이)?랑\\s?(?:똑)?같(?:은|이|게)|(?:와|과|하고)\\s?(?:똑)?같(?:은|이|게)|(?:이)?랑\\s?비슷하게|(?:이)?랑\\s?맞춰서?|에\\s?맞춰서?|대로)"
  + "(?=[\\s,.]|$)", "g");

/** 본보기를 가리키는 말을 뺀 요청. '학술제 보고서처럼 다듬어 줘' → '다듬어 줘' */
export const withoutModel = request => request.replace(LIKE, " ");

/**
 * '지난번처럼', '학술제 보고서랑 같은 말투로' → { work: 본보기 작업, slots: 따라 할 슬롯 }. slots가 null이면 모두
 * '사람이 쓴 것처럼'처럼 지난 작업을 가리키지 않으면 null
 */
export function byModel(request, works, now) {
  for (const [all, before] of request.matchAll(LIKE)) {
    const words = before.trim().split(/\s+/).slice(-4), at = words.findIndex(word => PAST.test(word)), past = at >= 0;
    if (/대로$/.test(all.trim()) && !past) continue;                         // '그대로', '원래대로'
    const name = (past ? words.slice(at).join(" ").replace(PAST, "") : words.join(" ")).trim();
    const range = past ? rangeOf(words[at], now) : null, that = range ? usedIn(works, range) : [];
    const pool = that.length ? that : works;                                 // '어제처럼'이면 어제 쓴 작업에서 고름
    const found = name ? byName(name, pool) : { works: pool, strong: past };
    if ((found.strong || past) && found.works.length) return { work: found.works[0], slots: slotsIn(request) };
  }
  return null;
}
/** 요청에 이름이 나온 슬롯. '같은 말투로'면 말투만 따라 함. 없으면 null(모두) */
export function slotsIn(request) {
  const slots = Object.keys(SLOTS).filter(slot => request.includes(slot));
  return slots.length ? slots : null;
}

// ── 이어짐 ──────────────────────────────────────────────────

/** '평소처럼', '늘 하던 대로': 습관을 그대로 써도 좋다는 말 */
export const asUsual = request => /평소(?:처럼|대로|같이)|(?:늘|항상|원래)?\s?하던\s?대로|늘\s?(?:그랬듯|그러듯)/.test(request);

const PART = /(?:(?:이|다음|나머지)\s?(?:부분|문단|단락|문장|내용|장|절)|나머지|여기|뒷부분|앞부분|서론|본론|결론|마무리)도(?=[\s.,]|$)(?!\s*(?:넣|써|쓰|추가|만들|있|적|붙|포함))/;
/** 같은 글의 다른 부분이라는 말. '나머지도', '이어서', '결론도'. '결론도 넣어 줘'는 아님 */
export const nextPart = request => PART.test(request) || /이어서|이어지는|계속해서|마저/.test(request);

const ALSO = new RegExp(`이\\s?(?:것|거|글|문서|원고|초안|${Object.entries(KINDS).flat(2).join("|")})도(?=[\\s.,]|$)`);
/** 앞의 글과 똑같이 해 달라는 말. '이것도', '이 글도', '마찬가지로', '같은 말투로' */
export const sameWay = request => ALSO.test(request) || /마찬가지로|똑같이|같은\s?(?:말투|방식|형식|느낌|톤|기준)/.test(request);
