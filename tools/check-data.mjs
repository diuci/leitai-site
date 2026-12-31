import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { QUIZ_DAILY_COUNT, QUIZ_CHALLENGE_COUNT, QUIZ_SECONDS } from '../src/games/logic.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const quiz = JSON.parse(fs.readFileSync(path.join(root, 'src/data/quiz.json'), 'utf8'))
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'src/data/manifest.json'), 'utf8'))
const errors = []

if (quiz.length !== manifest.counts.quiz) errors.push(`quiz.json ${quiz.length} 条 ≠ manifest ${manifest.counts.quiz}`)
if (quiz.length < 1000) errors.push('题量不足 1000')
if (new Set(quiz.map(q => q.id)).size !== quiz.length) errors.push('存在重复 id')
if (new Set(quiz.map(q => q.stem)).size !== quiz.length) errors.push('存在重复题干')
if (quiz.some(q => !['mainline', 'traditional'].includes(q.zone))) errors.push('存在 world 或未知题区')
const mainline = quiz.filter(q => q.zone === 'mainline').length
const traditional = quiz.filter(q => q.zone === 'traditional').length
if (mainline !== manifest.quizZones.mainline || traditional !== manifest.quizZones.traditional) errors.push('分区题数与 manifest 不一致')
for (const q of quiz) {
  if (!q.stem || !q.explanation || !q.storySlug || !q.storyTitle || !q.category) { errors.push(`字段缺失：${q.id}`); break }
  if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 4) { errors.push(`选项数量异常：${q.id}`); break }
  if (new Set(q.options).size !== q.options.length || !Number.isInteger(q.answerIndex) || q.answerIndex < 0 || q.answerIndex >= q.options.length) { errors.push(`答案越界：${q.id}`); break }
  if (q.sourceUrl !== `https://ciju.diuci.com/gushi/${q.storySlug}/`) { errors.push(`原故事链接异常：${q.id}`); break }
}
if (QUIZ_DAILY_COUNT !== 5 || QUIZ_CHALLENGE_COUNT !== 10 || QUIZ_SECONDS !== 20) errors.push('玩法常量异常')
if (errors.length) { console.error('[leitai] 题库检查失败：\n - ' + errors.join('\n - ')); process.exit(1) }
console.log(`[leitai] 题库自洽：${quiz.length} 题（历史长河 ${mainline} / 传统文化 ${traditional}），每日五题 + 十题挑战`)
