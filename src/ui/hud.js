// Almost nothing on screen: distance, size, a few words when something happened.
const de = (navigator.language || 'de').toLowerCase().startsWith('de'); const T = de ? { rule: 'Frischer Schnee macht dich groß, Treffer machen dich klein. Zu klein ist das Ende.', deep: 'Tiefer Schnee: hier wächst du', smash: 'Groß genug: jetzt gibt nach, was im Weg steht', hard: 'Die Piste ist jetzt hart gefroren: Nur Tiefschnee macht dich noch groß', prize: (cm, m) => `${cm} cm groß: +${m} m`, play: 'Leertaste, Klick oder Tippen zum Werfen', keys: 'Maus, Finger, A / D oder Pfeile: lenken &nbsp;·&nbsp; Leertaste: hüpfen &nbsp;·&nbsp; P: Pause &nbsp;·&nbsp; M: Ton', mute: 'Ton aus', sound: 'Ton an', load: 'Der Berg wird verschneit', best: 'Bestweite', again: 'Nochmal? Leertaste oder Tippen', over: 'Zerbröselt', m: 'm', cm: 'cm', big: 'Größter Schneeball', people: 'Umgekugelt', air: 'Längster Flug', lap: 'Runde', pause: 'Pause · weiter mit Leertaste oder Tippen', gpu: 'Dieses Spiel braucht WebGPU. Bitte einen aktuellen Chrome, Edge oder Safari verwenden.', lost: 'Die Grafik wurde unterbrochen. Bitte die Seite neu laden.', fail: 'Das Spiel konnte nicht geladen werden. Bitte die Seite neu laden.' } : { rule: 'Fresh snow makes you big, hits make you small. Too small is the end.', deep: 'Deep snow: this is where you grow', smash: 'Big enough: now things give way', hard: 'The run is frozen hard now: only deep snow makes you grow', prize: (cm, m) => `${cm} cm across: +${m} m`, play: 'Space, click or tap to throw', keys: 'Mouse, finger, A / D or arrows: steer &nbsp;·&nbsp; Space: hop &nbsp;·&nbsp; P: pause &nbsp;·&nbsp; M: sound', mute: 'Sound off', sound: 'Sound on', load: 'Snow is falling on the mountain', best: 'Best', again: 'Again? Press space or tap', over: 'Crumbled', m: 'm', cm: 'cm', big: 'Biggest snowball', people: 'Bowled over', air: 'Longest flight', lap: 'Lap', pause: 'Paused · press space or tap to go on', gpu: 'This game needs WebGPU. Please use a current Chrome, Edge or Safari.', lost: 'The graphics were interrupted. Please reload the page.', fail: 'The game could not be loaded. Please reload the page.' };
export const text = T; const nf = new Intl.NumberFormat(de ? 'de-DE' : 'en-US'); const nf1 = new Intl.NumberFormat(de ? 'de-DE' : 'en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
import { $, display, notify, results } from './display.js'
export class Hud {
  veil(on) { $('veil').classList.toggle('on',on) }
  warm(on) { if (!on) document.documentElement.classList.add('on') }
  progress(k) { $('action').style.setProperty('--progress',Math.round(k*100)+'%') }
  title(on,ready=true) { if (!on) display('play'); else if (ready) display('title') }
  run(on) { if(on) display('play') }
  set(m,r,max,min,weak) {
    const n = Math.floor(m)
    if(this.last !== n) $('d').textContent = nf.format(this.last=n)
    const width = Math.max(.03,Math.min(1,(r-min)/(max-min))).toFixed(3)
    if(this.width !== width) $('s').style.transform = 'scaleX('+(this.width=width)+')'
    document.documentElement.classList.toggle('low',!!weak)
  }
  lost(loss) { if(loss>.02) notify('−'+Math.round(loss*200)+' cm',.7) }
  say(t,sec) { notify(t,sec) }
  update() {}
  end(on,o) { if(on && this.result!==o) { this.result=o; results(o.m,o.bestM,o.best,o.maxR,o.people,o.air) } }
  pause(on) {
    $('t1').textContent = de ? 'Pause' : 'Paused'
    $('t2').textContent = $('d').textContent+' m'
    $('t3').textContent = ''
    display(on?'pause':'play')
  }
}
