import test from 'node:test'
import assert from 'node:assert/strict'
import {Game,R0} from '../src/fast/game.js'
import {plan,difficulty} from '../src/fast/route.js'
import {planLap} from '../src/world/director.js'
globalThis.innerHeight=844
globalThis.innerWidth=390
function createGame() {
  const g=new Game({t:0,trailRow(){}},{hit(){},update(){}},{lap(){},over(){},buzz(){}})
  g.begin()
  return g
}
test('Opening and later laps include jump, lake and barn',()=>{
  for(let i=0;i<15;i++){
    const route=plan(i).map(x=>x.name)
    for(const key of ['wald','groomer','park','huette','see','schanze','scheune']) assert(route.includes(key))
    assert.equal(route.indexOf('huette')+1,route.indexOf('see'))
    assert(difficulty(i+1)>difficulty(i))
    const ultra=planLap(i,7)
    assert.equal(ultra[0].name,'start')
    assert.equal(ultra.at(-1).name,'finale')
  }
})
test('Collision protection and game over, then restart',()=>{
  const g=createGame()
  const rock=g.w.put('rock',0,0)
  g.b.inv=0
  g.touch(rock)
  assert(!g.b.dead)
  g.b.s=200
  g.b.inv=0
  g.touch(rock)
  assert(g.b.dead)
  g.begin()
  assert.equal(g.b.r,R0)
  assert.equal(g.dist,0)
  assert.equal(g.w.lap,0)
})
test('Simulated runs reach the snowman, receive the bonus and continue',t=>{
  for(let i of [1,2,4,5]){
    let seed=i
    t.mock.method(Math,'random',()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296))
    const g=createGame()
    g.auto=i%3
    for(let j=0;j<3000 && !g.b.dead;j++) {
      g.update(1/30)
      assert(Number.isFinite(g.b.x+g.b.y+g.b.s+g.b.r))
    }
    assert(g.w.lap>=1 && g.bonus>0 && g.dist>1000)
    t.mock.restoreAll()
  }
})
test('The hut has a rideable deck and breakable tables, followed by a barn',()=>{
  const g=createGame()
  g.w.fill(880)
  const deck=g.w.ents.find(e=>e.k==='terrace')
  const table=g.w.ents.find(e=>e.k==='table')
  const barn=g.w.ents.find(e=>e.k==='barn')
  assert(deck.s<table.s && table.s<barn.s && barn.s<g.w.goal.s)
  g.near=[deck]
  g.floor(deck.x,deck.s)
  assert(g.wood)
  g.floor(deck.x-6,deck.s)
  assert(!g.wood)
  g.b.r=1
  g.touch(table)
  assert.equal(table.mode,1)
})
