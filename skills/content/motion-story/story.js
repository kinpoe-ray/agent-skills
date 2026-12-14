'use strict';

function createStoryFormat() {
  const sample = Object.freeze({
    version: 1,
    title: '侧光',
    subtitle: '一束光，落在镜片上。',
    prompt: '让光掠过镜片。',
    color: '#f3542a',
    bpm: 113,
    image: null
  });
  const maxBytes = 12 * 1024 * 1024;
  const maxImageLength = 11 * 1024 * 1024;
  const limits = { title: 20, subtitle: 44, prompt: 40 };

  function read(value) {
    if (!value || value.version !== 1) throw new Error('请选择 version 为 1 的工程 JSON。');
    const extra = Object.keys(value).find(key => !Object.hasOwn(sample, key));
    if (extra !== undefined) throw new Error(`不支持的工程字段：${extra}`);
    const result = { ...value };
    for (const [key, max] of Object.entries(limits)) {
      const text = value[key];
      if (typeof text !== 'string' || /[\u0000-\u001f\u007f]/u.test(text) || [...text].length > max) {
        throw new Error(`${key} 需要一行文字，最多 ${max} 个字符。`);
      }
      result[key] = text.trim();
    }
    if (!result.title) throw new Error('请填写标题。');
    if (typeof value.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(value.color)) throw new Error('颜色格式应为 #RRGGBB。');
    if (!Number.isInteger(value.bpm) || value.bpm < 72 || value.bpm > 156) throw new Error('速度应为 72 至 156 的整数。');
    if (value.image !== null) checkImage(value.image);
    return result;
  }

  function embed(bitmap, mime, layer) {
    let longest = Math.min(1920, Math.max(bitmap.width, bitmap.height));
    while (longest > 0) {
      const scale = longest / Math.max(bitmap.width, bitmap.height);
      const c = layer(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
      c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height);
      const data = c.toDataURL(mime, .94);
      if (data.length <= maxImageLength) return data;
      longest = Math.floor(longest * .96 * Math.sqrt(maxImageLength / data.length));
    }
    throw new Error('无法缩小图片，请另选 PNG 或 JPEG。');
  }

  function checkImage(data) {
    if (typeof data === 'string' && data.length > maxImageLength) throw new Error('内嵌图片太大。请用编辑页换图后重新保存。');
    if (typeof data !== 'string' ||
        !/^data:image\/(?:png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)/.test(data) ||
        /[^+/=a-zA-Z0-9]/.test(data.slice(data.indexOf(',') + 1))) {
      throw new Error('图片需要嵌入工程。请在编辑页重新选择 PNG 或 JPEG，不要填写网址或文件路径。');
    }
  }

  function parse(text) {
    let data;
    try { data = JSON.parse(text.trim()); }
    catch { throw new Error('无法解析 JSON，请检查引号和逗号。'); }
    return read(data);
  }
  const serialize = story => JSON.stringify(story).replaceAll('<', '\\u003c');
  return { sample, maxBytes, embed, parse, read, serialize };
}

const Story = createStoryFormat();
if (typeof module !== 'undefined') module.exports = Story;
