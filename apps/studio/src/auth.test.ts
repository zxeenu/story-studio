import { Hono } from "hono";
import { expect, test, vi } from "vitest";
import { addLogin, type Lock } from "./auth";

function studio(guest = false) {
  let lock: Lock | null = null;
  const app = new Hono();
  app.onError((e, c) => c.json({ error: e.message }, 400));
  const write = async (next: Lock) => {
    lock = next;
  };
  addLogin(app, { read: async () => lock, write }, guest);
  app.get("/api/stories", (c) => c.json(["secret"]));
  app.get("/media/ready/x.mp4", (c) => c.text("video"));
  app.get("/*", (c) => c.text("page"));
  const ask = (path: string, cookie = "", body?: object) =>
    app.request(path, {
      method: body ? "POST" : "GET",
      headers: { cookie, "content-type": "application/json" },
      body: body && JSON.stringify(body),
    });
  const cookieOf = (r: Response) => r.headers.get("set-cookie")?.split(";")[0] ?? "";
  return { ask, cookieOf, lock: () => lock };
}
const state = async (r: Response | Promise<Response>) => ((await (await r).json()) as { state: string }).state;

test("only the public page can be seen without logging in", async () => {
  const { ask, cookieOf, lock } = studio();
  expect(await state(ask("/api/access"))).toBe("new");
  for (const path of ["/api/stories", "/media/ready/x.mp4", "/%61pi/stories", "/API/stories", "/api/nothing"])
    expect((await ask(path)).status, path).toBe(401);
  expect(await (await ask("/")).text()).toBe("page");

  expect((await ask("/api/access/new", "", { chosen: "short" })).status).toBe(400);
  const made = await ask("/api/access/new", "", { chosen: "a good password" });
  expect(made.headers.get("set-cookie")).toMatch(/HttpOnly.*SameSite=Lax/);
  expect(JSON.stringify(lock())).not.toContain("a good password");
  const cookie = cookieOf(made);
  expect(await (await ask("/api/stories", cookie)).json()).toEqual(["secret"]);
  expect((await ask("/media/ready/x.mp4", cookie)).status).toBe(200);
  // Nobody else can choose another one.
  expect((await ask("/api/access/new", "", { chosen: "another password" })).status).toBe(400);
  expect(await state(ask("/api/access"))).toBe("out");
});

test("a login ends, and can't be made up", async () => {
  const { ask, cookieOf } = studio();
  const cookie = cookieOf(await ask("/api/access/new", "", { chosen: "a good password" }));
  const [name, value] = cookie.split("=") as [string, string];
  const [until, signature] = value.split(".") as [string, string];
  for (const fake of [`${name}=${Number(until) + 1}.${signature}`, `${name}=${until}.`, `${name}=x`, ""])
    expect((await ask("/api/stories", fake)).status).toBe(401);
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 31 * 86_400_000 });
  expect((await ask("/api/stories", cookie)).status).toBe(401);
  vi.useRealTimers();
});

test("a new password ends every other login", async () => {
  const { ask, cookieOf } = studio();
  const old = cookieOf(await ask("/api/access/new", "", { chosen: "a good password" }));
  expect((await ask("/api/access/change", "", { typed: "a good password", chosen: "a better password" })).status).toBe(
    401,
  );
  expect((await ask("/api/access/change", old, { typed: "wrong", chosen: "a better password" })).status).toBe(400);
  const changed = await ask("/api/access/change", old, { typed: "a good password", chosen: "a better password" });
  expect((await ask("/api/stories", old)).status).toBe(401);
  expect((await ask("/api/stories", cookieOf(changed))).status).toBe(200);
  expect((await ask("/api/access/in", "", { typed: "a good password" })).status).toBe(400);
});

test("guessing gets slower, also with many guesses at once", async () => {
  const { ask } = studio();
  await ask("/api/access/new", "", { chosen: "a good password" });
  const guesses = await Promise.all(Array.from({ length: 8 }, () => ask("/api/access/in", "", { typed: "guess" })));
  const said = await Promise.all(guesses.map(async (r) => ((await r.json()) as { error: string }).error));
  expect(said.filter((s) => s.includes("isn't the password"))).toHaveLength(5);
  expect(said.filter((s) => s.includes("Too many"))).toHaveLength(3);
  // Also with the right one, or the break would tell which it is.
  expect((await ask("/api/access/in", "", { typed: "a good password" })).status).toBe(400);
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 31_000 });
  expect((await ask("/api/access/in", "", { typed: "a good password" })).status).toBe(200);
  vi.useRealTimers();
});

test("guest mode needs no password", async () => {
  const { ask } = studio(true);
  expect(await (await ask("/api/access")).json()).toEqual({ state: "in", guest: true });
  expect((await ask("/api/stories")).status).toBe(200);
  expect((await ask("/api/access/new", "", { chosen: "a good password" })).status).toBe(400);
});
