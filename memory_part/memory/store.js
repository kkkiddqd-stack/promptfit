// 저장소. 확장 프로그램 안에서는 브라우저의 IndexedDB를 쓰고, 시험할 때는 컴퓨터 메모리를 씀. 두 저장소는 쓰는 법이 같음.
//
// 세 기억
//   works     작업 기록서   { id, title 이름, kind 문서 종류, words 이름의 낱말, prints 문서 지문, values, days 쓴 날, created, used }
//                           values = [{ task, slot, value, by, at, request }]. 같은 슬롯은 마지막 줄이 지금 값, 앞줄이 예전 값
//   habits    사용자 습관   { id "교정|말투", task, slot, uses }
//                           uses = [{ value, by, work, kind, at, request }]. 언제 어느 작업에서 어떤 값을 썼는지 적어 두고, 굳었는지는 읽을 때 셈(tools/habit.js)
//   requests  원문 기록     { id, work, text 요청, task, slots, feedback, target 쓴 AI, at }
// 그 밖
//   chats     대화          { id, work 이어 쓰던 작업, off 기록 끄기 }
//   settings  설정          { id, value }
const TABLES = {
  works: { auto: true, index: ["used"] },
  habits: { auto: false, index: [] },
  requests: { auto: true, index: ["work"] },
  chats: { auto: false, index: [] },
  settings: { auto: false, index: [] },
};
export const TABLE_NAMES = Object.keys(TABLES);

/** 확장 프로그램 안의 저장소를 엶 */
export function openStore(name = "promptfit") {
  return new Promise((done, fail) => {
    const open = indexedDB.open(name, 1);
    open.onupgradeneeded = () => {
      for (const [table, { auto, index }] of Object.entries(TABLES)) {
        const store = open.result.createObjectStore(table, { keyPath: "id", autoIncrement: auto });
        for (const key of index) store.createIndex(key, key);
      }
    };
    open.onsuccess = () => done(new BrowserStore(open.result));
    open.onerror = () => fail(open.error);
  });
}

const wait = request => new Promise((done, fail) => {
  request.onsuccess = () => done(request.result);
  request.onerror = () => fail(request.error);
});

class BrowserStore {
  constructor(db) {
    this.db = db;
    db.onversionchange = () => db.close();
  }

  /** 여러 읽기와 쓰기를 한 묶음으로 처리함. 도중에 오류가 나면 묶음 전체를 취소함 */
  async run(mode, job) {
    const tx = this.db.transaction(TABLE_NAMES, mode);
    const finished = new Promise((done, fail) => {
      tx.oncomplete = done;
      tx.onabort = tx.onerror = () => fail(tx.error ?? new Error("저장을 취소함"));
    });
    finished.catch(() => {});
    let result;
    try {
      result = await job(new BrowserTable(tx));
    } catch (error) {
      try { tx.abort(); } catch { /* 이미 끝난 묶음 */ }
      throw error;
    }
    await finished;
    return result;
  }

  close() { this.db.close(); }
}

class BrowserTable {
  constructor(tx) { this.tx = tx; }
  get(table, id) { return wait(this.tx.objectStore(table).get(id)); }
  put(table, row) { return wait(this.tx.objectStore(table).put(row)); }
  del(table, id) { return wait(this.tx.objectStore(table).delete(id)); }
  clear(table) { return wait(this.tx.objectStore(table).clear()); }
  count(table) { return wait(this.tx.objectStore(table).count()); }
  /** 모두 읽음. key와 value를 넣으면 그 값이 든 줄만 */
  all(table, key, value) {
    const store = this.tx.objectStore(table);
    return wait(key ? store.index(key).getAll(value) : store.getAll());
  }
  /** 마지막에 넣은 것부터 limit개 */
  latest(table, limit) {
    return new Promise((done, fail) => {
      const rows = [], request = this.tx.objectStore(table).openCursor(null, "prev");
      request.onerror = () => fail(request.error);
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor || rows.length >= limit) return done(rows);
        rows.push(cursor.value);
        cursor.continue();
      };
    });
  }
}

/** 시험용 저장소. 창을 닫으면 사라짐 */
export class TestStore {
  constructor() {
    this.tables = Object.fromEntries(TABLE_NAMES.map(name => [name, new Map()]));
    this.next = Object.fromEntries(TABLE_NAMES.map(name => [name, 1]));
    this.queue = Promise.resolve();
  }

  run(mode, job) {
    const turn = this.queue.then(async () => {
      const before = mode === "readwrite" && Object.fromEntries(TABLE_NAMES.map(name => [name, new Map(this.tables[name])]));
      try {
        return await job(this);
      } catch (error) {
        if (before) this.tables = before;
        throw error;
      }
    });
    this.queue = turn.catch(() => {});
    return turn;
  }

  close() {}
  async get(table, id) { return structuredClone(this.tables[table].get(id)); }
  async put(table, row) {
    const id = row.id ?? this.next[table];
    if (TABLES[table].auto) this.next[table] = Math.max(this.next[table], id + 1);
    this.tables[table].set(id, structuredClone({ ...row, id }));
    return id;
  }
  async del(table, id) { this.tables[table].delete(id); }
  async clear(table) { this.tables[table].clear(); }
  async count(table) { return this.tables[table].size; }
  async all(table, key, value) {
    const rows = [...this.tables[table].values()].sort((a, b) => (a.id > b.id ? 1 : -1));
    return structuredClone(key ? rows.filter(row => row[key] === value) : rows);
  }
  async latest(table, limit) { return (await this.all(table)).slice(-limit).reverse(); }
}
