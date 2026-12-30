// 확장 프로그램의 백그라운드. 메모리를 켜고, 파이프라인을 이을 자리를 둠.
import { startMemory } from "./connect/service.js";

const memory = startMemory();

// 파이프라인을 여기에 이음. 예:
//   import { startPipeline } from "./pipeline/index.js";
//   startPipeline(memory);

// 도구 모음의 아이콘을 누르면 기억 관리 화면을 엶
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
