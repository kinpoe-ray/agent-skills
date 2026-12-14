const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = value => String(value).replace(/[&<>"']/g, ch => entities[ch]);
const code = value => `<code dir="auto">${escape(value)}</code>`;

export function renderPreview(report, contents) {
  const { items, skills, handoff, previewId } = report;
  const zh = report.lang === 'zh';
  const t = (cn, en) => zh ? cn : en;
  const group = action => items.filter(item => item.action === action);
  const folders = group('mkdir'), files = group('create'), links = group('link');
  const reviews = group('review'), keeps = group('keep');
  const state = handoff ? 'handoff' : previewId ? 'pending' : report.ready ? 'ready' : 'review';
  const [verdict, next] = {
    pending: [t('等待确认', 'Awaiting confirmation'), t('确认后只新增下列项目，不覆盖已有文件。请在原对话回复“确认执行”或“不执行”。不执行，工作区就保持原样。', 'Only the listed additions will be made. Existing files will not be overwritten. Reply “confirm” or “decline” in the original conversation. Declining leaves your workspace unchanged.')],
    review: [t('需要复核', 'Review required'), t('现有指令需要先核对。保留原文，解决问题后重新预览。', 'Keep the original files. Resolve the issues below and preview again.')],
    ready: [t('无需改动', 'No changes needed'), t('所查文件和入口已满足要求。不需要执行初始化。', 'The checked files and references are in place. No setup is needed.')],
    handoff: [t('只读交接', 'Read-only handoff'), t('只传递接入方式和位置。创建、克隆或部署都需要另行确认。', 'Only the setup mode and locations are shared. Creation, cloning and deployment each need separate consent.')]
  }[state];
  const title = t('工作区初始化', 'Workspace setup');
  const location = item => (item.path === '.' ? t('工作区根目录', 'Workspace root') : code(item.path)) +
    (item.target ? ` ${t('指向', 'points to')} ${code(item.target)}` : '');
  const list = (rows, render) => `<ul>${rows.map(row => `<li>${render(row)}</li>`).join('')}</ul>`;
  const section = (heading, body) => body ? `<section><h2>${heading}</h2><div>${body}</div></section>` : '';
  function issue(item) {
    if (item.path === 'AGENTS.override.md') return `${location(item)}<div class="issue">${t('Codex 可能优先读取此文件。请先核对两份指令。', 'Codex may load this file first. Review both sets of instructions.')}</div>`;
    const reasons = item.missing.map(p => {
      if (p === 'nonempty instructions') return t('未找到可见的正文', 'No visible text found');
      if (p.startsWith('Conflicting skills repository: ')) {
        return t('还指向另一技能仓，请核对 ', 'Check the link to another skills repository: ') + code(p.slice('Conflicting skills repository: '.length));
      }
      return t('未确认有效引用 ', 'No unambiguous reference to ') + code(p);
    });
    return `${location(item)}<div class="issue">${reasons.join('<br>')}</div>`;
  }
  const purpose = {
    'AGENTS.md': t('共用偏好和适用范围', 'Preferences and scope'),
    'CLAUDE.md': t('让 Claude 引用同一份指令', 'Import the shared instructions'),
    'docs/README.md': t('公共文档目录', 'Document index'),
    'docs/standards/routing.md': t('文件应该放在哪里', 'Where to save files'),
    'docs/agents/workspace.md': t('工作区内的专属规则', 'Workspace rules'),
    'docs/workflows/skills.md': t('技能仓库入口', 'Skills repository guide')
  };
  function file(item) {
    const text = contents.get(item.path);
    return `<details><summary>${purpose[item.path] ?? t('新文件', 'New file')} <small>${location(item)}</small></summary><pre>${text == null ? t('暂无预览', 'Preview unavailable') : escape(text)}</pre></details>`;
  }
  const keptList = list(keeps, location);
  const field = (label, values) => values.length ? `<p>${label} ${values.map(code).join(t('、', ', '))}</p>` : '';
  const mode = {
    new: t('新建仓库', 'New repository'), 'existing-local': t('使用本地仓库', 'Existing local repository'),
    'existing-remote': t('接入已有远程仓库', 'Existing remote repository')
  }[handoff?.mode];
  const repos = handoff ? `<p><strong>${mode}</strong> · ${code(handoff.mode)}</p><p>${code(handoff.skillsRepoRoot)}</p>
    <p>${t('接收方', 'Recipient')} ${code(handoff.to)} · ${t('未授予部署权限', 'Deployment not authorized')}</p>` : [
    skills.selected && field(t('已选仓库', 'Selected'), [skills.selected]),
    skills.entry && field(t('入口', 'Entry'), [skills.entry]),
    field(t('发现候选仓库', 'Candidates'), skills.candidates.filter(name => name !== skills.selected)),
    field(t('标记不完整', 'Incomplete markers'), skills.partial),
    skills.defaultOccupied && !skills.candidates.includes('skills') && t('<p>已有 skills 目录或同名文件，不会覆盖。</p>', '<p>The skills path is already occupied. It will not be replaced.</p>')
  ].filter(Boolean).join('');
  const badge = (label, count) => `<span>${label} <b>${count}</b></span>`;
  const counts = [badge(t('新增', 'Proposed'), folders.length + files.length + links.length),
    badge(t('保留', 'Kept'),keeps.length),badge(t('复核', 'Review'),reviews.length)].join('');
  return `<!doctype html>
<html lang="${zh ? 'zh-CN' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';base-uri 'none';form-action 'none'">
<title>${title} · ${verdict}</title><style>
:root{color-scheme:light dark;--ink:var(--foreground,CanvasText);--soft:color-mix(in srgb,var(--ink) 67%,Canvas);--line:color-mix(in srgb,var(--ink) 17%,transparent);--blue:var(--info,#155db5);--alert:var(--warning,#9b4705)}
@media(prefers-color-scheme:dark){:root{--blue:color-mix(in srgb,var(--info,#96bfff) 70%,white);--alert:#ffc06e}}
*{box-sizing:border-box;margin:0}body{color:var(--ink);font:15px/1.65 var(--font-sans,system-ui,sans-serif);overflow-wrap:anywhere}
main{width:min(96%,53rem);margin:clamp(12px,3vw,32px) auto}nav,article,aside{display:flex;gap:12px;justify-content:space-between;align-items:center;flex-wrap:wrap}
nav{padding-bottom:12px;border-bottom:1px solid var(--line);font-size:13px;color:var(--soft)}nav strong{color:var(--ink);letter-spacing:.03em}
article{margin:22px 0 8px}h1{font-size:clamp(26px,4vw,38px);letter-spacing:-.035em;line-height:1.25}h2{font-size:16px;font-weight:620}h2 small{display:block;font-weight:400;margin-top:3px}
aside{gap:18px;color:var(--soft);font-size:13px}aside b{color:var(--ink);font-size:18px;font-variant-numeric:tabular-nums}
header p{margin:8px 0}.path,small,footer{font-size:13px;color:var(--soft)}.path{margin-bottom:21px}
section,footer{padding:16px 0;border-top:1px solid var(--line)}.issue,.review h1{color:var(--alert)}.issue{font-size:14px}
ul{list-style:none;padding:0}li+li,p+p{margin-top:6px}summary{width:fit-content;cursor:pointer;color:var(--blue);font-weight:500}summary small{display:inline-block;margin-left:6px;font-weight:400}summary:hover{text-decoration:underline}summary:focus-visible{outline:2px solid currentColor;outline-offset:3px}
code,pre{font: .91em/1.65 var(--font-mono,ui-monospace,monospace);white-space:pre-wrap;overflow-wrap:anywhere}
pre{padding:16px;margin:10px 0 16px;background:color-mix(in srgb,var(--ink) 5%,transparent);border-radius:var(--radius,6px)}
.folders{display:flex;flex-wrap:wrap;gap:6px 15px}.folders li{margin:0}.folders li::before{content:'+';color:var(--soft);margin-right:4px}
@media(min-width:630px){section{display:grid;grid-template-columns:27% minmax(0,1fr);gap:15px}footer{display:flex;justify-content:space-between;gap:16px}footer p+p{margin:0}}
@media(max-width:629px){h2{margin-bottom:8px}h2 small{display:inline;margin-left:10px}summary{padding:4px 0}aside{gap:12px}section{padding:13px 0}}
</style></head><body><main class="${state}">
<header><nav><strong>Home Repo · ${title}</strong><span>${t('离线预览 · 只读', 'Offline · Read only')}</span></nav>
<article><h1>${verdict}</h1><aside>${counts}</aside></article><p>${next}</p>
<p class="path">${t('工作区', 'Workspace')} ${code(report.root)}</p></header>
${section(t('请先核对', 'Check first'),reviews.length ? list(reviews,issue) : '')}
${section(t('技能仓库', 'Skills repository'),repos)}
${section(t('拟新增文件', 'Proposed files')+`<small>${t('展开查看正文','Expand to read')}</small>`,files.length ? list(files,file) : '')}
${section(t('拟新增链接','Proposed links'),links.length ? list(links,location) : '')}
${section(t('拟新增文件夹','Proposed folders'),folders.length ? `<ul class="folders">${folders.map(item=>`<li>${location(item)}</li>`).join('')}</ul>` : '')}
${section(t('原样保留','Unchanged'),keeps.length > 4 ? `<details><summary>${t(`查看 ${keeps.length} 项`,`Show ${keeps.length} paths`)}</summary>${keptList}</details>` : keeps.length ? keptList : '')}
<footer><p>${t('此页不能执行变更。初始化不联网、不安装技能，也不修改全局设置。','This page cannot apply changes. Workspace setup uses no network, installs no skills and changes no global settings.')}</p>${previewId ? field(t('预览编号','Preview ID'),[previewId]) : ''}</footer>
</main></body></html>`;
}
