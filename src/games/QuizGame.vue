<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  QUIZ_ZONES, QUIZ_DAILY_COUNT, QUIZ_CHALLENGE_COUNT, QUIZ_SECONDS,
  selectDailyQuestions, selectChallengeQuestions, judgeQuizAnswer, summarizeQuiz, quizVerdict,
  scoreGain, dailyKey, bestKey, historyKey,
} from './logic.mjs'
import { setGameRecord, getGameRecord, recordRecent } from '../../vendor/diuci-core/runtime/progress.mjs'

type QuizZone = 'all' | 'mainline' | 'traditional'
type QuizMode = 'daily' | 'challenge'
type Phase = 'idle' | 'playing' | 'done'
type QuizQuestion = {
  id: string
  stem: string
  options: string[]
  answerIndex: number
  explanation: string
  storySlug: string
  storyTitle: string
  zone: 'mainline' | 'traditional'
  category: string
  era: string
  sourceUrl: string
}
type AnswerRow = { questionId: string; choice: number; correct: boolean; timedOut?: boolean }
type DailyRecord = { correct: number; total: number; score: number; zone: string; day: string; finishedAt: number }
type HistoryRow = { zone: string; score: number; correct: number; total: number; bestStreak: number; at: number }

const ZONES = QUIZ_ZONES as { id: QuizZone; label: string; note: string }[]
const LETTERS = ['A', 'B', 'C', 'D']
const ZONE_LABELS: Record<string, string> = { all: '混合', mainline: '历史长河', traditional: '传统文化' }
const zoneLabel = (z: string) => ZONE_LABELS[z] || '混合'

const GAME_ID = 'leitai'
const dailyKeyOf = (day: string, zone: QuizZone) => `diuci-leitai:${GAME_ID}:daily:${day}:${zone}`

const bank = ref<QuizQuestion[]>([])
const loading = ref(true)
const loadError = ref('')
const zone = ref<QuizZone>('all')
const phase = ref<Phase>('idle')
const mode = ref<QuizMode>('challenge')
const rounds = ref<QuizQuestion[]>([])
const idx = ref(0)
const answers = ref<AnswerRow[]>([])
const chosen = ref<number | null>(null)
const revealed = ref(false)
const lastCorrect = ref(false)
const lastGain = ref(0)
const score = ref(0)
const streak = ref(0)
const correctCount = ref(0)
const bestStreak = ref(0)
const remainingMs = ref(QUIZ_SECONDS * 1000)
const startedAt = ref(0)
const finishedAt = ref(0)
const result = ref<ReturnType<typeof summarizeQuiz> | null>(null)
const verdict = ref({ badge: '', title: '', text: '' })
const best = ref(0)
const history = ref<HistoryRow[]>([])
const dailyDone = ref<DailyRecord | null>(null)
const newBestRecord = ref(false)
const dayKey = ref(dailyKey())
const liveText = ref('')
const nextBtn = ref<HTMLButtonElement | null>(null)

let timer: ReturnType<typeof setInterval> | null = null
let questionEndsAt = 0
let saved = false

const counts = computed(() => {
  let mainline = 0, traditional = 0
  for (const q of bank.value) {
    if (q.zone === 'mainline') mainline++
    else if (q.zone === 'traditional') traditional++
  }
  return { all: bank.value.length, mainline, traditional } as Record<QuizZone, number>
})
const currentZone = computed(() => ZONES.find((z) => z.id === zone.value) || ZONES[0])
const total = computed(() => rounds.value.length)
const current = computed(() => rounds.value[idx.value] || null)
const remainingSec = computed(() => Math.max(0, Math.ceil(remainingMs.value / 1000)))
const timePct = computed(() => Math.max(0, Math.min(100, (remainingMs.value / (QUIZ_SECONDS * 1000)) * 100)))
const totalTimeSec = computed(() => Math.max(1, Math.round((finishedAt.value - startedAt.value) / 1000)))
const review = computed(() => {
  const details: any[] = (result.value?.details as any[]) || []
  return details.map((d: any, i: number) => {
    const q = rounds.value[i]
    return {
      q,
      correct: !!d.correct,
      chosenText: d.choice >= 0 ? q.options[d.choice] : '',
      answerText: q.options[q.answerIndex],
    }
  })
})
const fmt = (n: number) => Number(n || 0).toLocaleString('en-US')

function loadStore() {
  try {
    best.value = Number(localStorage.getItem(bestKey(GAME_ID)) || 0) || 0
    const raw = JSON.parse(localStorage.getItem(historyKey(GAME_ID)) || '[]')
    history.value = Array.isArray(raw) ? raw.slice(0, 5) : []
  } catch {
    best.value = 0
    history.value = []
  }
}
function refreshDailyDone() {
  if (phase.value === 'playing') return
  try {
    const raw = JSON.parse(localStorage.getItem(dailyKeyOf(dayKey.value, zone.value)) || 'null')
    dailyDone.value = raw && Number.isFinite(raw.correct) && Number.isFinite(raw.total) ? raw : null
  } catch {
    dailyDone.value = null
  }
}

function stopClock() {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}
function startQuestionClock() {
  stopClock()
  remainingMs.value = QUIZ_SECONDS * 1000
  if (mode.value !== 'challenge') return
  questionEndsAt = Date.now() + QUIZ_SECONDS * 1000
  timer = setInterval(() => {
    remainingMs.value = Math.max(0, questionEndsAt - Date.now())
    if (remainingMs.value <= 0) {
      stopClock()
      choose(-1)
    }
  }, 100)
}

function begin(nextMode: QuizMode) {
  if (!bank.value.length) return
  if (nextMode === 'daily') dayKey.value = dailyKey()
  mode.value = nextMode
  const list = nextMode === 'daily'
    ? selectDailyQuestions(bank.value, zone.value, dayKey.value, QUIZ_DAILY_COUNT)
    : selectChallengeQuestions(bank.value, zone.value, QUIZ_CHALLENGE_COUNT)
  rounds.value = list as QuizQuestion[]
  if (!rounds.value.length) return
  idx.value = 0
  answers.value = []
  chosen.value = null
  revealed.value = false
  lastCorrect.value = false
  lastGain.value = 0
  score.value = 0
  streak.value = 0
  correctCount.value = 0
  bestStreak.value = 0
  result.value = null
  newBestRecord.value = false
  saved = false
  startedAt.value = Date.now()
  finishedAt.value = 0
  phase.value = 'playing'
  liveText.value = `${zoneLabel(zone.value)}，${nextMode === 'daily' ? '今日五题' : '十题挑战'}开始。第 1 题。`
  startQuestionClock()
}

function choose(i: number) {
  if (phase.value !== 'playing' || revealed.value || !current.value) return
  const q = current.value
  const ok = i >= 0 && judgeQuizAnswer(q, i)
  chosen.value = i
  revealed.value = true
  stopClock()
  let gain = 0
  if (ok) {
    gain = scoreGain(streak.value)
    score.value += gain
    streak.value++
    correctCount.value++
    bestStreak.value = Math.max(bestStreak.value, streak.value)
  } else {
    streak.value = 0
  }
  lastCorrect.value = ok
  lastGain.value = gain
  answers.value.push({ questionId: q.id, choice: i, correct: ok, timedOut: i < 0 })
  liveText.value = ok ? `答对了。${q.explanation}` : `这题没答对，正确答案是 ${q.options[q.answerIndex]}。${q.explanation}`
  nextTick(() => {
    try { nextBtn.value?.focus({ preventScroll: true }) } catch { nextBtn.value?.focus() }
  })
}

function next() {
  if (phase.value !== 'playing' || !revealed.value) return
  if (idx.value + 1 >= rounds.value.length) {
    finish()
    return
  }
  idx.value++
  chosen.value = null
  revealed.value = false
  lastCorrect.value = false
  lastGain.value = 0
  liveText.value = `第 ${idx.value + 1} 题，共 ${rounds.value.length} 题。`
  startQuestionClock()
}

function finish() {
  if (phase.value !== 'playing') return
  stopClock()
  finishedAt.value = Date.now()
  const summary = summarizeQuiz(answers.value, rounds.value.length)
  result.value = summary
  verdict.value = quizVerdict(summary.correct, summary.total)
  phase.value = 'done'
  liveText.value = `本局结束，答对 ${summary.correct} 题，共 ${summary.total} 题。`
  saveRecord()
  nextTick(() => {
    const main = document.getElementById('main-content')
    try { main?.focus({ preventScroll: true }) } catch { main?.focus() }
  })
}

function saveRecord() {
  if (saved || !result.value) return
  saved = true
  const rec = result.value
  const prev = getGameRecord('play', GAME_ID) || {}
  let freshBest = false
  let sessionBest = best.value
  try {
    if (mode.value === 'challenge') {
      if (rec.score > best.value) {
        best.value = rec.score
        sessionBest = best.value
        freshBest = true
        localStorage.setItem(bestKey(GAME_ID), String(best.value))
      }
      history.value = [{
        zone: zone.value, score: rec.score, correct: rec.correct, total: rec.total,
        bestStreak: rec.bestStreak, at: Date.now(),
      }, ...history.value].slice(0, 5)
      localStorage.setItem(historyKey(GAME_ID), JSON.stringify(history.value))
    } else {
      const dailyRec: DailyRecord = {
        correct: rec.correct, total: rec.total, score: rec.score,
        zone: zone.value, day: dayKey.value, finishedAt: Date.now(),
      }
      localStorage.setItem(dailyKeyOf(dayKey.value, zone.value), JSON.stringify(dailyRec))
      dailyDone.value = dailyRec
    }
  } catch { /* 无痕模式：不阻断游戏 */ }
  newBestRecord.value = freshBest
  try {
    setGameRecord('leitai', GAME_ID, {
      best: Math.max(Number(prev.best) || 0, sessionBest, mode.value === 'challenge' ? rec.score : 0),
      lastScore: rec.score,
      dailyCorrect: mode.value === 'daily' ? rec.correct : (Number(prev.dailyCorrect) || 0),
      dailyDate: mode.value === 'daily' ? dayKey.value : (prev.dailyDate || ''),
      dailyZone: mode.value === 'daily' ? zone.value : (prev.dailyZone || ''),
      plays: (Number(prev.plays) || 0) + 1,
      lastAt: Date.now(),
    })
    recordRecent('leitai', { type: 'game', id: GAME_ID, title: '知识擂台', url: 'https://leitai.diuci.com/', sub: '游戏战绩' })
  } catch { /* 存储不可用时静默降级 */ }
}

function backHome() {
  stopClock()
  phase.value = 'idle'
  rounds.value = []
  answers.value = []
  result.value = null
  verdict.value = { badge: '', title: '', text: '' }
  idx.value = 0
  chosen.value = null
  revealed.value = false
  newBestRecord.value = false
  dayKey.value = dailyKey()
  refreshDailyDone()
}

function progressClass(i: number) {
  if (phase.value !== 'playing') return ''
  if (i === idx.value) return 'now'
  if (i < idx.value) return answers.value[i]?.correct ? 'done ok' : 'done bad'
  return ''
}

function onKeydown(e: KeyboardEvent) {
  if (phase.value !== 'playing' || e.metaKey || e.ctrlKey || e.altKey) return
  const key = e.key.toLowerCase()
  if (!revealed.value) {
    const map: Record<string, number> = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 }
    if (key in map) {
      e.preventDefault()
      choose(map[key])
    }
    return
  }
  const el = document.activeElement as HTMLElement | null
  const tag = el?.tagName || ''
  if (e.key === 'Enter' && tag !== 'BUTTON' && tag !== 'A') {
    e.preventDefault()
    next()
  }
}

watch(zone, () => {
  if (phase.value !== 'playing') refreshDailyDone()
})

onMounted(async () => {
  window.addEventListener('keydown', onKeydown)
  try {
    const mod: any = await import('../data/quiz.json')
    bank.value = (mod.default || mod) as QuizQuestion[]
  } catch {
    loadError.value = '题库没加载成功，请刷新页面再试一次。'
  } finally {
    loading.value = false
    loadStore()
    refreshDailyDone()
  }
})
onUnmounted(() => {
  stopClock()
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <section class="game-board quiz-board" data-quiz-board aria-label="知识擂台">
    <section v-if="loading" class="board-start quiz-start">
      <div class="start-mark quiz-start-mark" aria-hidden="true">擂</div>
      <h2>正在取题…</h2>
      <p>题库从故事馆里取来，马上就好。</p>
    </section>

    <section v-else-if="loadError" class="board-start quiz-start" role="alert">
      <div class="start-mark quiz-start-mark" aria-hidden="true">擂</div>
      <h2>题库没加载成功</h2>
      <p>{{ loadError }}</p>
      <a class="btn-ghost" href="https://play.diuci.com/">先回游戏乐园</a>
    </section>

    <section v-else-if="phase === 'idle'" class="board-start quiz-start">
      <div class="start-mark quiz-start-mark" aria-hidden="true">擂</div>
      <h2>选个题区，直接开答</h2>
      <p>1,070 道故事馆题目。答错不扣分，答后读解析、点回原故事。</p>

      <div class="quiz-zone" role="group" aria-label="选择题区">
        <button
          v-for="z in ZONES"
          :key="z.id"
          type="button"
          class="quiz-zone-btn"
          :class="{ on: zone === z.id }"
          :aria-pressed="zone === z.id"
          :data-quiz-zone="z.id"
          @click="zone = z.id"
        >
          <b>{{ z.label }}</b>
          <span>{{ fmt(counts[z.id]) }} 题</span>
        </button>
      </div>
      <p class="quiz-zone-note">{{ currentZone.note }}</p>

      <div class="quiz-start-actions">
        <div class="quiz-cta">
          <button class="btn-main" type="button" data-quiz-start="challenge" :disabled="!bank.length" @click="begin('challenge')">开始十题挑战</button>
          <span>10 题 · 每题 20 秒 · 连对加分</span>
        </div>
        <div class="quiz-cta">
          <button class="btn-ghost" type="button" data-quiz-start="daily" :disabled="!bank.length" @click="begin('daily')">今日五题</button>
          <span>5 题 · 每天固定一组 · 不限时</span>
        </div>
      </div>

      <div class="record-box quiz-record">
        <div class="record-row"><span>十题挑战最佳</span><b>{{ best ? best + ' 分' : '—' }}</b></div>
        <div class="record-row">
          <span>今日五题 · {{ zoneLabel(zone) }}</span>
          <b v-if="dailyDone">{{ dailyDone.correct }} / {{ dailyDone.total }}</b>
          <span v-else class="quiz-unplayed">还没答</span>
        </div>
        <ul v-if="history.length" class="record-list">
          <li v-for="(h, i) in history" :key="h.at + '-' + i">
            <span>十题 · {{ zoneLabel(h.zone) }}</span>
            <b>{{ h.score }} 分</b>
            <span>答对 {{ h.correct }}/{{ h.total }}</span>
          </li>
        </ul>
      </div>
    </section>

    <template v-else-if="phase === 'playing' && current">
      <div class="hud">
        <div class="hud-cell">
          <span class="hud-k">题区</span>
          <span class="hud-v quiz-hud-zone">{{ zoneLabel(zone) }}</span>
        </div>
        <div class="hud-cell">
          <span class="hud-k">进度</span>
          <span class="hud-v">{{ idx + 1 }} / {{ total }}</span>
        </div>
        <div class="hud-cell">
          <span class="hud-k">答对</span>
          <span class="hud-v">{{ correctCount }}</span>
        </div>
        <div class="hud-cell">
          <span class="hud-k">{{ mode === 'challenge' ? '本题剩余' : '本局得分' }}</span>
          <span class="hud-v" :class="{ warn: mode === 'challenge' && remainingSec <= 5 }">
            {{ mode === 'challenge' ? remainingSec + 's' : score }}
          </span>
        </div>
        <div class="hud-cell hud-best">
          <span class="hud-k">连对</span>
          <span class="hud-v">{{ streak }}</span>
        </div>
      </div>

      <div
        v-if="mode === 'challenge'"
        class="time-bar"
        role="progressbar"
        aria-label="本题剩余时间"
        :aria-valuemin="0"
        :aria-valuemax="QUIZ_SECONDS"
        :aria-valuenow="remainingSec"
      >
        <span :class="{ warn: remainingSec <= 5 }" :style="{ width: timePct + '%' }"></span>
      </div>

      <div class="board-play">
        <div class="progress-bar" aria-hidden="true">
          <i v-for="(q, i) in rounds" :key="q.id" :class="progressClass(i)"></i>
        </div>

        <div class="prompt quiz-prompt">
          <div class="quiz-chips">
            <span class="prompt-chip">{{ zoneLabel(current.zone) }}</span>
            <span class="prompt-chip ghost">{{ current.category }}</span>
            <span v-if="current.era" class="prompt-chip ghost">{{ current.era }}</span>
          </div>
          <h3 class="prompt-q">{{ current.stem }}</h3>
          <p class="prompt-sub">{{ mode === 'challenge' ? '选一个答案，20 秒内作答；答后看解析。' : '选一个答案，答后立刻看解析与原故事。' }}</p>
        </div>

        <div class="options quiz-options" role="group" aria-label="选项">
          <button
            v-for="(opt, i) in current.options"
            :key="i"
            type="button"
            class="opt quiz-opt"
            :class="{
              correct: revealed && i === current.answerIndex,
              wrong: revealed && chosen === i && i !== current.answerIndex,
              decoy: revealed && i !== current.answerIndex && chosen !== i,
            }"
            :disabled="revealed"
            :data-quiz-option="i"
            @click="choose(i)"
          >
            <span class="opt-no">{{ LETTERS[i] }}</span>
            <span class="opt-body"><span class="opt-text">{{ opt }}</span></span>
            <span v-if="revealed && i === current.answerIndex" class="opt-mark ok" aria-hidden="true">✓</span>
            <span v-else-if="revealed && chosen === i" class="opt-mark bad" aria-hidden="true">✕</span>
          </button>
        </div>

        <div v-if="revealed" class="feedback quiz-feedback" :class="lastCorrect ? 'ok' : 'bad'" data-quiz-feedback :data-correct="lastCorrect ? '1' : '0'">
          <div class="fb-head">
            <b>{{ lastCorrect ? '答对了' : chosen === -1 ? '时间到' : '这题没答对' }}</b>
            <span v-if="lastCorrect" class="fb-streak">+{{ lastGain }} 分<template v-if="streak > 1"> · 连对 {{ streak }}</template></span>
            <span v-else class="quiz-answer-chip">正确答案 {{ LETTERS[current.answerIndex] }}</span>
          </div>
          <p v-if="!lastCorrect && chosen !== null && chosen >= 0" class="fb-right">你选了：{{ current.options[chosen] }}</p>
          <p class="fb-exp"><b>解析：</b>{{ current.explanation }}</p>
          <div class="quiz-feedback-foot">
            <a class="quiz-story-link" :href="current.sourceUrl" target="_blank" rel="noopener">{{ current.storyTitle }} <span aria-hidden="true">↗</span></a>
            <button ref="nextBtn" class="btn-main next-btn" type="button" data-quiz-next @click="next">
              {{ idx + 1 >= total ? '看成绩' : '下一题' }} <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
        <p class="sr-live" aria-live="polite">{{ liveText }}</p>
      </div>
    </template>

    <section v-else-if="phase === 'done' && result" class="board-done quiz-done" data-quiz-done>
      <span class="result-badge">{{ mode === 'challenge' ? '十题挑战' : '今日五题' }} · {{ zoneLabel(zone) }}</span>
      <p class="result-label">{{ mode === 'challenge' ? '本局得分' : '答对题数' }}</p>
      <p class="result-score" data-quiz-score :class="{ 'quiz-fraction': mode === 'daily' }">{{ mode === 'challenge' ? result.score : `${result.correct}/${result.total}` }}</p>
      <p class="result-sub">
        <template v-if="mode === 'challenge'">答对 {{ result.correct }} / {{ result.total }} 题 · 最高连对 {{ result.bestStreak }} · 用时 {{ totalTimeSec }} 秒</template>
        <template v-else>答对 {{ result.correct }} / {{ result.total }} 题 · 得分 {{ result.score }} · 用时 {{ totalTimeSec }} 秒</template>
      </p>
      <p class="quiz-verdict-title">
        <span class="quiz-verdict-badge">{{ verdict.badge }}</span>{{ verdict.title }}
        <span v-if="newBestRecord" class="result-badge quiz-best-badge">新纪录</span>
      </p>
      <p class="quiz-verdict-text">{{ verdict.text }}</p>
      <div class="result-actions">
        <button class="btn-main" type="button" @click="begin(mode)">{{ mode === 'daily' ? '再答一遍今日五题' : '再来十题' }}</button>
        <button class="btn-ghost" type="button" @click="begin(mode === 'daily' ? 'challenge' : 'daily')">{{ mode === 'daily' ? '去十题挑战' : '今日五题' }}</button>
        <button class="btn-ghost" type="button" data-quiz-home @click="backHome">换题区</button>
      </div>

      <div class="review-box quiz-review">
        <h3>本局题目回看</h3>
        <ul class="review-list">
          <li v-for="(r, i) in review" :key="r.q.id" :class="{ wrong: !r.correct }" data-quiz-review>
            <p class="rev-q"><b>{{ i + 1 }}.</b> {{ r.q.stem }}</p>
            <p class="rev-a">
              <template v-if="r.correct">
                <span class="ok">答对了：{{ r.answerText }}</span>
              </template>
              <template v-else>
                <span class="bad">{{ r.chosenText ? '你选了：' + r.chosenText : '未作答（超时）' }}</span>
                <span class="ok">正确答案：{{ r.answerText }}</span>
              </template>
            </p>
            <p class="rev-exp">{{ r.q.explanation }}</p>
            <a class="quiz-story-link" :href="r.q.sourceUrl" target="_blank" rel="noopener">{{ r.q.storyTitle }} <span aria-hidden="true">↗</span></a>
          </li>
        </ul>
      </div>
    </section>
  </section>
</template>
