<script setup lang="ts">
import { useProp } from '@inertiajs/vue3'

/**
 * The Masquerade context token this page was rendered with, for a form that writes through the
 * effective guard. Masquerade refuses that write without a token (428) or with one from another
 * mode (409); the page is reloaded rather than the old write replayed with a newer token.
 */
const { value: masquerade } = useProp<{ contextToken: string }>('masquerade')
</script>

<template>
  <input
    v-if="masquerade"
    type="hidden"
    name="_masqueradeContext"
    :value="masquerade.contextToken"
  />
</template>
