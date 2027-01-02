// Distances are independent of the graphics tier and the camera's draw distance.
const opening = ['groomer','park','blau','wald','schanze','huette','see','scheune']
export function plan(lap) {
  const ids = [...opening]
  if (lap) {
    ids.splice(5,2,'lake')
    for(let i=ids.length-1;i>0;i--) {
      const j = Math.floor(Math.random()*(i+1))
      ;[ids[i],ids[j]]=[ids[j],ids[i]]
    }
    ids.splice(ids.indexOf('lake'),1,'huette','see')
    ids.unshift('piste')
  }
  return ids.map(name => ({
    name, id:({groomer:'piste',blau:'piste',huette:'dorf',scheune:'dorf',schanze:'gipfel'})[name] || name,
    length: (name==='schanze'?70:name==='huette'?65:100) + Math.min(3,lap)*30
  }))
}
export function difficulty(lap) {
  return 1-Math.exp(-.43*lap)
}
