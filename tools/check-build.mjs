import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(root, 'dist')
const errors = []
for (const rel of ['index.html', 'CNAME', '404.html', 'favicon.svg']) {
  if (!fs.existsSync(path.join(dist, rel))) errors.push('缺少 dist/' + rel)
}
if (fs.existsSync(path.join(dist, 'CNAME')) && fs.readFileSync(path.join(dist, 'CNAME'), 'utf8').trim() !== 'leitai.diuci.com') errors.push('CNAME 不是 leitai.diuci.com')
const html = fs.existsSync(path.join(dist, 'index.html')) ? fs.readFileSync(path.join(dist, 'index.html'), 'utf8') : ''
for (const marker of ['<title>知识擂台 · 故事馆题库 | 丢词夺理</title>', 'rel="canonical" href="https://leitai.diuci.com/"', '知识擂台']) {
  if (!html.includes(marker)) errors.push('dist/index.html 缺少：' + marker)
}
const assets = fs.existsSync(path.join(dist, 'assets')) ? fs.readdirSync(path.join(dist, 'assets')) : []
if (!assets.some(f => /^main-.*\.js$/.test(f))) errors.push('缺少入口 JS 产物')
if (!assets.some(f => /^main-.*\.css$/.test(f))) errors.push('缺少入口 CSS 产物')
if (!assets.some(f => /^quiz-.*\.js$/.test(f))) errors.push('缺少按需加载的题库 chunk')
if (errors.length) { console.error('[leitai] 产物体检失败：\n - ' + errors.join('\n - ')); process.exit(1) }
console.log(`[leitai] 产物体检通过：${fs.readdirSync(dist).length} 个顶层条目，题库独立 chunk`)
