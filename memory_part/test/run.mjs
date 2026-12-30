// 터미널에서 시험함: node test/run.mjs
import { TestStore } from "../memory/store.js";
import { runChecks } from "./checks.js";

const results = await runChecks(() => new TestStore()), failed = results.filter(one => one.error);
for (const { group, name, error } of failed) console.log(`실패 ${group} | ${name}\n     ${error}`);
console.log(`${results.length}개 가운데 ${results.length - failed.length}개 통과`);
process.exitCode = failed.length ? 1 : 0;
