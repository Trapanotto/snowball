export const $ = id => document.getElementById(id)
const de = document.documentElement.lang === 'de'
let last, timer
export function display(mode) {
  document.documentElement.dataset.m = mode
  const touch = matchMedia('(pointer:coarse)').matches
  const press = touch ? (de ? 'Tippen' : 'Tap') : (de ? 'Klick oder Leertaste' : 'Click or space')
  $('action').textContent = mode === 'title' ? press + (de ? ' zum Werfen' : ' to throw')
    : mode === 'pause' ? (de ? 'Weiter' : 'Resume') : (de ? 'Noch einmal' : 'Play again')
  $('hint').textContent = mode !== 'title' ? press : touch ? (de ? 'Ziehen zum Lenken · Tippen zum Springen' : 'Drag to steer · Tap to jump')
    : (de ? 'Maus oder Pfeile zum Lenken · Leertaste zum Springen' : 'Mouse or arrows to steer · Space to jump')
  if (mode !== 'play') $('toast').textContent = ''
}
export function notify(message, seconds = 1.6) {
  if (last === message && $('toast').textContent) return
  $('toast').textContent = last = message
  clearTimeout(timer)
  timer = setTimeout(() => $('toast').textContent = '', seconds * 1000)
}
export function results(m,best,record,r,people,air) {
  const fmt = n => Math.floor(n).toLocaleString()
  $('t1').textContent = fmt(m) + ' m'
  $('t2').textContent = record ? (de ? 'Neuer Rekord' : 'New record') : (de ? 'Rekord ' : 'Best ') + fmt(best) + ' m'
  $('t3').textContent = 'Ø ' + Math.round(r*200) + ' cm · ' + people + (de ? ' umgekugelt · ' : ' hits · ') + air.toFixed(1) + (de ? ' s Flug' : ' s airtime')
  display('over')
}
