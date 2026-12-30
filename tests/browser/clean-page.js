'use strict';
/**
 * The shared page watcher. Every browser spec takes its `test` and `expect` from here
 * (tests/lint-architecture.test.js fails one that does not). While a test runs, every page it opens
 * is watched for console errors and warnings, uncaught errors, failed requests, HTTP errors and every
 * entry Chrome's Issues panel would list (the Audits domain). Anything found fails the test, with the list.
 *
 * What may be seen and not fail:
 *   - ALLOWED below: only messages the browser itself makes and the app cannot change, each with its reason;
 *   - a message a test provokes on purpose, named in that test:
 *         expectMessage({ kind: 'console warning', pattern: /.../, why: '...' });
 *     The test fails if it does not appear, so it cannot go stale. `optional: true` is for a message
 *     only some machines write.
 *
 * PAGE_FINDINGS=<file> writes the findings there and fails nothing, to take stock of the whole suite.
 */
const fs = require('fs');
const base = require('@playwright/test');

const ALLOWED = [
    // Reading a canvas back several times is slow unless it was made for it, and Chrome says so with the file and line that read
    // it. Without a file the reading was done by the test itself, looking at what the app drew: nobody using the app does that.
    { kind: 'console warning', pattern: /^Canvas2D: Multiple readback operations using getImageData(?!.* @ )/s }
];

// A file of the app: an abort of one of these that is not a navigation is a fault.
const APP_FILE = /\.(js|css|png|svg|ico|woff2?|json|html)(\?|#|$)/i;

let active = null;   // the running test's watch; a worker runs one test at a time
const pageState = new WeakMap();

const matches = (pattern, text) => (pattern instanceof RegExp ? pattern.test(text) : text.includes(String(pattern)));
const fits = (entry, kind, text) => (!entry.kind || entry.kind === kind) && matches(entry.pattern, text);
const short = (url) => String(url).replace(/^data:([^,]{0,40}).*$/s, 'data:$1').replace(/^.*?\/(js|css|tests)\//, '$1/');

/** The words for one Issues entry: its code and whatever detail names the cause. */
function issueText(issue) {
    const detail = Object.values(issue.details || {})[0] || {};
    const parts = [issue.code];
    for (const [key, value] of Object.entries(detail)) {
        if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) {
            if (!/nodeId|frameId/i.test(key)) parts.push(`${key}=${short(value)}`);
        }
    }
    const at = detail.sourceCodeLocation;
    if (at) parts.push(`@ ${short(at.url)}:${at.lineNumber}`);
    return parts.join(' ').slice(0, 500);
}

function createWatch() {
    const found = [];
    const watch = {
        found,
        extra: [],
        add(kind, text, state) {
            if (ALLOWED.some((e) => fits(e, kind, text))) return;
            found.push({ kind, text, step: (state && state.step) || 'test body' });
        },
        watchContext(context) {
            const seen = new WeakSet();
            const attach = (page) => {
                if (seen.has(page)) return;
                seen.add(page);
                watchPage(watch, context, page);
            };
            context.on('page', attach);
            context.pages().forEach(attach);
            const close = context.close.bind(context);
            context.close = (...args) => {
                context.pages().forEach((p) => { const st = pageState.get(p); if (st) st.closing = true; });
                return close(...args);
            };
        },
        /** What is left once the test's own expectations are taken off, and those that never appeared. */
        result() {
            const hit = new Set();
            const left = found.filter((f) => {
                const e = watch.extra.find((x) => fits(x, f.kind, f.text));
                if (e) hit.add(e);
                return !e;
            });
            return { left, missing: watch.extra.filter((e) => !hit.has(e) && !e.optional) };
        }
    };
    return watch;
}

function watchPage(watch, context, page) {
    const st = { step: '', nav: 0, closing: false };
    pageState.set(page, st);
    const add = (kind, text) => watch.add(kind, text, st);

    // A request cut short by the test's own navigation is not a fault.
    for (const name of ['goto', 'reload', 'goBack', 'goForward', 'setContent', 'close']) {
        const original = page[name].bind(page);
        page[name] = async (...args) => {
            st.nav++;
            if (name === 'close') st.closing = true;
            try { return await original(...args); } finally { st.nav--; }
        };
    }
    page.on('console', (m) => {
        if (m.type() !== 'error' && m.type() !== 'warning') return;
        const at = m.location();
        add(`console ${m.type()}`, m.text().slice(0, 400) + (at && at.url ? ` @ ${short(at.url)}:${at.lineNumber}` : ''));
    });
    page.on('pageerror', (e) => add('page error', `${e.message} @ ${(String(e.stack).match(/js\/[^\s)]+/g) || ['?']).slice(0, 3).join(' < ')}`));
    page.on('requestfailed', (r) => {
        const why = (r.failure() && r.failure().errorText) || '';
        if (/ERR_ABORTED/.test(why) && (st.nav > 0 || st.closing || !APP_FILE.test(r.url()))) return;
        add('failed request', `${short(r.url())} ${why}`);
    });
    page.on('response', (r) => { if (r.status() >= 400) add(`HTTP ${r.status()}`, short(r.url())); });

    context.newCDPSession(page).then(async (cdp) => {
        cdp.on('Audits.issueAdded', ({ issue }) => add('Chrome issue', issueText(issue)));
        await cdp.send('Audits.enable');
    }).catch(() => { /* the page closed before the session opened */ });
}

/** Name a message this test provokes on purpose. */
function expectMessage(entry) {
    if (!active) throw new Error('expectMessage: no test is running');
    active.extra.push(entry);
}

/** Name the step a page is in, so a finding says where it came. */
function markStep(page, name) {
    const st = pageState.get(page);
    if (st) st.step = String(name);
}

// A context a spec opens for itself is watched as well.
function install() {
    const { chromium } = require('playwright-core');
    if (chromium.__cleanPage) return;
    chromium.__cleanPage = true;
    const launch = chromium.launch;
    chromium.launch = async function (...args) {
        const browser = await launch.apply(this, args);
        const newContext = browser.newContext.bind(browser);
        browser.newContext = async (...rest) => {
            const context = await newContext(...rest);
            if (active) active.watchContext(context);
            return context;
        };
        return browser;
    };
}
install();

const test = base.test.extend({
    // Takes `context` so it is torn down first, while the pages are still open.
    cleanPage: [async ({ context }, use, testInfo) => {
        const watch = createWatch();
        active = watch;
        watch.watchContext(context);
        try { await use(watch); } finally { active = null; }
        const { left, missing } = watch.result();
        if (!left.length && !missing.length) return;
        if (process.env.PAGE_FINDINGS) {
            for (const f of left) {
                fs.appendFileSync(process.env.PAGE_FINDINGS, JSON.stringify({ ...f, test: `${testInfo.titlePath.join(' > ')}` }) + '\n');
            }
            return;
        }
        const text = [`Page check: ${left.length} unexpected, ${missing.length} expected and missing`,
            ...left.map((f) => `  [${f.kind}] ${f.text}\n      step: ${f.step}`),
            ...missing.map((e) => `  [expected, did not appear] ${e.kind || 'any kind'} ${e.pattern}: ${e.why || ''}`)].join('\n');
        await testInfo.attach('page-check.txt', { body: text, contentType: 'text/plain' });
        if (testInfo.status === 'passed' || testInfo.status === undefined) throw new Error(text);
    }, { auto: true }]
});

module.exports = { ...base, test, expect: base.expect, expectMessage, markStep, createWatch, ALLOWED };
