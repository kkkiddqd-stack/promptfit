// 원본 문서를 다루는 도구. 요청과 문서 나누기, 문서 지문, 문서 종류, 작업 이름.
import { KINDS } from "../schema.js";
import { mask, strip } from "./privacy.js";
import { isCommon, readWords } from "./words.js";

// ── 요청과 문서 나누기 ───────────────────────────────────────
// 파이프라인이 둘을 따로 주면 그대로 쓰고, 한 칸에 함께 적혀 있을 때만 나눔
const ASKS = /(?:줘|줘요|주세요|주라|줄래\??|주실래요\??|주십시오|부탁(?:해|해요|드려요|드립니다|합니다)?|할까\??|될까\??|있을까\??|까요\??|하자|해라|하세요|써|만들어|바꿔|고쳐|다듬어|요약|교정|첨삭|싶어|좋겠어)[\s.!~?:：ㅠㅜㅎㅋ]*$/;

/** { request, document }로 맞춤. document는 { text, title, kind } */
export function readInput({ request = "", document = null }) {
  const given = typeof document === "string" ? { text: document } : document ?? {};
  if (given.text || !/\S/.test(request)) return { request: request.trim(), document: { text: "", ...given } };
  const lines = request.trim().split(/\n+/).map(line => line.trim()).filter(Boolean);
  if (lines.length === 1) {                                                 // '세 줄로 요약해줘: 서울시는 …'
    const cut = lines[0].match(/^(.{2,60}?(?:줘|주세요|요약|교정|부탁해))\s*[:：]\s*(.{30,})$/);
    return cut ? { request: cut[1], document: { ...given, text: cut[2] } } : { request: lines[0], document: { ...given, text: "" } };
  }
  const mine = lines.map((line, i) => line.length <= 120 && ASKS.test(line) && (i < 2 || i >= lines.length - 2));
  if (!mine.includes(true)) mine[0] = lines[0].length <= 120;               // 부탁하는 줄이 없으면 짧은 첫 줄을 요청으로 봄
  const rest = lines.filter((_, i) => !mine[i]).join("\n");
  if (rest.length < 60) return { request: lines.join("\n"), document: { ...given, text: "" } };   // 여러 줄로 적은 요청
  return { request: lines.filter((_, i) => mine[i]).join("\n"), document: { ...given, text: rest } };
}

// ── 문서 지문 ──────────────────────────────────────────────
// 문서의 내용은 저장하지 않음. 같은 글인지, 주제가 비슷한지 견줄 숫자만 남김.
const PART = 10, PARTS = 64, TOPICS = 40;
function hash(text) {
  let n = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) n = Math.imul(n ^ text.charCodeAt(i), 0x01000193) >>> 0;
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b) >>> 0;
  return (n ^ (n >>> 13)) >>> 0;
}

/**
 * 문서 → { parts, topics }. 너무 짧은 글은 null
 *   parts   열 글자씩 겹쳐 자른 조각을 숫자로 바꾸고, 그중 작은 것 64개. 몇 문장을 고친 글도 대부분 그대로 남음
 *   topics  자주 나온 낱말 40개를 숫자로 바꾼 것
 */
export function printOf(text) {
  const plain = text.toLowerCase().replace(/[^가-힣a-z0-9]/g, "");
  if (plain.length < 30) return null;
  const parts = new Set();
  for (let i = 0; i + PART <= plain.length; i++) parts.add(hash(plain.slice(i, i + PART)));
  const count = new Map();
  for (const word of readWords(text.slice(0, 6000))) if (word.length > 1 && !isCommon(word)) count.set(word, (count.get(word) ?? 0) + 1);
  return {
    parts: [...parts].sort((a, b) => a - b).slice(0, PARTS),
    topics: [...count].sort((a, b) => b[1] - a[1]).slice(0, TOPICS).map(([word]) => hash(word)),
  };
}

/** 같은 글인지(0~1). 한쪽이 다른 쪽의 일부여도 찾음 */
export function samePart(a, b) {
  if (!a || !b) return 0;
  const share = (small, big) => {                                           // big에 남아 있을 수 있는 크기의 조각만 견줌
    const top = big.length < PARTS ? Infinity : big.at(-1), seen = small.filter(part => part <= top);
    return seen.length < 4 ? 0 : seen.filter(part => big.includes(part)).length / seen.length;
  };
  return Math.max(share(a.parts, b.parts), share(b.parts, a.parts));
}

/** 주제가 비슷한지(0~1). 같은 보고서의 서론과 결론을 이을 때 씀. weigh는 rarity()가 돌려준 함수 */
export function sameTopic(a, b, weigh = () => 1) {
  if (!a || !b || Math.min(a.topics.length, b.topics.length) < 5) return 0;
  const both = a.topics.filter(topic => b.topics.includes(topic)), sum = list => list.reduce((total, topic) => total + weigh(topic), 0);
  return both.length < 2 ? 0 : sum(both) / Math.min(sum(a.topics), sum(b.topics));
}
/** 여러 작업에 나온 낱말은 가볍게, 한두 작업에만 나온 낱말은 무겁게 봄. '사회', '문제'가 겹친 것만으로 같은 주제라고 보지 않기 위함 */
export function rarity(works) {
  const count = new Map();
  for (const work of works) for (const topic of new Set(work.prints.flatMap(print => print.topics))) count.set(topic, (count.get(topic) ?? 0) + 1);
  return topic => Math.log(1 + works.length / (count.get(topic) ?? 1));
}

// ── 문서 종류와 이름 ─────────────────────────────────────────
const NAMES = Object.entries(KINDS).flatMap(([kind, others]) => [kind, ...others].map(name => [name, kind])).sort((a, b) => b[0].length - a[0].length);
/** 글에 나온 문서 종류. '독후감'이면 감상문. 없으면 null */
export function kindIn(text) {
  const hits = NAMES.map(([name, kind]) => [text.indexOf(name), kind]).filter(([at]) => at >= 0).sort((a, b) => a[0] - b[0]);
  return hits[0]?.[1] ?? null;
}
const firstLine = text => text.trim().split("\n")[0].trim();
/** 글의 첫 줄이 제목처럼 생겼으면 그 제목. 없으면 null */
export function headOf(text) {
  const line = firstLine(text).replace(/^[#*\s\d.)\]-]+/, "").replace(/[*#\s]+$/, "");
  return line.length >= 2 && line.length <= 40 && text.trim().length > line.length + 30 && !/(?:[.?!…:;,]|다|요|죠|까|음|함)$/.test(line) && readWords(line).length ? line : null;
}

/** 문서 종류. 파이프라인이 준 것 → 요청에 적힌 것 → 문서 제목에 적힌 것 */
export function kindOf(request, document) {
  return (document.kind && (kindIn(document.kind) ?? document.kind)) || kindIn(request.replace(/\S+(?:처럼|같이)(?=\s|$)/g, " ")) || kindIn(document.title ?? headOf(document.text) ?? "") || null;
}

/** 작업 이름. 문서 제목 → 요청에 적힌 이름('학술제 보고서') → 문서 첫 줄의 제목 → 자주 나온 낱말 */
export function titleOf(request, document, kind, now) {
  const clean = text => mask(strip(text)).slice(0, 40).trim();
  if (document.title && clean(document.title)) return clean(document.title);
  const named = namedIn(request) ?? request.match(/\S+(?:께|에게|한테) (?:보낼|드릴|쓸|보내는) (?:이메일|메일|편지)/)?.[0];   // '교수님께 보낼 메일'
  if (named) return clean(named) || nameless(kind, now);
  const head = headOf(document.text);
  if (head && clean(head)) return clean(head);
  const count = new Map();
  for (const word of readWords(strip(mask(document.text.slice(0, 3000))))) if (word.length > 1 && !isCommon(word)) count.set(word, (count.get(word) ?? 0) + 1);
  const often = [...count].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([word]) => word);
  return often.length ? `${often.join(" ")} ${kind ?? "글"}` : nameless(kind, now);
}
const nameless = (kind, now) => `${kind ?? "글"} (${new Date(now).toLocaleDateString("ko-KR", { month: "long", day: "numeric" })})`;

/** 요청에 적힌 이름. '학술제 보고서 결론 다듬어줘' → '학술제 보고서'. 앞에 꾸미는 말이 없으면 null */
export function namedIn(request) {
  const line = request.replace(/^\S.{0,20}?(?:처럼|같이)\s/, "");
  for (const [name] of NAMES) {
    const at = line.indexOf(name);
    if (at < 0) continue;
    const before = line.slice(0, at).split(/\s+/), glued = before.pop();    // '학술제보고서'처럼 붙여 쓴 것
    const front = [];
    for (const word of before.reverse()) {
      const [noun] = readWords(word);
      if (!noun || isCommon(noun) || !(noun === word || `${noun}의` === word) || front.length === 3) break;
      front.unshift(word);
    }
    if (glued && readWords(glued)[0] === glued && !isCommon(glued)) return [...front, glued + name].join(" ");
    if (!glued && front.length) return [...front, name].join(" ");
  }
  return null;
}
