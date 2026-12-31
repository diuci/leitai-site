<script setup lang="ts">
import SiteHeader from '../vendor/diuci-core/components/SiteHeader.vue'
import SiteFooter from '../vendor/diuci-core/components/SiteFooter.vue'
import MobileTabBar from '../vendor/diuci-core/components/MobileTabBar.vue'
import QuizGame from './games/QuizGame.vue'
import manifest from './data/manifest.json'

const counts = manifest.counts
const fmt = (n: number) => Number(n || 0).toLocaleString('en-US')
</script>

<template>
  <div class="lt-shell">
    <SiteHeader
      current-site="play"
      brand-href="https://leitai.diuci.com/"
      brand-seal="擂"
      brand-name="知识擂台"
      brand-sub="故事馆题库"
    />
    <main id="main-content" tabindex="-1" class="dc-page-in lt-main">
      <div class="dc-container lt-wrap">
        <header class="lt-head">
          <div class="lt-title">
            <span class="lt-seal" aria-hidden="true">擂</span>
            <div>
              <h1>知识擂台</h1>
              <p>从故事馆的中国历史与传统文化里抽题。每日五题固定一组，十题挑战限时连对加分；答错不扣分，答后读解析、点回原故事。</p>
            </div>
          </div>
          <dl class="lt-stats" aria-label="题库数量">
            <div><dt>总题数</dt><dd>{{ fmt(counts.quiz) }}</dd></div>
            <div><dt>历史长河</dt><dd>{{ fmt(manifest.quizZones.mainline) }}</dd></div>
            <div><dt>传统文化</dt><dd>{{ fmt(manifest.quizZones.traditional) }}</dd></div>
          </dl>
        </header>

        <QuizGame />

        <footer class="lt-foot">
          <p>题目来自 <a href="https://ciju.diuci.com/gushi/">积累馆 · 故事馆</a>；不用注册，成绩只保存在这台设备。</p>
          <nav aria-label="相关站点">
            <a href="https://ciju.diuci.com/gushi/">读原故事</a>
            <a href="https://play.diuci.com/">游戏乐园</a>
            <a href="https://moon.diuci.com/">遗失月冕</a>
            <a href="https://diuci.com/wan/">全部游戏</a>
          </nav>
        </footer>
      </div>
    </main>
    <SiteFooter />
    <MobileTabBar current-site="play" />
  </div>
</template>
