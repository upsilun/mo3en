import './winter.css'
import snowflake from 'lucide/icons/snowflake.svg?raw'
import { readLocal } from './storage.js'

export function installSnow() {
  const button=document.querySelector('.snow-toggle')
  const canvas=document.createElement('canvas')
  canvas.className='snow-layer'
  canvas.setAttribute('aria-hidden','true')
  const ctx=canvas.getContext('2d')
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const key='mo3en.snow'
  let enabled=readLocal(key,false)===true
  let city=readLocal('mo3en.location',{})
  let particles=[],frame,last=0,elapsed=0
  button.innerHTML=snowflake
  function available() {
    const month=Number(new Intl.DateTimeFormat('en',{month:'numeric',timeZone:city.timeZone}).format(new Date()))
    return (city.latitude<0 ? [6,7,8] : [12,1,2]).includes(month)
  }
  function resize() {
    canvas.width=innerWidth
    canvas.height=innerHeight
    particles=Array.from({length:Math.min(155,Math.max(48,innerWidth*innerHeight/10500))},()=>{
      const z=Math.random()
      return { x:Math.random()*innerWidth, y:Math.random()*innerHeight, speed:9+z*z*29,
        size:.75+z*z*3.6, offset:Math.random()*6.28, alpha:.38+.45*z }
    })
  }
  function flake(size) {
    ctx.beginPath()
    for (let i=0;i<6;i++) {
      ctx.moveTo(0,0); ctx.lineTo(0,size)
      ctx.moveTo(-size*.28,size*.8); ctx.lineTo(0,size*.55); ctx.lineTo(size*.28,size*.8)
      ctx.rotate(Math.PI/3)
    }
    ctx.stroke()
  }
  function draw(now) {
    if (now-last<40 && !reduced.matches) {frame=requestAnimationFrame(draw);return}
    const dt=Math.min((now-last)/1000,.12)
    last=now
    elapsed+=dt
    const light=document.documentElement.dataset.theme!=='dark'
    ctx.clearRect(0,0,canvas.width,canvas.height)
    ctx.fillStyle=ctx.strokeStyle=light?'#8eabce':'#f0f7ff'
    const gust=Math.sin(elapsed*.42)*12+Math.cos(elapsed*.19)*8
    for (const p of particles) {
      p.y+=p.speed*dt
      p.x+=dt*(gust+p.size*3*Math.sin(elapsed*.74+p.offset))
      if (p.y>canvas.height+9) p.y=-9
      if (p.x>canvas.width+10) p.x=-9
      if (p.x< -10) p.x=canvas.width+9
      ctx.globalAlpha=p.alpha*(.66+.23*Math.sin(p.offset+elapsed))
      ctx.save()
      ctx.translate(p.x,p.y)
      if(p.size>3.25) {
        ctx.rotate(p.offset+elapsed*.29)
        flake(p.size*1.55)
      } else {
        ctx.beginPath();ctx.arc(0,0,p.size*.72,0,2*Math.PI);ctx.fill()
      }
      ctx.restore()
    }
    if(!reduced.matches) frame=requestAnimationFrame(draw)
  }
  function render() {
    cancelAnimationFrame(frame)
    button.hidden=!available()
    button.setAttribute('aria-pressed',String(enabled))
    button.title=enabled?'إيقاف الثلج':'تشغيل الثلج'
    button.setAttribute('aria-label',button.title)
    if(!enabled||button.hidden||document.hidden){canvas.remove();return}
    if(!canvas.isConnected) document.body.append(canvas)
    resize()
    draw(performance.now())
  }
  function set(value) {
    enabled=value
    render()
    try { localStorage.setItem(key,JSON.stringify(enabled)) } catch { /* session only */ }
  }
  button.addEventListener('click',()=>set(!enabled))
  window.addEventListener('storage',event=>{
    if(event.key===key){enabled=readLocal(key,false)===true;render()}
  })
  window.addEventListener('resize',()=>{if(canvas.isConnected)render()})
  document.addEventListener('visibilitychange',render)
  reduced.addEventListener('change',render)
  setInterval(()=>{if(button.hidden===available()) render()},3600000)
  render()
  return {active:()=>enabled,available,set,setCity(value){
    if(city.latitude!==value.latitude||city.timeZone!==value.timeZone){city=value;render()}
  }}
}
