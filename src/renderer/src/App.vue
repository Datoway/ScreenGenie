<script setup lang="ts">
import { ref, onMounted, onUnmounted } from "vue";
import Dashboard from "./components/Dashboard.vue";
import Overlay from "./components/Overlay.vue";

const currentRoute = ref(window.location.hash);

const updateRoute = (): void => {
  currentRoute.value = window.location.hash;
};

onMounted(() => {
  window.addEventListener("hashchange", updateRoute);
});

onUnmounted(() => {
  window.removeEventListener("hashchange", updateRoute);
});
</script>

<template>
  <Overlay v-if="currentRoute.includes('overlay')" />
  <Dashboard v-else />
</template>

<style>
/* Global reset and base styling */
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  user-select: none;
}
html,
body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background-color: transparent;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
}
</style>
