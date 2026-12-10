<template>
  <div ref="editor" class="code-editor hljs language-markdown"></div>
</template>

<script>
import { CodeJar } from 'codejar'
import hljs from 'highlight.js/lib/core'
import markdown from 'highlight.js/lib/languages/markdown'
import 'highlight.js/styles/agate.css'

hljs.registerLanguage('markdown', markdown)

const highlight = (el) => {
  el.innerHTML = hljs.highlight(el.textContent || '', { language: 'markdown' }).value
}

export default {
  props: {
    modelValue: { type: String, default: '' },
    spellcheck: { type: Boolean, default: true }
  },
  emits: ['update:modelValue'],
  watch: {
    modelValue(value) {
      if (this.jar && value !== this.jar.toString()) {
        this.jar.updateCode(value, false)
      }
    },
    spellcheck(value) {
      this.jar?.updateOptions({ spellcheck: value })
    }
  },
  mounted() {
    this.jar = CodeJar(this.$refs.editor, highlight, {
      tab: '  ',
      history: true,
      autoclose: { open: `([{"`, close: `)]}"` },
      preserveIdent: true,
      spellcheck: this.spellcheck
    })
    this.jar.updateCode(this.modelValue, false)
    this.jar.onUpdate((code) => {
      this.$emit('update:modelValue', code)
    })
  },
  beforeUnmount() {
    this.jar?.destroy()
  }
}
</script>

<style scoped>
.code-editor {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  padding: 4px;
  overflow: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 16px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
  outline: none;
  border-radius: 10px;
}
</style>
