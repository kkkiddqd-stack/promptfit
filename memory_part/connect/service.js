// 백그라운드 쪽 연결. 확장 프로그램의 백그라운드에서 메모리를 열고, AI 화면에서 온 부탁을 처리함.
// 백그라운드는 30초 동안 쓰이지 않으면 꺼지고 변수도 사라지므로, 기억은 모두 저장소(store.js)에 둠.
import { Memory } from "../memory/index.js";
import { openStore } from "../memory/store.js";

// AI 화면에서 부를 수 있는 함수. 고치기, 지우기, 내보내기는 관리 화면에서만 함
const OPEN = ["search", "buildInput", "memoryText", "evidence", "save", "feedback", "works", "linkChat", "status", "setRecording"];

let opened = null;
const getMemory = () => (opened ??= openStore().then(store => new Memory(store)).catch(error => { opened = null; throw error; }));

/**
 * background.js에서 한 번 부름
 *   welcome  처음 설치했을 때 열 화면. 저장에 동의를 받음. null이면 열지 않음
 * 돌려주는 값은 메모리. 파이프라인이 백그라운드에서 돌면 이것으로 바로 부름. 모든 함수에 await를 붙임
 */
export function startMemory({ welcome = "screens/manage.html" } = {}) {
  const memory = Object.fromEntries(OPEN.map(name => [name, async (...args) => (await getMemory())[name](...args)]));

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.to !== "promptfit-memory" || sender.id !== chrome.runtime.id) return false;
    if (!OPEN.includes(message.name)) {
      reply({ error: `부를 수 없는 함수: ${message.name}` });
      return false;
    }
    memory[message.name](...message.args.map(arg => arg ?? undefined)).then(value => reply({ value }), error => reply({ error: error.message }));
    return true;                                                            // 답을 나중에 보낸다는 표시
  });

  if (welcome) chrome.runtime.onInstalled.addListener(({ reason }) => { if (reason === "install") chrome.tabs.create({ url: chrome.runtime.getURL(welcome) }); });
  return memory;
}
