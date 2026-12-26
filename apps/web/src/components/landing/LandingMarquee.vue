<script setup lang="ts">
const ITEMS = [
  '校园同频',
  '觅见搭子',
  '扭一颗缘分蛋',
  '互关才聊',
  '每日打卡',
  '把日常攒成成就',
  '学号白名单',
] as const;
</script>

<template>
  <div class="lp-marquee-band" aria-hidden="true">
    <div class="lp-marquee">
      <div class="lp-marquee__track">
        <div v-for="copy in 2" :key="copy" class="lp-marquee__group">
          <template v-for="(item, index) in ITEMS" :key="copy + '-' + item">
            <span class="lp-marquee__item" :class="'lp-marquee__item--' + (index % 4)">{{ item }}</span>
            <span class="lp-marquee__star">✦</span>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>
