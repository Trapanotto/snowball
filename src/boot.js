const params = new URLSearchParams(location.search)
const root = document.documentElement
const de = /^de/i.test(navigator.language)
root.lang = de ? 'de' : 'en'
const quality = params.get('q')
const light = /^[0-3]$/.test(quality)
const renderer = document.getElementById('renderer')
const slow = navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType || '')
function powerful() {
  if (slow || matchMedia('(pointer:coarse)').matches) return false
  const gl = document.createElement('canvas').getContext('webgl2')
  const ext = gl?.getExtension('WEBGL_debug_renderer_info')
  const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ''
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  return /Apple M[2-9]|Apple M1 (Pro|Max|Ultra)|RTX|Radeon.*RX [6-9]\d{3}|Arc.*A7/i.test(name)
}
let saved
try { saved = localStorage.getItem('snowball.graphics') } catch {}
const ultra = !light && quality !== 'fast' && navigator.gpu && (quality === 'ultra' || params.has('freeze') || params.has('scenes') ||
  (saved ? saved === 'ultra' : powerful()))
function switchTo(mode, remember) {
  let persisted = false
  if (remember) try {
    localStorage.setItem('snowball.graphics',mode)
    persisted = localStorage.getItem('snowball.graphics') === mode
  } catch {}
  const url = new URL(location.href)
  for (const k of ['freeze','scenes','q']) url.searchParams.delete(k)
  if (!persisted) url.searchParams.set('q',mode)
  if (url.href === location.href) location.reload(); else location.replace(url)
}
root.dataset.engine = ultra ? 'ultra' : 'fast'
renderer.hidden = !navigator.gpu
renderer.textContent = ultra ? (de ? 'Schnellstart' : 'Fast start') : 'Ultra HD'
renderer.onclick = () => switchTo(ultra ? 'fast' : 'ultra', true)
window.quickStart = () => switchTo('fast',false)
document.querySelector('#t2').textContent = de ? 'Lädt …' : 'Loading …'
if (ultra) {
  const timer = setTimeout(() => { if (!window.__ready) window.quickStart() }, 24000)
  window.addEventListener('snow-ready', () => clearTimeout(timer), {once:true})
  import('./main.js').catch(window.quickStart)
} else import('./fast/main.js').catch(err => {
  console.error(err)
  document.querySelector('#t2').textContent = de ? 'Bitte neu laden' : 'Please reload'
})
