import { parseArgs } from 'node:util';
import { existsSync, realpathSync } from 'node:fs';
import { credentials, loadConfig, localLayout } from './config.mjs';
import { checkCloud, checkDatabase } from './notion.mjs';
import { profileRuntimeStatus } from './profile-runtime.mjs';

export const options = {
  target: { type: 'string' }, dir: { type: 'string' }, database: { type: 'string' },
  notes: { type: 'string' }, attachments: { type: 'string' },
  filename: { type: 'string' }, category: { type: 'string' }
};

export async function doctor(config, offline) {
  let ready = true;
  async function check(label, run) {
    try {
      const message = await run();
      console.log(`${label} ✓ ${message}`);
    } catch (error) {
      console.error(`${label} ✗ ${error.message}`);
      ready = false;
    }
  }
  console.log(`Node.js ${process.version} · ${config.target}`);
  console.log('主页盘点环境可单独检查 · node red-cli doctor --profile --offline');
  if (config.target !== 'notion') await check('本地', () => {
    const layout = localLayout(config);
    if (!layout.flat) return `${layout.notes}（按年、每篇一个目录）`;
    return `${layout.notes} / ${layout.filename}.md\n附件 ${layout.attachments}` +
      (layout.category ? `\n分类 [[${layout.category}]]` : '');
  });
  if (config.target !== 'local') {
    let auth;
    await check('Notion 和 Cloudinary', () => {
      auth = credentials(config);
      return '配置字段齐全';
    });
    if (!offline && auth) {
      await check('Notion', async () => {
        await checkDatabase(auth);
        return '数据库可读取，标题和 URL 字段有效';
      });
      await check('Cloudinary', async () => {
        await checkCloud(auth);
        return 'ping 成功';
      });
    }
  }
  if (!ready) process.exitCode = 1;
}

export async function runDoctor(args) {
  const { values } = parseArgs({ args, options: { ...options, offline: { type: 'boolean' }, profile: { type: 'boolean' } } });
  if (values.profile) {
    if (Object.keys(options).some(name => values[name] !== undefined)) throw new Error('主页检查请单独运行');
    const status = profileRuntimeStatus();
    console.log(`主页盘点环境 · ${status.message}`);
    if (!status.ready) process.exitCode = 1;
    return;
  }
  let config;
  try {
    config = loadConfig(values);
  } catch (error) {
    console.log('主页盘点环境可单独检查 · node red-cli doctor --profile --offline');
    throw error;
  }
  await doctor(config, values.offline);
}

if (existsSync(process.argv[1]) && realpathSync(process.argv[1]) === import.meta.filename) {
  try {
    await runDoctor(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
