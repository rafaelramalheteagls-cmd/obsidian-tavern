/**
 * True inside the Android app. Its entry marks the page before the UI loads. The phone refuses plain
 * HTTP, so local backends (Ollama, LM Studio and the like on http://) cannot be reached from it.
 */
export const phoneApp=()=>document.documentElement.dataset.platform==='android'
