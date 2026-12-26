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

/**
 * 无缝轮播：每组 4 轮内容 + 轨道 2 组，共 8 轮。
 * 每次动画只位移 1 轮（轨道 -12.5%），周期 40s ≈ 21.6px/s（旧版 34s/轮 ≈ 25.4px/s，略降速）。
 * 轨道总宽 ≈ 8 × 865px ≈ 6920px，1920 / 2560 / 4K 宽度下均不会在尾部露白；任意时刻内容周期对齐，循环无缝。
 */
const REPEATS = 4;
const SEQUENCE = Array.from({ length: REPEATS }, () => ITEMS).flat();
</script>

<template>
  <div class="lp-marquee-band" aria-hidden="true" data-lp-marquee>
    <div class="lp-marquee">
      <div class="lp-marquee__track">
        <div v-for="copy in 2" :key="copy" class="lp-marquee__group">
          <template v-for="(item, index) in SEQUENCE" :key="copy + '-' + index">
            <span
              class="lp-marquee__item"
              :class="'lp-marquee__item--' + ((index % ITEMS.length) % 4)"
            >{{ item }}</span>
            <span class="lp-marquee__star" aria-hidden="true">✦</span>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>
