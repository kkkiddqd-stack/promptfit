// 한국어 문장에서 뜻을 나타내는 낱말(주로 명사)을 뽑고 견줌.
// 형태소 분석기는 수십 MB라 확장 프로그램에 넣기에 무거워, 조사와 어미를 떼는 규칙으로 대신함.
import { KINDS } from "../schema.js";

// 글 다듬기를 부탁할 때 늘 나오는 낱말. 어느 글인지 가리키지 못하므로 견줄 때 뺌
const COMMON = new Set(`글 문서 원문 원고 본문 초안 텍스트 내용 부분 전체 문장 문단 단락 단어 낱말 표현 제목 소제목 서론 본론 결론 도입 도입부 마무리 목차 앞부분 뒷부분 앞 뒤 중간 첫 끝 처음 나머지 다음 이전 이번
교정 교열 수정 첨삭 윤문 퇴고 맞춤법 띄어쓰기 문법 오타 오탈자 비문 요약 정리 핵심 요점 압축 변환 번역 작성 검토 확인 추가 삭제 정돈 보완 개선 말투 어투 어조 톤 문체 존댓말 반말 높임말 격식 격식체 해요체 합쇼체 구어체 문어체
유지 보존 구성 최대한 최대 최소 자유 변경 편집 손질 매만지기 분량 길이 글자 자수 줄 형식 양식 표 목록 글머리표 글머리 줄글 항목 번호 버전 느낌 스타일 방식 정도 범위 수준 의미 뜻 흐름 맥락 가독성 예시 한국어 영어 한글 파일 자료 작업 요청 부탁 결과 결과물 사람 독자 오늘 어제 내일 지금 방금 아까`.trim().split(/\s+/));
const KIND_WORDS = new Set(Object.entries(KINDS).flat(2).flatMap(name => name.split(" ")));
const KNOWN = new Set([...COMMON, ...KIND_WORDS]);

// 긴 것부터 떼어 봄
const JOSA = ["에서부터", "으로부터", "에서는", "에서도", "으로는", "으로도", "에게는", "에게도", "까지는", "까지도", "부터는", "이라고", "이라는", "이라도",
  "에서", "에게", "한테", "께서", "대로", "으로", "까지", "부터", "처럼", "보다", "마다", "조차", "마저", "밖에", "이나", "이며", "이고", "이랑", "하고", "라고", "라는", "라도",
  "랑", "은", "는", "이", "가", "을", "를", "에", "의", "와", "과", "도", "만", "로", "나", "께"];

// 낱말로 세지 않는 말: 대명사, 관형사, 부사, 수를 세는 말
const SKIP = new Set(`이 그 저 이거 그거 저거 이걸 그걸 저걸 이게 그게 이건 그건 이것 그것 여기 거기 저기 이런 그런 저런 어떤 무슨 어느 저번 지난번 이번엔 내 나 제 저희 우리 너 네 누구 뭐 무엇 뭘 왜 언제 어디 어떻게 얼마나
새 헌 여러 모든 온 다른 같은 주된 한 두 세 네 다섯 여섯 일곱 여덟 아홉 열 둘 셋 넷 하나씩 둘로 몇
더 덜 좀 조금 다시 또 또한 너무 아주 매우 정말 진짜 꼭 반드시 잘 못 안 많이 빨리 바로 계속 그냥 혹시 일단 우선 이미 아직 가장 제일 특히 및 또는 혹은 그리고 그래서 그런데 하지만 즉 약 거의 딱 쭉 함께 같이 서로 자주 항상 늘 게 건 걸 데 듯 뿐 채 바 아무래도 어쩌면 웬만하면 되도록 가능하면 이왕이면 사실 원래 대체로 솔직히 어차피 결국 덕분에 고마워 고마워요 고맙습니다 감사 감사합니다 감사해요 아 어 네 오 야 근데 암튼 아무튼 하실 하신 되실 되신 쓰실 보실 드릴 해야 내야 써야 돼야 봐야 줘야 와야 매번 언제나
급한데 급해 급하게 저기 안녕 안녕하세요 하자 할래 하려고 가려고 할거라 거라서
아니다 아니 아니라 아니고 아뇨 음 그럼 그러면 역시 참 이어서 이어 그래 마 말고 말아 대신 개 개만 가지만 번만 줘 주세요 해줘 해주세요 해 하고 있는 없는 있게 없게 있어 없어 있도록 없이 대해 대한 관한 관해 위해 위한 통해 따라 따른 맞게 맞는지 맞춰 봐줘 봐`.trim().split(/\s+/));

// 고유어 동사, 형용사가 바뀐 꼴. '써줘', '넣은', '짧게', '느려졌어'
const VERB = new RegExp("^(?:" + [
  "[가-힣]*(?:줘|줘요|줄래|줄래요|주세요|주라|주십시오|세요|십시오|시오|해라|합시다|습니다|습니까|입니다|입니까|네요|군요|어요|아요|여요|워요|져요|예요|에요|나요|가요|까요|죠|지요|거든|는데|은데|던데|지만|으면|려면|려고|도록|면서|으며|자마자|잖아|더라|이야|거야|건가|인가|일까|을까|할까|될까|돼|안돼)",
  "[가-힣]+(?:보자|하자|가자|두자|놓자|가서|와서|해서|돼서|되어서|어야|아야|해야|했으면|었으면|는중|하던|되던|던|다고|라고|자고|냐고|하실|하신|되실|되신|으실|으신|보실|보신)",
  "[가-힣]+(?:하게|스럽게|롭게|있게|없게|되게|히)",
  "[가-힣]*(?:했|됐|었|았|였|졌|겠|갔|왔|났|렸|꼈|쳤)[가-힣]*",
  "(?:쓰|써|쓴|쓸|썼|올리|올려|올린|올릴|돌리|돌려|돌린|돌릴|걸리|걸려|걸린|잡|받|받은|받을|주는|줄|넣|빼|뺀|뺄|바꾸|바꿔|바꾼|바꿀|고치|고쳐|고친|고칠|만들|만든|만드|줄이|줄여|줄인|줄일|늘리|늘려|늘린|옮기|옮겨|옮긴|나누|나눠|나눈|합치|합쳐|합친|다듬|붙이|붙여|붙인|지우|지워|지운|숨기|숨겨|숨긴|비우|비워|비운|맞추|맞춘|보이|보여|보인|보일|보내|보낸|보낼|내|낸|낼|나오|나와|나온|나올|나누|들어|들어간|들어갈|깨지|깨져|깨진|모으|모아|모은|풀어|풀|알려|알리|읽|찾|뽑|골라|고른|고를|짜|짠|짤|꾸며|살려|살린|남기|남겨|남긴|남길|달아|달|열|닫|누르|눌러|누른|누를|느리|느려|느린|빠르|빨라|빠른|짧|길|긴|작은|큰|커|크|많|적은|좋|좋은|나쁜|어렵|어려운|쉽|쉬운|쉽게|끝나|끝난|끝내|넘|않|높|높은|낮|낮은|딱딱|부드럽|어색|만한|묻|물어|물어볼|읽을|읽는|하는|하면|한다|되는|되면|된다|인|일|할|될|된|한|있|없|같)(?:어|아|여|고|게|서|며|면|는|은|을|ㄴ|던|기|지|자|네|다|니|어서|아서|고서|는지|은지|을지|는걸|도록|어야|아야)?",
].join("|") + ")$");
// '부탁드립니다', '바랍니다', '부탁드려요'의 끝. 받침 ㅂ에 '니다'가 붙거나, 줄인 꼴에 '요'가 붙음
const POLITE = word => (/(?:니다|니까)$/.test(word) && (word.charCodeAt(word.length - 3) - 0xac00) % 28 === 17) || /[려겨켜쳐펴혀져셔춰꿔둬와봐]요$/.test(word) || /^(?:부탁(?:드|해|하|합|할)|싶)/.test(word);

// '추가해줘', '비교하는', '정렬되게'에서 '추가', '비교', '정렬'만 남김
const HADA = /^([가-힣]{2,}?)(?:하|해|했|할|한|함|합|하는|되|돼|된|될|됐|시키|시켜|시킨)(?:[가-힣]*)$/;

// '구체적으로', '어색해'처럼 꾸미는 말은 낱말로 세지 않음
const ADVERB = /^[가-힣]+(?:하게|스럽게|롭게|있게|없게|되게)$|^[가-힣]{2,}적(?:으로|인|이고|이며|이게)?$/;
const ADJECTIVE = /^(?:어색|딱딱|부족|충분|중요|복잡|간단|단순|깔끔|명확|정확|불편|비슷|동일|적절|친근|간결|자세|진부|지루|화려|세련|산만)(?:하|해|한|함|했)[가-힣]*$/;
// '5장', '7분', '3번'처럼 수를 나타내는 말
const NUMBER = /\d[\d,.]*\s*(?:분|장|쪽|자|개|번|줄|시간|시|초|일|월|년|명|가지|페이지|단어|문단|문장|점|회|차|세|위|배|원|만|천|퍼센트|%)?/g;

// 받침이 있는 말 뒤에만 오는 조사와, 받침이 없는 말 뒤에만 오는 조사. '가을', '효과', '평가'를 '가', '효', '평'으로 자르지 않음
const AFTER = { "은": true, "이": true, "을": true, "과": true, "는": false, "가": false, "를": false, "와": false };
const DEGREE = /(?:만족|난이|중요|이해|선호|정확|완성|신뢰|인지|참여|민감|활용|집중|숙련|의존|충성|호감|기여|유사|다양|친밀|인기)도$/;   // '만족도'의 도는 조사가 아님
const closed = letter => { const n = letter.charCodeAt(0) - 0xac00; return n < 0 || n >= 11172 ? null : n % 28 > 0; };
function cutJosa(word) {
  for (const j of JOSA) if (word.length > j.length && word.endsWith(j)) {
    if (j === "도" && DEGREE.test(word)) continue;
    const end = closed(word.at(-1 - j.length));
    if (j in AFTER && end !== null && end !== AFTER[j]) continue;
    return word.slice(0, -j.length);
  }
  return word;
}

/** 글에 나온 낱말을 순서대로 돌려줌. 예: '기획서 서론을 다시 써줘' → ['기획서', '서론'] */
export function readWords(text) {
  const out = [];
  for (const piece of text.replace(/A4/gi, " ").replace(NUMBER, " ").match(/[A-Za-z][A-Za-z0-9+#.]*|[가-힣]+/g) ?? []) {
    const word = pick(piece);
    if (word) out.push(word);
  }
  return out;
}

function pick(piece) {
  if (/^[A-Za-z]/.test(piece)) return piece.replace(/\.+$/, "");
  if (KNOWN.has(piece)) return piece;
  if (POLITE(piece) && !HADA.test(piece)) return null;
  const plain = piece.length > 2 && piece.endsWith("요") ? piece.slice(0, -1) : null;       // '해서요', '보려고요', '하더라고요'
  if (plain && (SKIP.has(plain) || VERB.test(plain) || /(?:해서|더라고)$/.test(plain))) return null;
  if (SKIP.has(piece) || JOSA.includes(piece)) return null;
  const cut = cutJosa(piece), noun = piece.replace(/(?:이야|야|이에요|예요|입니다|인데|이고|임)$/, "");
  if (KNOWN.has(cut)) return cut;
  if (noun !== piece && KNOWN.has(noun)) return noun;                       // '7분 발표야' → 발표
  if (SKIP.has(cut) || ADVERB.test(piece) || ADJECTIVE.test(piece)) return null;
  const hada = piece.match(HADA);
  if (hada && SKIP.has(hada[1])) return null;                               // '계속하자', '다시하자'
  if (hada && KNOWN.has(hada[1])) return hada[1];
  if (VERB.test(piece)) return hada && !VERB.test(hada[1]) && hada[1].length >= 2 && /(?:해|하|한|할|했)/.test(piece.slice(hada[1].length)) ? hada[1] : null;
  if (hada) return hada[1];
  if (cut.length > 2 && cut.endsWith("님")) return cut.slice(0, -1);           // '교수님'과 '교수'를 같은 말로 봄
  return cut.length === 1 && piece.length === 2 && !/[을를에]$/.test(piece) ? piece : cut;   // '풀이', '차이'를 '풀', '차'로 자르지 않음
}

/** 어느 글인지 가리키지 못하는 흔한 낱말인지. 문서 종류(보고서)도 여러 글에 쓰이므로 흔한 말로 봄 */
export const isCommon = word => COMMON.has(word) || KIND_WORDS.has(word);

// ── 낱말 견주기 ────────────────────────────────────────────
// 소리가 같아 자주 헷갈리는 모음을 하나로 봄. '과재' → '과제', '학술재' → '학술제'
const VOWEL = { 1: 5, 3: 7, 10: 11, 15: 11 };                               // ㅐ→ㅔ, ㅒ→ㅖ, ㅙ→ㅚ, ㅞ→ㅚ
const FIRST = 0xac00, LAST = 0xd7a3;
const foldLetter = letter => {
  const code = letter.charCodeAt(0);
  if (code < FIRST || code > LAST) return letter;
  const n = code - FIRST, vowel = Math.floor((n % 588) / 28);
  return vowel in VOWEL ? String.fromCharCode(code + (VOWEL[vowel] - vowel) * 28) : letter;
};
/** 견줄 때 쓰는 꼴. '학술재'와 '학술제'를 같게 봄 */
export const fold = word => [...word.toLowerCase()].map(foldLetter).join("");
/** 글에 나온 낱말을 견줄 때 쓰는 꼴로 모음. 흔한 말은 빼고, 겹치는 것은 한 번만 남김 */
export const topicWords = text => [...new Set(readWords(text).filter(word => !isCommon(word) && word.length > 1).map(fold))];

const letters = word => [...word].flatMap(letter => {
  const n = letter.charCodeAt(0) - FIRST;
  return n < 0 || n > LAST - FIRST ? [letter] : [Math.floor(n / 588), 100 + Math.floor((n % 588) / 28), 200 + (n % 28)].filter(part => part !== 200);
});
/** 한 글자쯤 잘못 적은 말인지. 세 글자 이상만 봄 */
function isTypo(a, b) {
  if (Math.min(a.length, b.length) < 3 || Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
  const x = letters(a), y = letters(b);
  if (Math.abs(x.length - y.length) > 1) return false;
  let row = y.map((_, i) => i + 1);
  for (let i = 0; i < x.length; i++) {
    let left = i + 1, up = i;
    row = row.map((above, j) => { const cost = Math.min(above + 1, left + 1, up + (x[i] === y[j] ? 0 : 1)); up = above; return (left = cost); });
  }
  return row.at(-1) <= 1;
}

/** word가 낱말 목록에 있는지. 붙여 쓴 말의 일부('기후변화'와 '기후 변화')와 오타도 찾음 */
export function isIn(word, list) {
  if (list.includes(word)) return true;
  return (word.length >= 3 && list.join("").includes(word)) || list.some(one => isTypo(word, one));
}

/** 두 요청의 말이 얼마나 비슷한지(0~1). '이 글 자연스럽게 다듬어줘'와 '이 보고서도 자연스럽게 다듬어 줄래'처럼 명사가 없는 요청도 견줌 */
export function alike(a, b) {
  const pairs = text => {
    const plain = text.toLowerCase().replace(/[^가-힣a-z0-9]/g, "").replace(/(?:해|어|아)?(?:줘|주세요|줄래|주실래요|부탁해|부탁드려요|부탁드립니다)(?:요)?$/, "");
    return Array.from({ length: Math.max(0, plain.length - 1) }, (_, i) => plain.slice(i, i + 2));
  };
  const left = pairs(a), right = pairs(b);
  if (!left.length || !right.length) return 0;
  const rest = [...right];
  let same = 0;
  for (const pair of left) { const at = rest.indexOf(pair); if (at >= 0) { rest.splice(at, 1); same += 1; } }
  return (2 * same) / (left.length + right.length);
}

/** 앞말의 받침에 맞는 조사. josa("보고서", "을", "를") → "를" */
export const josa = (word, closedForm, openForm) => (closed(word.trim().at(-1) ?? "") ? closedForm : openForm);
