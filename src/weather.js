// A seamless cloud texture is built just once per weather change.
function clouds(night) {
  const canvas=document.createElement('canvas')
  canvas.width=320
  canvas.height=100
  const ctx=canvas.getContext('2d')
  const pixels=ctx.createImageData(320,100)
  const field=new Float32Array(32000)
  for(let level=0;level<6;level++) {
    const width=5<<level, height=3<<level
    const noise=Array.from({length:width*(height+1)},()=>Math.random()-.5)
    function sample(x,y){return noise[(x%width)+y*width]}
    for(let y=0;y<100;y++) for(let x=0;x<320;x++){
      const u=x/320*width,v=y/100*height,a=Math.floor(u),b=Math.floor(v)
      const f=u-a,g=v-b
      field[y*320+x]+=((sample(a,b)*(1-f)+sample(a+1,b)*f)*(1-g)+
        (sample(a,b+1)*(1-f)+sample(a+1,b+1)*f)*g)*Math.pow(.56,level)
    }
  }
  field.forEach((value,i)=>{
    const y=Math.floor(i/320)
    const tone=(night?110:221)-y*.63+value*43
    const alpha=Math.max(0,.67+value*1.3-y/122)
    pixels.data.set([tone-10,tone,tone+17,alpha*255],i*4)
  })
  ctx.putImageData(pixels,0,0)
  return canvas.toDataURL()
}
export function paintWeather(clock,weather,phase) {
  const rain=weather && ['cloud-rain','cloud-lightning'].includes(weather.icon)
  const cover=weather ? Math.max(weather.cover,rain?75:0) : 0
  const key=cover<18?'clear':[cover,rain,phase].join('-')
  if(clock.dataset.weather===key) return
  clock.dataset.weather=key
  clock.querySelector('.weather-art')?.remove()
  if(cover<18) return
  const layer=document.createElement('div')
  layer.className='weather-art'
  layer.setAttribute('aria-hidden','true')
  layer.style.setProperty('--cloud',`url("${clouds(['night','dawn'].includes(phase))}")`)
  layer.style.setProperty('--cover',String(cover/135))
  if(rain) {
    layer.classList.add('raining')
    for(let i=0;i<(weather.precipitation>1?64:36);i++) {
      const d=document.createElement('i')
      d.style.left=Math.random()*110+'%'
      d.style.animationDelay=-Math.random()*1.6+'s'
      d.style.animationDuration=(.75+Math.random()*.75)+'s'
      d.style.opacity=.22+Math.random()*.5
      layer.append(d)
    }
  }
  clock.prepend(layer)
}
