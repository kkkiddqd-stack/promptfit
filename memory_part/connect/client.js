// AI 화면 쪽 연결. 챗GPT, 클로드, 제미나이 화면에 들어가는 코드에서 promptfitMemory.search(…)처럼 부름.
// AI 화면에서 저장소를 직접 열면 확장 프로그램이 아니라 그 사이트의 저장소가 열리므로, 반드시 이 파일을 거침.
// manifest.json의 content_scripts에서 파이프라인의 파일보다 앞에 적음.
globalThis.promptfitMemory = (() => {
  const ask = async (name, ...args) => {
    const answer = await chrome.runtime.sendMessage({ to: "promptfit-memory", name, args });
    if (!answer) throw new Error("메모리가 답하지 않음. background.js에서 startMemory()를 불렀는지 확인");
    if (answer.error) throw new Error(answer.error);
    return answer.value;
  };

  // [이름, 사이트 주소, 대화 번호의 자리]. 주소의 모양이 바뀌면 여기를 고침
  const CHATS = [
    ["GPT", /(?:^|\.)chatgpt\.com$/, /\/c\/([\w-]+)/],
    ["Claude", /^claude\.ai$/, /^\/(?!projects?\/|artifacts?\/|share\/|public\/)[\w-]+\/([\w-]*\d[\w-]{14,})/],
    ["Gemini", /^gemini\.google\.com$/, /\/(?:app|gem\/[\w-]+)\/([\w-]+)/],
  ];
  const siteOf = (address = location.href) => { const url = new URL(address); return [CHATS.find(([, host]) => host.test(url.hostname)), url.pathname]; };

  /** 지금 화면의 AI. "GPT", "Claude", "Gemini" */
  const target = address => siteOf(address)[0]?.[0] ?? null;
  /** 지금 대화를 구분하는 이름. 아직 주소가 없는 새 대화는 null */
  function chatId(address) {
    const [site, path] = siteOf(address), id = site && path.match(site[2])?.[1];
    return id ? `${site[0]} ${id}` : null;
  }
  /** 새 대화는 첫 요청을 보낸 뒤에야 주소가 생기므로, 생길 때까지 1초마다 확인함(최대 1분) */
  function whenOpened(job) {
    let left = 60;
    const timer = setInterval(() => {
      const chat = chatId();
      if (chat) job(chat);
      if (chat || --left === 0) clearInterval(timer);
    }, 1000);
  }
  let off = false;                                                          // 아직 주소가 없는 새 대화에서 기록을 껐는지

  // 함수마다 하는 일은 memory/index.js에 적혀 있음
  return {
    chatId,
    target,
    search: input => ask("search", { chat: chatId(), ...input }),
    buildInput: (input, found, options) => ask("buildInput", input, found, options),
    memoryText: (found, lines) => ask("memoryText", found, lines),
    evidence: (found, prediction) => ask("evidence", found, prediction),
    async save(input) {
      const chat = input.chat ?? chatId();
      if (!chat && off) return null;
      const saved = await ask("save", { target: target(), ...input, chat });
      if (saved && !chat) whenOpened(opened => ask("linkChat", opened, saved.work.id));
      return saved;
    },
    feedback: (id, slots) => ask("feedback", id, slots),
    works: limit => ask("works", limit),
    status: async () => { const now = await ask("status", chatId()); return chatId() ? now : { ...now, chatOff: off }; },
    /** 이 대화의 기록을 끄고 켬 */
    async setChatRecording(on) {
      off = !on;
      if (chatId()) await ask("setRecording", on, chatId());
      else if (!on) whenOpened(chat => { if (off) ask("setRecording", false, chat); });
    },
  };
})();
