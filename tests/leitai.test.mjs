import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  QUIZ_DAILY_COUNT, QUIZ_CHALLENGE_COUNT,
  selectDailyQuestions, selectChallengeQuestions, seededRng, quizPool,
  judgeQuizAnswer, summarizeQuiz, quizVerdict, bestKey, historyKey,
} from '../src/games/logic.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const quiz = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/quiz.json'), 'utf8'))
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/manifest.json'), 'utf8'))

test('题库：1070 题，只取主线与传统文化，字段完整', () => {
  assert.equal(quiz.length, 1070)
  assert.equal(manifest.counts.quiz, quiz.length)
  assert.equal(new Set(quiz.map(q => q.id)).size, quiz.length)
  assert.equal(new Set(quiz.map(q => q.stem)).size, quiz.length)
  assert.ok(quiz.every(q => ['mainline', 'traditional'].includes(q.zone)))
  assert.equal(quiz.filter(q => q.zone === 'mainline').length, manifest.quizZones.mainline)
  assert.equal(quiz.filter(q => q.zone === 'traditional').length, manifest.quizZones.traditional)
  assert.ok(quiz.every(q => Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= 4))
  assert.ok(quiz.every(q => new Set(q.options).size === q.options.length && Number.isInteger(q.answerIndex) && q.answerIndex >= 0 && q.answerIndex < q.options.length))
  assert.ok(quiz.every(q => q.stem && q.explanation && q.storySlug && q.storyTitle && q.category && q.sourceUrl === `https://ciju.diuci.com/gushi/${q.storySlug}/`))
})

test('每日五题：同日同区稳定、五个不同故事、分区不串题', () => {
  for (let d = 1; d <= 31; d++) {
    const day = `2026-12-${String(d).padStart(2, '0')}`
    for (const zone of ['all', 'mainline', 'traditional']) {
      const a = selectDailyQuestions(quiz, zone, day)
      const b = selectDailyQuestions(quiz, zone, day)
      assert.equal(a.length, QUIZ_DAILY_COUNT)
      assert.deepEqual(a.map(q => q.id), b.map(q => q.id))
      assert.equal(new Set(a.map(q => q.storySlug)).size, QUIZ_DAILY_COUNT)
      assert.ok(zone === 'all' ? a.every(q => ['mainline', 'traditional'].includes(q.zone)) : a.every(q => q.zone === zone))
    }
  }
  assert.notDeepEqual(selectDailyQuestions(quiz, 'all', '2026-12-31').map(q => q.id), selectDailyQuestions(quiz, 'all', '2027-01-01').map(q => q.id))
})

test('十题挑战：种子可回放、十题十个故事、计分与称号', () => {
  for (const seed of ['challenge:1', 'challenge:2', 20261231]) {
    const list = selectChallengeQuestions(quiz, 'all', QUIZ_CHALLENGE_COUNT, seededRng(seed))
    assert.equal(list.length, QUIZ_CHALLENGE_COUNT)
    assert.equal(new Set(list.map(q => q.id)).size, QUIZ_CHALLENGE_COUNT)
    assert.equal(new Set(list.map(q => q.storySlug)).size, QUIZ_CHALLENGE_COUNT)
    assert.deepEqual(list.map(q => q.id), selectChallengeQuestions(quiz, 'all', QUIZ_CHALLENGE_COUNT, seededRng(seed)).map(q => q.id))
  }
  assert.ok(selectChallengeQuestions(quiz, 'mainline', QUIZ_CHALLENGE_COUNT, seededRng(99)).every(q => q.zone === 'mainline'))
  assert.equal(quizPool(quiz, 'traditional').every(q => q.zone === 'traditional'), true)
  const q = quiz[0]
  assert.equal(judgeQuizAnswer(q, q.answerIndex), true)
  assert.equal(judgeQuizAnswer(q, (q.answerIndex + 1) % q.options.length), false)
  assert.equal(judgeQuizAnswer(q, -1), false)
  const s = summarizeQuiz([{ correct: true }, { correct: true }, { correct: false }, { correct: true }], 4)
  assert.equal(s.correct, 3)
  assert.equal(s.score, 10 + 12 + 0 + 10)
  assert.equal(s.bestStreak, 2)
  assert.equal(quizVerdict(10, 10).badge, '擂主')
  assert.equal(quizVerdict(5, 10).badge, '登台')
  assert.equal(quizVerdict(0, 5).badge, '初登台')
})

test('独立站契约：域名、入口、本地记录前缀', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
  assert.ok(html.includes('<title>知识擂台 · 故事馆题库 | 丢词夺理</title>'))
  assert.ok(html.includes('rel="canonical" href="https://leitai.diuci.com/"'))
  assert.equal(fs.readFileSync(path.join(ROOT, 'public/CNAME'), 'utf8').trim(), 'leitai.diuci.com')
  assert.equal(bestKey('leitai'), 'diuci-leitai:leitai:best')
  assert.equal(historyKey('leitai'), 'diuci-leitai:leitai:history')
  const quizVue = fs.readFileSync(path.join(ROOT, 'src/games/QuizGame.vue'), 'utf8')
  assert.ok(quizVue.includes("import('../data/quiz.json')"))
  assert.ok(quizVue.includes("setGameRecord('leitai'"))
  assert.ok(!quizVue.includes("setGameRecord('play'"))
})
