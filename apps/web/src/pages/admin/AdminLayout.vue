<script setup lang="ts">
import { NConfigProvider, NDialogProvider, NMessageProvider } from 'naive-ui';
import { adminThemeOverrides } from '@/components/admin/adminTheme';
import AdminShell from '@/components/admin/AdminShell.vue';

/**
 * 管理后台独立布局：
 * n-config-provider（品牌主题）→ n-message-provider（操作提示）→ n-dialog-provider（Naive 弹窗）
 * → AdminShell（侧栏 / 顶部管理员 / 退出）→ router-view（概览 / 学校与白名单 / 用户 / 举报）。
 * 不挂载用户侧 AppShell，也不依赖用户会话。
 */
</script>

<template>
  <NConfigProvider :theme-overrides="adminThemeOverrides">
    <NMessageProvider placement="top" :max="3" :duration="3200" :closable="true">
      <NDialogProvider>
        <AdminShell>
          <RouterView />
        </AdminShell>
      </NDialogProvider>
    </NMessageProvider>
  </NConfigProvider>
</template>
