// Noise bands, short resonances and a wind recording. No audio work on the loading path.
const limit = x => Math.min(1, Math.max(0, x))
const effects = {
  // filter frequency, duration, resonance, gain
  land:[390,.23,86,.8], thud:[260,.3,72,1], body:[600,.2,120,.68],
  wood:[1550,.19,290,.7], crack:[3200,.17,165,.82], glass:[6800,.34,2450,.42],
  metal:[3100,.43,830,.55], ice:[4500,.21,1900,.46], skate:[5400,.29,0,.35],
  throw_:[1000,.32,0,.68], whoosh:[630,.48,0,.65], launch:[1280,.6,98,.87],
  catch:[550,.14,125,.7], end:[750,.62,110,.98], crumb:[2400,.12,0,.49],
  roar:[295,.92,58,.85], shout:[890,.35,360,.31], cheer:[1540,.74,0,.46],
  gate:[3800,.26,1320,.33], best:[3200,.7,1760,.4], puff:[1800,.17,0,.45]
}
export class Audio {
  constructor() {
    this.on = true
    try { this.on = localStorage.getItem('snowball.mute') !== '1' } catch {}
    this.mute(!this.on)
    this.next = new Map()
  }
  start(offline) {
    if (this.ac) { if(this.ac.state==='suspended'&&!this.offline) this.ac.resume(); return }
    const Context = window.AudioContext || window.webkitAudioContext
    if (!offline && !Context) return
    const c = this.ac = offline || new Context()
    this.offline = !!offline
    this.master = c.createGain()
    this.master.gain.value = this.on ? .78 : 0
    this.master.connect(c.createDynamicsCompressor()).connect(c.destination)
    const noise = this.noise = c.createBuffer(1,c.sampleRate*2,c.sampleRate)
    const data = noise.getChannelData(0)
    for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1
    this.roll = this.layer(noise,380)
    this.grit = this.layer(noise,2600)
    this.motor = this.layer(noise,95)
    if(!offline) fetch('./wind.m4a').then(r=>r.arrayBuffer()).then(b=>c.decodeAudioData(b))
      .then(b=>{this.wind=this.layer(b,12000,'lowpass')}).catch(()=>{this.wind=this.layer(noise,460,'lowpass')})
  }
  layer(buffer,freq,type='bandpass') {
    const c=this.ac, src=c.createBufferSource(), filter=c.createBiquadFilter(), gain=c.createGain()
    src.buffer=buffer; src.loop=true
    filter.type=type; filter.frequency.value=freq; gain.gain.value=0
    src.connect(filter).connect(gain).connect(this.master)
    src.start(0,Math.random())
    return {level:gain.gain, hz:filter.frequency}
  }
  mute(m) {
    this.muted=m; this.on=!m
    document.getElementById('snd')?.setAttribute('aria-pressed',String(!m))
    if(this.ac) this.master.gain.setTargetAtTime(m?0:.78,this.ac.currentTime,.025)
    try { localStorage.setItem('snowball.mute',m?'1':'0') } catch {}
  }
  hold(b) { if(this.ac&&!this.offline) b?this.ac.suspend():this.ac.resume() }
  update(dt,st) {
    if(!this.ac||this.muted) return
    const t=this.ac.currentTime, v=limit(st.speed/24), g=st.grounded?v:0, ice=st.kind==='ice'
    const set=(p,x)=>p.setTargetAtTime(x,t,.075)
    if(this.wind) set(this.wind.level,st.inside?.018:.048+.14*v)
    set(this.roll.hz,(st.kind==='wood'?155:265)+360*v-70*Math.min(1,st.r))
    set(this.roll.level,g*(ice?.13:.54)*(1+.17*Math.sin(t*27)))
    set(this.grit.hz,ice?4950:1850+950*v)
    set(this.grit.level,g*(ice?.12:.044+.07*Math.abs(st.steer||0))*(.5+Math.random()))
    set(this.motor.level,st.groomer?.d<40?.86*(1-st.groomer.d/40):0)
  }
  hit(kind,k=.6,pan=0) {
    const c=this.ac
    if(!c||this.muted) return
    const t=c.currentTime
    if(t<this.next.get(kind)) return
    this.next.set(kind,t+(kind==='puff'?.11:.055))
    const [hz,len,tone,volume]=effects[kind]||effects.puff
    const amp=limit(k)*volume, src=c.createBufferSource(), band=c.createBiquadFilter(), env=c.createGain()
    const pos=c.createStereoPanner()
    pos.pan.value=Math.max(-1,Math.min(1,pan)); pos.connect(this.master)
    const swell=['whoosh','throw_','cheer','roar'].includes(kind)
    src.buffer=this.noise; band.type='bandpass'; band.frequency.value=hz*(.9+.2*Math.random())
    band.frequency.exponentialRampToValueAtTime(hz*.35,t+len)
    env.gain.setValueAtTime(0,t)
    env.gain.linearRampToValueAtTime(amp,t+(swell?len*.37:.006))
    env.gain.exponentialRampToValueAtTime(.0001,t+len)
    src.connect(band).connect(env).connect(pos)
    src.start(t,Math.random()); src.stop(t+len)
    if(!tone) return
    const osc=c.createOscillator(), ring=c.createGain()
    osc.frequency.value=tone
    osc.frequency.exponentialRampToValueAtTime(tone*(tone>600?.98:.42),t+len)
    ring.gain.setValueAtTime(0,t); ring.gain.linearRampToValueAtTime(amp*(tone>600?.17:.38),t+.006)
    ring.gain.exponentialRampToValueAtTime(.0001,t+len)
    osc.connect(ring).connect(pos); osc.start(t); osc.stop(t+len)
  }
}
