const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "../../frontend/src");
const app = fs.readFileSync(path.join(SRC, "App.jsx"), "utf8");

// 1. Registration & IDs and Course Requests are loaded on their own (React.lazy). They used the
//    shared module styles without importing them, so after a reload they rendered unstyled until
//    another admin module page had been opened. Every lazily loaded page that uses the shared
//    "module-" classes must import AdminModules.css itself.
test("every lazily loaded admin page that uses module styles imports them", () => {
  const lazyFiles = [...app.matchAll(/lazy\(\(\) => import\("\.\/(\w+)"\)/g)].map((m) => m[1]);
  assert.ok(lazyFiles.includes("RegistrationManagementPage") && lazyFiles.includes("CourseRequestsPage"));
  for (const name of new Set(lazyFiles)) {
    const src = fs.readFileSync(path.join(SRC, `${name}.jsx`), "utf8");
    if (/className=(\{`|")module-/.test(src)) {
      assert.match(src, /import "\.\/AdminModules\.css";/, `${name}.jsx imports AdminModules.css`);
    }
  }
});

// 2. A reload used to return the administrator to the dashboard, because the open page was kept
//    only in memory. The page now lives in the address (#/registration-and-ids).
function helpers(hash) {
  const navStart = app.indexOf("const navigation = [");
  const nav = app.slice(navStart, app.indexOf("];", navStart) + 2);
  const start = app.indexOf("const ADMIN_PAGES");
  const end = app.indexOf("\n}\n", app.indexOf("function pageFromHash")) + 2;
  return new Function("window", `${nav}\n${app.slice(start, end)}\nreturn { ADMIN_PAGES, pageSlug, pageFromHash };`)({ location: { hash } });
}

test("every admin page has its own address and opens again from it", () => {
  const { ADMIN_PAGES, pageSlug } = helpers("");
  const slugs = ADMIN_PAGES.map(pageSlug);
  assert.equal(new Set(slugs).size, slugs.length, "addresses are unique");
  for (const label of ADMIN_PAGES) assert.equal(helpers(`#/${pageSlug(label)}`).pageFromHash(), label);
  assert.equal(pageSlug("Registration & IDs"), "registration-and-ids");
  assert.equal(helpers("").pageFromHash(), "Dashboard");
  assert.equal(helpers("#/no-such-page").pageFromHash(), "Dashboard");
});

test("the open page is written to the address and followed on back and forward", () => {
  assert.match(app, /useState\(pageFromHash\)/);
  assert.match(app, /window\.history\.pushState\(null, "", target\)/);
  assert.match(app, /addEventListener\("popstate", follow\)/);
});
