import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { createMockApi } from "../scripts/mock-api.js";
import { loadConfig } from "../src/config/env.js";
import { ApiClient, ApiDataProvider } from "../src/providers/api.js";
import { ApiLinkGateway } from "../src/services/linking.js";
import { harness, provider } from "./helpers.js";

const api = createMockApi("test-service-key");
let base = "";
before(async () => { await new Promise<void>((r) => api.server.listen(0, "127.0.0.1", r)); base = `http://127.0.0.1:${(api.server.address() as AddressInfo).port}`; });
after(() => { api.server.close(); });
const viaApi = (key = "test-service-key") => { const c = new ApiClient(base, key); return harness({ provider: new ApiDataProvider(c), gateway: new ApiLinkGateway(c) }); };

test("режим api показывает те же экраны, что и local", async () => {
  for (const id of ["TA-2023", "TA-2005", "TA-2046", "TA-2012", "TA-2041", "TA-2030"]) {
    const a = viaApi(), l = harness();
    await a.text(1, api.issue(id));
    assert.notEqual(a.storage.getSubject(1), id, "бот не знает ID ученика");
    l.link(1, id);
    for (const data of ["m", "s:w:0", "a:all", "a:freeze", "t", "t:l:q:0", "w", "w:options", "w:hist", "p", "p:ach", "n:why", "g:mine", "o:p:weekly"]) {
      await a.press(1, data); await l.press(1, data);
      assert.deepEqual(a.screen(), l.screen(), `${id} ${data}`);
    }
  }
});

test("отзыв на сайте сразу закрывает бота", async () => {
  const h = viaApi();
  await h.text(1, api.issue("TA-2023"));
  api.revoke("TA-2023");
  await h.press(1, "a:all");
  assert.match(h.screen().text, /Аккаунт отключён/); assert.equal(h.storage.getSubject(1), null);
});

test("сайт недоступен или ключ неверный — понятное сообщение, привязка сохраняется", async () => {
  const h = viaApi();
  await h.text(1, api.issue("TA-2023"));
  const down = new ApiClient("http://127.0.0.1:9", "k");
  const broken = harness({ provider: new ApiDataProvider(down), gateway: new ApiLinkGateway(down), storage: h.storage });
  await broken.press(1, "m"); assert.match(broken.screen().text, /Не получилось загрузить/); assert.ok(h.storage.getSubject(1));
  await broken.text(2, "ABCD-EFGH"); assert.match(broken.screen().text, /Не получилось загрузить/);
  const wrong = viaApi("bad"); wrong.link(1, "x");
  await wrong.press(1, "m"); assert.match(wrong.screen().text, /Не получилось загрузить/);
});

test("конфигурация: http разрешён только для localhost", () => {
  const env = { DATA_PROVIDER: "api", API_SERVICE_KEY: "k" };
  assert.throws(() => loadConfig({ ...env, API_BASE_URL: "http://example.com" }, false), /https/);
  assert.equal(loadConfig({ ...env, API_BASE_URL: "http://localhost:3000/" }, false).apiBaseUrl, "http://localhost:3000");
  void provider;
});
