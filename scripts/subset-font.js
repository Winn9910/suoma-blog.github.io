'use strict';

// 构建时按站点实际用字重新子集化中文字体
// 源字体：themes/7/font-src/suoma-975-full.woff2（3000 常用字，约 687KB）
// 输出：public/font/975/suoma-975.woff2，只保留页面真正出现的字符
// 新文章引入新字会自动纳入，无需手工维护字表
//
// 注意：after_generate 触发时 public 里的文件还没落盘，所以字符从 Hexo route 取，
// 不能去扫 public 目录（clean 之后那里是空的，会退化成只含 ASCII 的字体）。

const fs = require('fs');
const path = require('path');

const SRC_REL = 'themes/7/font-src/suoma-975-full.woff2';
const OUT_REL = 'public/font/975/suoma-975.woff2';

function baseChars() {
  const set = new Set();
  for (let c = 0x20; c <= 0x7e; c++) set.add(String.fromCodePoint(c));      // 可打印 ASCII
  for (let c = 0x3000; c <= 0x303f; c++) set.add(String.fromCodePoint(c));  // CJK 标点
  for (let c = 0xff00; c <= 0xff65; c++) set.add(String.fromCodePoint(c));  // 全角 ASCII / 标点
  ['\u00a5', '\u2014', '\u2026', '\u2018', '\u2019', '\u201c', '\u201d', '\u00b7']
    .forEach(ch => set.add(ch));
  return set;
}

function readStream(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on('data', c => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    stream.on('error', reject);
  });
}

async function collectChars() {
  const set = baseChars();
  const routes = hexo.route.list().filter(p => /\.(html|js)$/.test(p));
  let scanned = 0;

  for (const p of routes) {
    let txt;
    try { txt = await readStream(hexo.route.get(p)); } catch (e) { continue; }
    scanned++;
    for (const ch of txt) {
      const cp = ch.codePointAt(0);
      if (cp >= 0x4e00 && cp <= 0x9fff) set.add(ch);
    }
  }
  return { chars: Array.from(set).join(''), files: scanned };
}

hexo.extend.filter.register('after_generate', async function () {
  const base = hexo.base_dir;
  const srcPath = path.join(base, SRC_REL);
  const outPath = path.join(base, OUT_REL);

  if (!fs.existsSync(srcPath)) {
    hexo.log.warn('[font-subset] 缺少源字体 ' + SRC_REL + '，跳过子集化');
    return;
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  try {
    const subsetFont = require('subset-font');
    const { chars, files } = await collectChars();
    const before = fs.statSync(srcPath).size;
    const out = await subsetFont(fs.readFileSync(srcPath), chars, { targetFormat: 'woff2' });

    if (out.length < 20 * 1024) throw new Error('结果异常偏小（' + (out.length / 1024).toFixed(0) + ' KB），疑似字符收集失败');

    fs.writeFileSync(outPath, out);
    hexo.log.info(
      '[font-subset] ' + files + ' 个页面 / ' + chars.length + ' 字符 → ' +
      (out.length / 1024).toFixed(0) + ' KB（源 ' + (before / 1024).toFixed(0) + ' KB）'
    );
  } catch (e) {
    // 失败就回退完整字体，保证页面永远有字体可用
    fs.copyFileSync(srcPath, outPath);
    hexo.log.warn('[font-subset] 子集化失败，已回退完整字体：' + e.message);
  }
});
