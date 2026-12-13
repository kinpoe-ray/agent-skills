import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { inventory, parseJSON, profileId, readManifest, selectNotes } from '../scripts/manifest.mjs';
import { readLinks } from '../scripts/links.mjs';
import { readProfile } from '../scripts/xhs-cli.mjs';

const author = 'a'.repeat(24), other = 'b'.repeat(24);
const first = '1'.repeat(24), second = '2'.repeat(24), third = '3'.repeat(24);
const link = id => `https://www.xiaohongshu.com/explore/${id}`;
const shared = id => `${link(id)}?xsec_token=SECRET&xsec_source=pc_share`;
const image = 'https://sns-webpic-qc.xhscdn.com/abc!nd_dft_webp_3';
const page = (ids, has_more, cursor) => ({ ok: true, schema_version: '1', data: {
  notes: ids.map(note_id => ({ note_id, user: { user_id: author } })), has_more, cursor
} });
const list = JSON.stringify({ author_id: author, notes: [first, second, third].map(id => ({ id })) });
const html = (id, owner = author, extra = {}) => `<script>window.__INITIAL_STATE__=${JSON.stringify({
  note: { note: { noteId: id, title: '同名', user: { userId: owner }, desc: '正文', ...extra } }
})}</script>`;
// The logged-out mobile page wraps one note and names the author with camelCase keys.
const mobile = (id, extra = {}) => `<script>window.__INITIAL_STATE__=${JSON.stringify({ noteData: { data: { noteData: {
  noteId: id, title: '移动端笔记', desc: '正文', type: 'normal', time: 1700000000000, user: { userId: author, nickname: '甲' },
  imageList: [{ url: image }], ...extra } } } })}</script>`;

// A stand-in for Xiaohongshu keyed by exact address. Each answer names the device it may serve, so a
// request made with the wrong agent or to an unlisted page fails the test. Waiting between requests is skipped.
const site = routes => `import timers from 'node:timers/promises'; import {syncBuiltinESMExports} from 'node:module';
  timers.setTimeout = async () => undefined; syncBuiltinESMExports();
  globalThis.fetch = async (input, init) => {
    const url = String(input), agent = init.headers['User-Agent'];
    const is = { mobile: agent.includes('iPhone'), desktop: agent.includes('Windows NT') };
    const route = ${JSON.stringify(routes)}[url];
    if (!route || !is[route.agent]) throw Error('NETWORK unexpected request');
    if (route.status) return new Response(null, { status: route.status });
    if (route.location) return new Response(null, { status: 302, headers: { location: route.location } });
    if (route.mime) return new Response(new Uint8Array([255, 216, 255, 224]), { headers: { 'content-type': route.mime } });
    return new Response(route.html);
  };`;

function fixture(t) {
  const base = path.resolve(process.env.KPR_XHS_TEST_ROOT || path.join(import.meta.dirname, '.tmp'));
  fs.mkdirSync(base, { recursive: true });
  const root = fs.mkdtempSync(path.join(base, 'kpr-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = name => path.join(root, name);
  const write = (name, text) => { fs.writeFileSync(file(name), text); return file(name); };
  const env = { KPR_XHS_HOME: file('home'), SYSTEMROOT: process.env.SYSTEMROOT, PATH: process.env.PATH };
  const local = ['--target', 'local', '--dir', root, '--notes', '笔记', '--attachments', '附件', '--filename', '{title}'];
  const run = (args, input = '', expected = 0, mock = `globalThis.fetch = () => { throw Error('NETWORK') }`) => {
    const cli = path.resolve(import.meta.dirname, '../red-cli');
    const result = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(mock), cli, ...args],
      { input, encoding: 'utf8', env, cwd: root, timeout: 10000 });
    const log = result.stdout + result.stderr;
    assert.equal(result.status, expected, log);
    assert.doesNotMatch(log, /NETWORK|SECRET/);
    return result.stdout + (expected ? result.stderr : '');
  };
  return { root, run, write, file, env, local };
}

test('arrays, nested cards, v1 and creator imports: keep only structured, public fields', () => {
  const raw = [{ noteId: first, noteCard: { displayTitle: '文字 $(example)', user: { userId: author } },
    webUrl: `https://www.xiaohongshu.com/user/profile/${author}/${first}?xsec_token=SECRET` },
  { id: first }, { id: second, note_card: { display_title: 'https://invalid.test/?key=SECRET' },
    type: 'SECRET', xsecToken: 'SECRET' }];
  const data = readManifest(raw, author);
  assert.equal(data.records.get(first).link.searchParams.get('xsec_token'), 'SECRET');
  const output = inventory(data);
  assert.equal(output.duplicates, 1);
  assert.equal(output.notes[0].title, '文字 $(example)');
  assert.equal(output.notes[0].url, link(first));
  assert.equal(output.notes[1].author_id, undefined);
  assert.equal(output.complete, false);
  assert.doesNotMatch(JSON.stringify(output), /SECRET|xsec|\?/);
  const again = readManifest(output);
  assert.equal(selectNotes(again, [second, second]).get(second).expected, author);
  assert.throws(() => selectNotes(again, [third]));
  assert.equal(readManifest({ ok: true, schema_version: '1', data: { note_list: [{ id: first }] } }, author).count, 1);
});

test('reject ambiguous identities, URLs, error envelopes and unsupported shapes', () => {
  assert.equal(profileId(`https://www.xiaohongshu.com/user/profile/${author}?key=SECRET`), author);
  for (const url of ['https://xhslink.com/o/example', link(first), `https://evil.test/user/profile/${author}`]) {
    assert.throws(() => profileId(url));
  }
  for (const row of [{ id: 'temp' }, { id: first, note_id: second }, { id: first, author_id: other },
    { id: first, author_id: author, noteCard: { user: { userId: other } } }, { id: first, url: link(second) },
    { id: first, noteCard: { id: second } }, { id: first, note_card: { url: link(second) } },
    { id: first, noteCard: {}, note_card: { userId: other } },
    { id: first, url: `https://evil.test/explore/${first}` }, { id: first, url: `https://creator.xiaohongshu.com/explore/${first}` },
    { id: first, url: `https://www.xiaohongshu.com/user/profile/${other}/${first}` }]) {
    assert.throws(() => readManifest([row], author));
  }
  for (const raw of [{ ok: false, notes: [] }, { success: false, notes: [] }, { version: 2, notes: [] },
    { ...page([first], false), schema_version: '2' }, { ...page([first], false), error: 'SECRET' },
    { ...page([first], false), data: { ok: false, notes: [] } }, { error: 'SECRET', notes: [] }, {}]) assert.throws(() => readManifest(raw));
  assert.throws(() => readManifest({ user_id: other, notes: [{ id: first }] }, author));
  assert.throws(() => parseJSON('SECRET'), error => !error.message.includes('SECRET'));
  assert.throws(() => selectNotes(readManifest([{ id: first }])));
});

test('first page is never an end; only explicit last page after progress completes a scan', async () => {
  const sample = await readProfile('xhs-cli', author, 10, () => [{ id: first }]);
  assert.equal(sample.reason, 'first_page_only');
  assert.equal(inventory(sample).complete, false);
  const cursors = [];
  const full = await readProfile('xiaohongshu-cli', author, 2, cursor => {
    cursors.push(cursor);
    return cursor ? page([first, second], false) : page([first], true, 'SECRET');
  }, () => {});
  assert.deepEqual(cursors, [undefined, 'SECRET']);
  assert.equal(full.pages, 2);
  assert.equal(inventory(full).complete, true);
  assert.equal(inventory(full).duplicates, 1);
  assert.doesNotMatch(JSON.stringify(inventory(full)), /SECRET/);
  assert.equal(inventory(readManifest(page([first], false))).complete, false);
});

test('incomplete pagination retains earlier rows, never emits child diagnostics', async () => {
  for (const [raw, reason] of [[page([], false), 'empty_page'], [page([first], false), 'stalled'],
    [page([second], false, 'SECRET'), 'stalled'], [page([second], true), 'unknown_next'],
    [page([second]), 'unknown_next'], [{ ok: false, error: 'SECRET' }, 'provider_error'],
    [{ ...page([second]), schema_version: '2' }, 'invalid_page'], [[], 'invalid_page'],
    [new Error('session_required'), 'session_required'], [new Error('SECRET'), 'provider_error']]) {
    const result = await readProfile('xiaohongshu-cli', author, 2, cursor => {
      if (!cursor) return page([first], true, 'SECRET');
      if (raw instanceof Error) throw raw;
      return raw;
    }, () => {});
    assert.equal(result.reason, reason);
    assert.ok(result.records.has(first));
    assert.equal(inventory(result).complete, false);
    assert.doesNotMatch(JSON.stringify(inventory(result)), /SECRET/);
  }
  const capped = await readProfile('xiaohongshu-cli', author, 1, () => page([first], true, 'next'));
  assert.equal(capped.reason, 'page_limit');
  await assert.rejects(readProfile('xiaohongshu-cli', author, 101, () => assert.fail()));
});

test('red-cli help, offline doctor and authorless preview are safe without a session', t => {
  const { run, local } = fixture(t);
  assert.match(run(['--help']), /^red-cli/);
  assert.match(run(['doctor', '--offline', ...local]), /本地 ✓/);
  const raw = JSON.stringify([{ id: first }]);
  assert.match(run(['save', '--manifest', '-', '--dry-run'], raw), /选中 1/);
  assert.match(run(['save', '--manifest', '-', '--all', ...local], raw, 1), /缺少预期作者/);
});

test('offline CLI ignores invalid config, with no Python, session or network', t => {
  const { run, write, env, file } = fixture(t);
  fs.mkdirSync(env.KPR_XHS_HOME);
  write('home/config.json', 'invalid');
  const text = `${link(first)}?xsec_token=SECRET ${link(first)}`;
  assert.match(run(['save', '--dry-run'], text), /去重后 1/);
  assert.match(run(['save', '--dry-run', '--file', write('links.txt', text)]), /去重后 1/);
  assert.match(run(['save', '--manifest', '-', '--dry-run', '--id', second, '--id', second], list), /选中 1/);
  assert.equal(JSON.parse(run(['profile', '--file', '-'], list)).count, 3);
  assert.match(run(['profile', '--file', '-'], '[]', 1), /empty_page/);
  run(['profile', '--file', '-', '--out', file('report.json')], list);
  run(['profile', '--file', '-', '--out', file('report.json')], '{}', 1);
  assert.equal(JSON.parse(fs.readFileSync(file('report.json'))).count, 3);
  for (const args of [['save', '--manifest', '-'], ['save', '--manifest', '-', '--id', first, '--all'],
    ['save', '--manifest', '-', '--file', 'a', '--all'], ['save', '--id', first],
    ['profile', '--provider', 'xhs-cli', '--user', author], ['profile', '--file', '-', '--allow-session'],
    ['profile', '--provider', 'xhs-cli', '--user', author, '--allow-session', '--max-pages', '2'],
    ['profile', '--provider', 'other', '--user', author, '--allow-session'],
    ['profile', '--file', '-', 'https://example.invalid/?token=SECRET'],
    ['profile', '--file', '-', '--user', 'https://xhslink.com/o/example?xsec_token=SECRET']]) run(args, list, 1);
  assert.match(run(['profile', '--provider', 'xhs-cli', '--user', author, '--allow-session'], '', 1), /KPR_XHS_VENV/);
});

test('profile warns about the stored account before any session access', t => {
  const { run } = fixture(t);
  const args = ['profile', '--user', author];
  for (const extra of [[], ['--provider', 'xhs-cli'], ['--provider', 'xiaohongshu-cli']]) {
    const log = run([...args, ...extra], '', 1);
    assert.match(log, /封号.*本人不常用的账号.*主账号.*风险仍然存在/);
    assert.match(log, /--user 指目标作者，无法选择登录账号/);
    assert.match(log, /--file.*--links/);
    assert.doesNotMatch(log, /KPR_XHS_VENV/);
  }
  const mock = `import cp from 'node:child_process'; import {syncBuiltinESMExports} from 'node:module';
    cp.execFile = () => { console.error('NETWORK'); throw Error('unexpected child'); }; syncBuiltinESMExports();`;
  const log = run([...args, '--provider', 'xiaohongshu-cli', '--allow-session'], '', 1, mock);
  assert.match(log, /不常用的账号[\s\S]*KPR_XHS_VENV/);
});

test('CLI provider uses only the pinned bridge, strips secrets and keeps failed scans incomplete', t => {
  const { run, root, write, env } = fixture(t);
  write('pyvenv.cfg', 'fake');
  env.KPR_XHS_VENV = root;
  env.NOTION_API_KEY = 'SECRET';
  const mock = `import cp from 'node:child_process'; import {syncBuiltinESMExports} from 'node:module';
    cp.execFile = (exe, args, options, callback) => {
      if (options.shell || options.env.NOTION_API_KEY || !exe.startsWith(process.cwd()) ||
          !args[4].endsWith('profile.py') || args[6] !== '${author}') throw Error('SECRET');
      if (args[5] === 'xhs-cli') callback(null, JSON.stringify([{ id:'${first}', xsec_token:'SECRET' }]));
      else callback(Error('SECRET'), 'SECRET', 'SECRET');
      return {};
    }; syncBuiltinESMExports();`;
  const args = ['profile', '--user', author, '--allow-session', '--provider'];
  assert.match(run([...args, 'xhs-cli'], '', 1, mock), /first_page_only/);
  assert.match(run([...args, 'xiaohongshu-cli'], '', 1, mock), /provider_error/);
});

test('whole-list save fetches only missing IDs, even if the input archive status is stale', t => {
  const { run, write, file, local } = fixture(t);
  const input = JSON.stringify({ author_id: author, notes: [{ id: first }, { id: second, archive: 'existing' }] });
  const args = ['save', '--manifest', '-', ...local];
  run([...args, '--id', first, '--html', write('first.html', html(first))], input);
  const mock = `globalThis.fetch = async url => {
    if (url.href !== '${link(second)}') throw Error('NETWORK');
    return new Response(${JSON.stringify(html(second))});
  }`;
  assert.match(run([...args, '--all'], input, 0, mock), /新增 1，已有 1/);
  assert.equal(fs.readdirSync(file('笔记')).length, 2);
});

test('local archive, preview completion, annotations, incremental rerun and lock', t => {
  const { run, write, file, local } = fixture(t);
  const save = ['save', '--manifest', '-', '--id', first, ...local];
  const full = write('full.html', html(first));
  const preview = write('preview.html', html(first, author, { preview: true }));
  assert.match(run([...save, '--html', preview], list), /新增 1/);
  const md = file('笔记/同名.md');
  fs.writeFileSync(md, fs.readFileSync(md, 'utf8').replace(/^author_id:.*\n/m, '') + '\n手写批注');
  const states = () => JSON.parse(run(['profile', '--file', '-', ...local], list)).notes.map(n => n.archive);
  assert.deepEqual(states(), ['preview', 'new', 'new']);
  assert.match(run([...save, '--complete-preview', '--html', full], list), /补全 1/);
  const body = fs.readFileSync(md, 'utf8');
  assert.match(body, new RegExp(`author_id: "${author}"`));
  assert.match(body, /手写批注[\s\S]*完整原文/);
  assert.deepEqual(states(), ['existing', 'new', 'new']);
  assert.match(run(save, list), /已有 1/);
  assert.equal(fs.readFileSync(md, 'utf8'), body);
  assert.equal(fs.existsSync(file('home/save.lock')), false);
  write('home/save.lock', 'test');
  assert.match(run(save, list, 1), /已有任务/);
});

test('inventory reports local author conflicts separately; rerun cannot count them as saved', t => {
  const { run, write, file, local } = fixture(t);
  fs.mkdirSync(file('笔记'));
  const old = `---\r\nnote_id: ${first}\r\nauthor_id: '${other}'\r\n---\r\n原批注`;
  const md = write('笔记/old.md', old);
  const report = JSON.parse(run(['profile', '--file', '-', ...local], list));
  assert.equal(report.notes[0].archive, 'conflict');
  assert.deepEqual(report.archive_counts, { new: 2, existing: 0, preview: 0, conflict: 1 });
  assert.match(run(['save', '--manifest', '-', '--id', first, ...local], list, 1), /已有 0，失败 1/);
  const both = local.map(value => value === 'local' ? 'both' : value);
  const log = run(['save', '--manifest', '-', '--id', first, ...both], list, 1);
  assert.match(log, /notion 新增 0，已有 0，失败 1/);
  assert.doesNotMatch(log, /NOTION_API_KEY|NOTION_DATABASE_ID/);
  assert.equal(fs.readFileSync(md, 'utf8'), old);
});

test('reject missing or mismatched page identities before writing; protect preview owner', t => {
  const { run, root, file, write, local } = fixture(t);
  const save = ['save', '--manifest', '-', '--all', ...local, '--html', file('note.html')];
  const input = JSON.stringify({ author_id: author, notes: [{ id: first }] });
  for (const bad of [html(first, other), html(first, null), html(second), html(undefined)]) {
    write('note.html', bad);
    assert.match(run(save, input, 1), /失败 1/);
    assert.equal(fs.existsSync(file('笔记')), false);
  }
  fs.mkdirSync(file('笔记'));
  const old = `---\nnote_id: ${first}\nauthor_id: ${other}\npreview_only: true\n---\n原批注`;
  const md = write('笔记/original.md', old);
  write('note.html', html(first));
  assert.match(run([...save, '--complete-preview'], input, 1), /原预览/);
  assert.equal(fs.readFileSync(md, 'utf8'), old);
  assert.match(run(['save', '--target', 'local', '--dir', root, '--html', file('note.html'), link(first)]), /新增 1/);
  const [year] = fs.readdirSync(file('XHS'));
  const [dir] = fs.readdirSync(file(`XHS/${year}`));
  assert.match(fs.readFileSync(file(`XHS/${year}/${dir}/note.md`), 'utf8'), new RegExp(`author_id: "${author}"`));
});

test('both targets use the same verified page; Notion is entirely simulated', t => {
  const { run, root, env, write } = fixture(t);
  Object.assign(env, { NOTION_API_KEY: 'fake', NOTION_DATABASE_ID: '0'.repeat(32), CLOUDINARY_URL: 'cloudinary://a:b@fake' });
  const mock = `globalThis.fetch = async (url, init) => {
    const route = url.split('/v1/')[1];
    if (route.startsWith('databases/')) return Response.json({data_sources:[{id:'src'}]});
    if (route === 'data_sources/src') return Response.json({properties:{Name:{type:'title'},URL:{type:'url'}}});
    if (route === 'data_sources/src/query') return Response.json({results:[]});
    if (route === 'pages' && JSON.parse(init.body).properties.URL.url === '${link(first)}') return Response.json({url:'https://example.invalid/mock'});
    throw Error('NETWORK');
  }`;
  const log = run(['save', '--target', 'both', '--dir', root, '--manifest', '-', '--id', first,
    '--html', write('article.html', html(first))], list, 0, mock);
  assert.match(log, /local 新增 1/);
  assert.match(log, /notion 新增 1/);
});

test('logged-out reading: an xhslink.cn share link saves the note and its image through mobile pages', t => {
  const { run, file, local } = fixture(t);
  const short = 'https://xhslink.cn/o/AbC123';
  const routes = {
    [short]: { agent: 'mobile', location: shared(first) },
    [shared(first)]: { agent: 'mobile', html: mobile(first) },
    [image]: { agent: 'desktop', mime: 'image/jpeg' }
  };
  const text = `${short} 复制本条信息，打开【小红书】`;
  assert.match(run(['save', '--dry-run'], text), /https:\/\/xhslink\.cn\/o\/AbC123 （短链/);
  assert.match(run(['save', ...local], text, 0, site(routes)), /新增 1，已有 0，失败 0/);
  const md = fs.readFileSync(file('笔记/移动端笔记.md'), 'utf8');
  assert.match(md, /^url: "https:\/\/xhslink\.cn\/o\/AbC123"$/m);
  assert.match(md, /^author_id: "a{24}"$/m);
  assert.match(md, /^published: 2023-11-1[45]$/m);
  assert.doesNotMatch(md, /^preview_only:/m);
  assert.match(md, /\[原文\]\(https:\/\/xhslink\.cn\/o\/AbC123\)/);
  const [folder] = fs.readdirSync(file('附件'));
  assert.deepEqual(fs.readdirSync(path.join(file('附件'), folder)), ['image-01.jpg']);
});

test('video notes save the cover and the h264 stream', t => {
  const { run, file, local } = fixture(t);
  const cover = 'https://sns-webpic-qc.xhscdn.com/cover', stream = 'https://sns-video-hw.xhscdn.com/stream/abc';
  const routes = {
    [shared(first)]: { agent: 'mobile', html: mobile(first, { type: 'video', imageList: [{ url: cover }],
      video: { media: { stream: { h265: [{ masterUrl: 'https://sns-video-hw.xhscdn.com/stream/hevc' }], h264: [{ masterUrl: stream }] } } } }) },
    [cover]: { agent: 'desktop', mime: 'image/webp' },
    [stream]: { agent: 'desktop', mime: 'video/mp4' }
  };
  assert.match(run(['save', shared(first), ...local], '', 0, site(routes)), /新增 1/);
  const [folder] = fs.readdirSync(file('附件'));
  assert.deepEqual(fs.readdirSync(path.join(file('附件'), folder)).sort(), ['image-01.webp', 'video.mp4']);
  assert.match(fs.readFileSync(file('笔记/移动端笔记.md'), 'utf8'), /\[观看视频\]\([^)]*video\.mp4\)/);
});

test('sign-in, security checks, missing notes, profiles, the home page and empty pages stop and say why', t => {
  const { run, file, local } = fixture(t);
  const stops = [
    [`https://www.xiaohongshu.com/login?redirectPath=%2Fdiscovery%2Fitem%2F${first}`, /需要登录.*不会自动登录/],
    [`https://www.xiaohongshu.com/website-login/captcha?redirectPath=%2Fuser%2Fprofile%2F${author}`, /需要安全验证.*不会尝试绕过/],
    [`https://www.xiaohongshu.com/404/${first}?source=note`, /不存在或分享链接已失效/],
    [`https://www.xiaohongshu.com/user/profile/${author}?xsec_token=SECRET`, /作者主页的分享链接.*不会展开主页/],
    ['https://www.xiaohongshu.com/', /已失效.*导向了首页/]
  ];
  stops.forEach(([location, reason], index) => {
    const short = `https://xhslink.com/o/stop${index}`;
    const routes = { [short]: { agent: 'mobile', location } };
    // Sign-in, verification and "missing" pages are never loaded; a profile or the home page answers 200.
    if (index > 2) routes[location] = { agent: 'mobile', html: '<html>打开小红书 App 查看更多</html>' };
    assert.match(run(['save', short, ...local], '', 1, site(routes)), reason, location);
  });
  const empties = [
    ['<html>登录后查看</html>', /页面缺少笔记正文/],
    [mobile(second), /页面没有返回这条笔记的内容/],
    ['<script>window.__INITIAL_STATE__={"noteData":{"data":{}}}</script>', /页面没有返回这条笔记的内容/]
  ];
  empties.forEach(([document, reason]) => {
    const routes = { 'https://xhslink.com/o/empty': { agent: 'mobile', location: shared(first) },
      [shared(first)]: { agent: 'mobile', html: document } };
    assert.match(run(['save', 'https://xhslink.com/o/empty', ...local], '', 1, site(routes)), reason);
  });
  assert.equal(fs.existsSync(file('笔记')), false);
  assert.equal(fs.existsSync(file('home/save.lock')), false);
});

test('save stops a batch on access restrictions, including media, without requesting subsequent entries', t => {
  const { run, file, local } = fixture(t);
  const short = 'https://xhslink.cn/o/first';
  const login = 'https://www.xiaohongshu.com/login?redirectPath=SECRET';
  for (const [url, route, reason] of [
    [short, { location: login }, /不常用的账号/],
    [link(first), { html: '<title>安全验证 - 小红书</title>' }, /需要安全验证/],
    [link(first), { status: 401 }, /不会自动登录/],
    [link(first), { status: 403 }, /访问受限/],
    [link(first), { status: 429 }, /访问受限/],
    [link(first), { html: mobile(first) }, /不常用的账号/]
  ]) {
    const routes = { [url]: { agent: 'mobile', ...route }, [image]: { agent: 'desktop', location: login } };
    const log = run(['save', ...local], `${url} ${link(second)}`, 1, site(routes));
    assert.match(log, reason);
    assert.match(log, /后续 1 条未处理/);
    assert.match(log, /新增 0，已有 0，失败 1/);
    assert.equal(fs.existsSync(file('home/save.lock')), false);
  }
  const routes = { [link(first)]: { agent: 'mobile', status: 429 } };
  assert.match(run(['profile', '--links', '-'], `${link(first)} ${link(second)}`, 1, site(routes)), /access_limited[\s\S]*其余 1 条/);
  assert.match(run(['save', '--manifest', '-', '--all', ...local], list, 1, site(routes)), /后续 2 条未处理/);
});

test('manifest entries may keep a parameter-free short link; anything else is refused', () => {
  const data = readManifest([{ id: first, author_id: author, share: 'https://xhslink.cn/o/one' }, { id: second }], author);
  assert.equal(data.records.get(first).link.href, 'https://xhslink.cn/o/one');
  assert.equal(data.records.get(second).link.href, link(second));
  const output = inventory(data);
  assert.equal(output.notes[0].share, 'https://xhslink.cn/o/one');
  assert.equal(output.notes[1].share, undefined);
  // A link that carries its token stays for this run only, and a later row cannot replace it.
  const mixed = readManifest([{ id: first, share: 'https://xhslink.com/o/one' }, { id: first, url: link(first) },
    { id: second, url: `${link(second)}?xsec_token=SECRET` }, { id: second, share: 'https://xhslink.com/o/two' }], author);
  assert.equal(mixed.records.get(first).link.href, 'https://xhslink.com/o/one');
  assert.equal(mixed.records.get(second).link.href, `${link(second)}?xsec_token=SECRET`);
  assert.deepEqual(inventory(mixed).notes.map(note => note.share ?? null), ['https://xhslink.com/o/one', null]);
  for (const share of ['https://evil.test/a/one', 'https://xhslink.com/explore/abc', 'https://xhslink.com/o/one?xsec_token=SECRET', 5]) {
    assert.throws(() => readManifest([{ id: first, share }], author), /短链无效/);
  }
});

test('profile --links reads chosen share links without login and keeps short links for later saves', t => {
  const { run, file, local } = fixture(t);
  const profile = `https://www.xiaohongshu.com/user/profile/${author}?xsec_token=SECRET`;
  const routes = {
    'https://xhslink.com/o/one': { agent: 'mobile', location: shared(first) },
    'https://xhslink.cn/o/two': { agent: 'mobile', location: shared(second) },
    'https://xhslink.com/o/gone': { agent: 'mobile', location: `https://www.xiaohongshu.com/404/${third}?source=note` },
    'https://xhslink.com/o/home': { agent: 'mobile', location: profile },
    [profile]: { agent: 'mobile', html: '<html></html>' },
    [shared(first)]: { agent: 'mobile', html: mobile(first) },
    [shared(second)]: { agent: 'mobile', html: mobile(second, { user: { userId: other, nickname: '乙' } }) },
    [shared(third)]: { agent: 'mobile', html: mobile(third) }
  };
  const text = ['https://xhslink.com/o/one 复制本条信息', 'https://xhslink.com/o/one', 'https://xhslink.cn/o/two',
    'https://xhslink.com/o/gone', 'https://xhslink.com/o/home', shared(third)].join('\n');
  const log = run(['profile', '--links', '-', '--user', author, '--out', file('list.json'), ...local], text, 1, site(routes));
  assert.match(log, /识别 6 条分享链接，去重后 5 条，其中 3 条失败/);
  assert.match(log, /清单 2 条，重复 0 条（link_selection）/);
  assert.match(log, /本地新增 2，已有 0，仅预览 0，作者冲突 0/);
  assert.match(log, /第 2 条 https:\/\/xhslink\.cn\/o\/two 未纳入清单：页面作者 ID 缺失或与 --user 不符/);
  assert.match(log, /第 3 条 https:\/\/xhslink\.com\/o\/gone 未纳入清单：笔记不存在或分享链接已失效/);
  assert.match(log, /第 4 条 https:\/\/xhslink\.com\/o\/home 未纳入清单：是作者主页而不是单篇笔记/);
  assert.doesNotMatch(log, /不会自动登录/);
  const saved = JSON.parse(fs.readFileSync(file('list.json'), 'utf8'));
  assert.equal(saved.complete, false);
  assert.equal(saved.stop_reason, 'link_selection');
  assert.deepEqual(saved.failures, [
    { index: 2, url: 'https://xhslink.cn/o/two', reason: 'author_mismatch' },
    { index: 3, url: 'https://xhslink.com/o/gone', reason: 'not_found' },
    { index: 4, url: 'https://xhslink.com/o/home', reason: 'not_a_note' }
  ]);
  assert.deepEqual(saved.notes.map(note => [note.note_id, note.share ?? null, note.archive]),
    [[first, 'https://xhslink.com/o/one', 'new'], [third, null, 'new']]);
  assert.doesNotMatch(JSON.stringify(saved), /SECRET|xsec_token=|\?/);
  // Saving from that list goes through the short link alone; the token address was never written down.
  const again = { 'https://xhslink.com/o/one': routes['https://xhslink.com/o/one'],
    [shared(first)]: routes[shared(first)], [image]: { agent: 'desktop', mime: 'image/jpeg' } };
  assert.match(run(['save', '--manifest', file('list.json'), '--id', first, '--dry-run']),
    new RegExp(`https://xhslink\\.com/o/one （清单短链，预期笔记 ${first}）`));
  assert.match(run(['save', '--manifest', file('list.json'), '--id', first, ...local], '', 0, site(again)), /新增 1/);
  assert.match(fs.readFileSync(file('笔记/移动端笔记.md'), 'utf8'), /^url: "https:\/\/xhslink\.com\/o\/one"$/m);
});

test('a sign-in wall ends link reading: later links stay unread and are not requested', t => {
  const { run, file } = fixture(t);
  const routes = {
    'https://xhslink.com/o/one': { agent: 'mobile', location: shared(first) },
    [shared(first)]: { agent: 'mobile', html: mobile(first) },
    'https://xhslink.com/o/wall': { agent: 'mobile', location: `https://www.xiaohongshu.com/login?redirectPath=%2Fexplore%2F${second}` }
  };
  const text = ['https://xhslink.com/o/one', 'https://xhslink.com/o/wall', 'https://xhslink.com/o/later', shared(third)].join('\n');
  const log = run(['profile', '--links', '-', '--out', file('list.json')], text, 1, site(routes));
  assert.match(log, /第 2 条 https:\/\/xhslink\.com\/o\/wall 未纳入清单：需要登录/);
  assert.match(log, /其余 2 条链接未继续读取/);
  assert.match(log, /red-cli 不会自动登录或使用已有账号/);
  const saved = JSON.parse(fs.readFileSync(file('list.json'), 'utf8'));
  assert.equal(saved.count, 1);
  assert.equal(saved.unread, 2);
  assert.deepEqual(saved.failures, [{ index: 2, url: 'https://xhslink.com/o/wall', reason: 'login_required' }]);
  assert.match(run(['--help']), /--links <分享文案文件或->/);
  // --links replaces the other sources; none of these may reach the network.
  for (const extra of [['--file', '-'], ['--allow-session'], ['--max-pages', '2'],
    ['--provider', 'xhs-cli', '--user', author, '--allow-session']]) run(['profile', '--links', '-', ...extra], text, 1);
  assert.match(run(['profile', '--links', '-'], '这里没有链接', 1), /未找到小红书笔记链接/);
});

test('readLinks waits between links and stops at the first sign-in or security check', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let calls = 0;
  globalThis.fetch = async input => {
    calls++;
    const url = String(input);
    const target = { 'https://xhslink.com/o/signin': 'https://www.xiaohongshu.com/login',
      'https://xhslink.com/o/check': 'https://www.xiaohongshu.com/website-login/captcha?verifyUuid=SECRET' }[url];
    if (target) return new Response(null, { status: 302, headers: { location: target } });
    if (url === 'https://xhslink.com/o/unknown') return new Response(null, { status: 302, headers: { location: shared(third) } });
    if (url === shared(third)) return new Response(mobile(third, { user: undefined }));
    throw Error('NETWORK ' + url);
  };
  let pauses = 0;
  const pause = async () => { pauses++; };
  const signin = await readLinks('https://xhslink.com/o/signin https://xhslink.com/o/other', undefined, pause);
  assert.deepEqual([signin.notes.length, signin.unread, pauses], [0, 1, 0]);
  const check = await readLinks('https://xhslink.com/o/check https://xhslink.com/o/other', undefined, pause);
  assert.equal(check.failures[0].reason, 'verification_required');
  const offline = await readLinks('https://xhslink.com/o/gone https://xhslink.com/o/gone', undefined, pause);
  assert.deepEqual([offline.failures[0].reason, calls, pauses], ['read_failed', 3, 0]);
  assert.doesNotMatch(JSON.stringify(offline), /NETWORK/);
  // With an explicit author, a page that proves no author is not taken on trust; without one it is only a lead.
  const unknown = await readLinks('https://xhslink.com/o/unknown', author, pause);
  assert.deepEqual(unknown.failures, [{ index: 1, url: 'https://xhslink.com/o/unknown', reason: 'author_mismatch' }]);
  assert.equal(unknown.notes.length, 0);
  const unnamed = await readLinks('https://xhslink.com/o/unknown', undefined, pause);
  assert.deepEqual([unnamed.failures.length, unnamed.notes[0].author_id, unnamed.notes[0].share],
    [0, undefined, 'https://xhslink.com/o/unknown']);
});
