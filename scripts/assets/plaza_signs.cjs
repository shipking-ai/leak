// hand-set shop fronts: 2 columns x 8 rows of 1024 x 128, open-licence typefaces
const {chromium}=require('playwright'),fs=require('fs'),path=require('path');const F=__dirname+'/fonts/node_modules/@fontsource/';
const font=(p,w)=>{const d=F+p+'/files/';const f=fs.readdirSync(d).find(x=>x===`${p}-latin-${w}-normal.woff2`);return `@font-face{font-family:'${p}';src:url(data:font/woff2;base64,${fs.readFileSync(d+f).toString('base64')})}`};
const S=[ // text, small text, font, weight, size, ink, board, extra css
['Mabel’s','bakery & coffee','lobster',400,86,'#f3e3c3','#5a1f22',''],
['Dex Noodle Bar','open late','righteous',400,72,'#ffd58a','#1a1512',''],
['CORNER POCKET','pool · snooker · cold beer','bebas-neue',400,92,'#e8dfc8','#173a2c','letter-spacing:.06em'],
['IRONHOUSE','boxing & weights since 1974','anton',400,80,'#15120f','#d9b23a','letter-spacing:.03em'],
['Hotel Meridian','rooms','limelight',400,76,'#f0d9a2','#20242f',''],
['Halloway & Daughter','furniture, bought and sold','playfair-display',400,64,'#ece2cc','#2c3b34',''],
['OKAFOR & SONS','joiners','rye',400,64,'#2a1a10','#b98f57',''],
['REGENT','picture house','monoton',400,74,'#ffb070','#2a0d10','letter-spacing:.12em'],
['Blue Door Studio','','josefin-sans',400,74,'#dfe9ef','#24435e',''],
['The Low Lantern','ales, stout, no television','yeseva-one',400,68,'#e2b869','#1b1a17',''],
['Vera’s Dance Hall','','abril-fatface',400,76,'#f6e6dc','#8c2f3a',''],
['PRINTS & FRAMES','','staatliches',400,88,'#1d1a17','#d8d0bd','letter-spacing:.04em'],
['The Long Room','','cinzel',400,70,'#d9c9a4','#39241a',''],
['Second Cup','tea, toast, newspapers','pacifico',400,66,'#22302a','#cfd6c4',''],
['MARROW ST GRILL','','alfa-slab-one',400,66,'#f0e4d0','#a13a1e',''],
['Alvarez','tailoring & repairs','oswald',400,76,'#e9e4d8','#4a4640','text-transform:uppercase;letter-spacing:.14em']];
(async()=>{const b=await chromium.launch(),p=await b.newPage({viewport:{width:2048,height:1024}});const tex='data:image/jpeg;base64,'+fs.readFileSync(__dirname+'/ph/tx/grey_plaster_02.jpg').toString('base64');
await p.setContent(`<style>${[...new Set(S.map(s=>s[2]+'|'+s[3]))].map(k=>font(...k.split('|'))).join('')}${font('oswald',400)}*{margin:0;box-sizing:border-box}body{width:2048px;display:grid;grid-template-columns:1024px 1024px;grid-auto-rows:128px}
.s{display:flex;align-items:center;gap:34px;padding:0 46px;position:relative;overflow:hidden;white-space:nowrap}.s.c{justify-content:center}.s.r{justify-content:space-between}.s i{position:absolute;inset:9px;border:3px solid currentColor;opacity:.4}.s small{font:400 27px oswald;letter-spacing:.05em;opacity:.85}
.s:after{content:'';position:absolute;inset:0;background:url(${tex}) 0 0/700px;mix-blend-mode:multiply;opacity:.75;background-position:var(--o) 40px}.s:before{content:'';position:absolute;inset:0;background:linear-gradient(#fff2,#0000 30%,#0005);z-index:2}</style>`+S.map(([t,q,f,w,z,c,bg,x],i)=>`<div class="s ${['c','r',''][i%3]}" style="--o:${i*97}px;color:${c};background:${bg}">${i%4===1||i%5===0?'<i></i>':''}<b style="font:${w} ${z}px '${f}';${x}">${t}</b>${q?`<small>${q}</small>`:''}</div>`).join(''));
await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:__dirname+'/signs.png'});await b.close()})();
