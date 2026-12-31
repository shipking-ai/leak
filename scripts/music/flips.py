"""Thirteen beats cut from loops and stems that other producers released as CC0 (ids below, names in CREDITS.md):
picked, chopped, retuned, arranged and mastered here, most with an 808 line of our own.
  LOOPS=<folder of freesound mp3s named by id>, plus everything make_beats.py needs
  python3 scripts/music/flips.py <out dir> [track ...]"""
import sys,os,numpy as np
from make_beats import *
import make_beats as mb
from pedalboard import time_stretch, Limiter, Clipping
def raw(i):
    with AudioFile(f"{os.environ['LOOPS']}/{i}.mp3") as f: x=f.read(f.frames); r=f.samplerate
    x=np.vstack([x[0],x[-1]]).astype(float); return speed(x,r/SR) if r!=SR else x
def loop(s,i,bpm,bars,start=0,semi=0,off=.027):
    """A producer's loop at this song's tempo and pitch, as exactly `bars` bars."""
    x=raw(i); a=n_(off+start*240/bpm); w=int(bars*240/bpm*SR)+n_(.3); x=x[:,a:a+w]
    if abs(s.bpm-bpm)>.01 or semi: x=np.asarray(time_stretch(x.astype(np.float32),SR,s.bpm/bpm,semi),float)
    m=n_(bars*s.bar); y=np.zeros((2,m)); c=x[:,:m]; y[:,:c.shape[1]]=c; q=n_(.003); y[:,:q]*=np.linspace(0,1,q); y[:,-q:]*=np.linspace(1,0,q); return y/np.percentile(np.abs(y),99.9)
def retune(d,semi):
    """Move only the 808 inside a drum loop to a note that fits the song."""
    lo=filt(d,'low',170,4); hi=d-lo; t=np.asarray(time_stretch(np.concatenate([lo,lo[:,:n_(.5)]],1).astype(np.float32),SR,1,semi),float)[:,:d.shape[1]]; return hi+np.pad(t,((0,0),(0,d.shape[1]-t.shape[1])))
def nolow(s,x,*spans):
    """No bass in the intro and the break, so the drop has something to drop."""
    return x-s.mute(filt(x,'low',190),*[(a,b) for a,b in zip([0]+[e for _,e in spans],[b for b,_ in spans]+[s.bars])  if b>a])
def pump(x,d,a=.75):
    """Melody and bass get out of the way of the loop's own kick."""
    e=np.abs(filt(d.mean(0),'low',130)); e=filt(np.maximum.accumulate(e[None],1)[0]*0+e,'low',14); e=np.clip(e/np.percentile(e,99),0,1); return x*(1-a*e)
def chop(bar,*sl): return {bar:list(sl)}
ST=lambda f: [(8,10,f,0),(10,12,f,0),(12,13,f,0),(13,14,f,0),(14,15,f,0),(15,16,f,0)]
def finish(s,mel,dr,extra,out,drive,push,glue=0.0):
    B=s.bus; Z=np.zeros((2,s.n)); fx=B.get('fx',Z)
    bus=mel+dr
    if glue: g=s.fx(bus,Distortion(glue),HighpassFilter(28)); bus=bus*.35+g/np.percentile(np.abs(g),99.9)*np.percentile(np.abs(bus),99.9)*.75  # melody, drums and 808 through one distortion
    print(os.path.basename(out),master(s,[bus,fx*.35]+extra,out,push,-9.5),round(s.n/SR,3),flush=True)
def fxs(s,K,drops,sir=(),gun=()):
    rv=K['crash'][:,::-1]
    for b in drops: s.put('fx',K['crash'],s.at(b,0),.45); s.put('fx',rv,s.at(b,0)-rv.shape[1]/SR,.4)
    [s.put('fx',K['siren'],s.at(b,0),.2,.4) for b in sir]; [s.put('fx',K['gun'],s.at(b,st),.7,-.2) for b,st in gun]
def nightshift(out):
    """one producer's melody pack over the same producer's drum pack, both at 160."""
    s=Song(160,44,21); K=kit(); m=loop(s,'852266',160,8); d1=retune(loop(s,'852273',160,8),-.4); d2=retune(loop(s,'852269',160,8),-1.2)
    y=s.lay(m,[(0,44)],8,{11:ST(0),19:[(0,4,0,0),(4,8,0,0),(8,16,0,1)],35:ST(4)}); y=s.env(y,[(0,500),(3.6,1800),(4,16000),(19.99,16000),(20,450),(23.6,2200),(24,16000),(43.99,16000)],.15); y=nolow(s,s.lift(s.stop(y,20),1.5,(0,4),(20,24)),(0,4),(20,24))
    d=s.lay(d1,[(4,12),(24,32),(40,44)],8,{11:[(12,16,12,1)]})+s.lay(d2,[(12,20),(32,40)],8); d=s.mute(d,(11.75,12),(31.75,32),(43.75,44)); y=s.mute(y,(32,32.5),(34,34.5)); fxs(s,K,(4,12,24,32)); finish(s,pump(y,d)*.62,d*.8,[],out,0,1.9)
def southeast(out):
    """DMV crank. Dark piano and organ, the triangle instead of hats, thumping kick, an 808 that rests."""
    s=Song(148,44,22,.52); K=kit(); p=loop(s,'841787',151,16); o=loop(s,'841786',151,16); bs=loop(s,'841785',151,16); d1=retune(loop(s,'852273',160,8),-2.4)
    p=s.fx(np.tile(p,(1,3))[:,:s.n],HighpassFilter(180),Distortion(8),LowpassFilter(9000)); p/=np.percentile(np.abs(p),99.9); lo8=np.asarray(time_stretch(p.astype(np.float32),SR,1,-12),float)[:,:s.n]; lo8=np.pad(lo8,((0,0),(0,s.n-lo8.shape[1]))); p=s.fx(p*.55+lo8*.8,PeakFilter(1500,-5,.7)); o=np.tile(o,(1,3))[:,:s.n]; y=p*.7+o*.6+filt(np.tile(bs,(1,3))[:,:s.n],'high',95)*.5
    y=s.env(y,[(0,900),(3.6,2500),(4,15000),(19.99,15000),(20,700),(23.6,3000),(24,15000),(43.99,15000)],.12); y=nolow(s,s.lift(s.stop(y,20),1.5,(0,4),(20,24)),(0,4),(20,24))
    d=s.lay(d1,[(4,20),(24,44)],8); d=filt(d,'low',5200,4); d=s.mute(d,(11.75,12),(31.75,32),(43.75,44))
    for b in range(0,44):
        for st in ((0,8) if b<4 or 20<=b<24 else (0,4,8,12) if b%8>=4 else (0,8)): s.hit('tri',K['tri'],b,st,.8 if st%8==0 else .5,.12)
        if b>=4 and not 20<=b<24:
            if b%4==3: [s.hit('sn',K['snare'],b,st,g) for st,g in ((13,.4),(14,.55),(15,.7))]
    fxs(s,K,(4,24),(12,36),((3,8),(11,12),(23,8),(31,12))); [s.put('fx',mb.shot(CHURCH,0,2.5),s.at(b,0),.35,.2) for b in (4,24,32)]
    finish(s,pump(y,d)*.55,d*.85,[s.bus['tri']*.2,s.bus['sn']*.3],out,0,2.0)
def blownspeaker(out):
    """the F1lthy way. Melody, 808 and drums go through the same distortion until they are one sound."""
    s=Song(155,44,23); K=kit(); m=loop(s,'852263',155,8); d1=retune(loop(s,'852273',160,8),-1.4); d2=retune(loop(s,'852269',160,8),-2.2)
    y=s.lay(m,[(0,44)],8,{11:ST(0),23:[(0,2,0,0),(2,4,0,0),(4,6,0,0),(6,8,0,0),(8,16,0,1)],39:ST(8)}); y=s.fx(y,Phaser(.12,.4,900,.1,.25)); y=s.env(y,[(0,600),(3.7,2500),(4,17000),(23.99,17000),(24,500),(27.7,2500),(28,17000),(43.99,17000)],.2); y=nolow(s,s.lift(s.stop(y,24,1),1.5,(0,4),(24,28)),(0,4),(24,28))
    d=s.lay(d2,[(4,12),(28,36)],8)+s.lay(d1,[(12,24),(36,44)],8); d=s.mute(d,(11.75,12),(35.75,36),(43.75,44)); fxs(s,K,(4,28),(12,)); finish(s,pump(y,d,.8)*.7,d*.8,[],out,0,3.2,glue=17)
def twofaced(out):
    """full stems. Someone's beat taken apart: their bells and synths, another producer's drums, a second melody for the switch."""
    s=Song(150,48,24); K=kit(); m=loop(s,'852265',150,16); q=loop(s,'859526',150,16); d2=filt(loop(s,'852269',160,8),'high',85); z=loop(s,'852264',150,8,0,2)
    y=s.lay(m,[(0,28)],16,{15:ST(0)}); w=s.lay(z,[(28,48)],8,{35:ST(0)}); y=s.env(s.stop(y,28),[(0,700),(3.6,2500),(4,16000),(48,16000)],.12)+s.env(w,[(0,600),(28,600),(31.6,2600),(32,16000),(47.99,16000)],.12)*.95; y=nolow(s,s.lift(y,1.5,(0,4),(28,32)),(0,4),(28,32))
    low=np.zeros((2,s.n))
    for b in range(4,48):
        if 28<=b<32: continue
        for st,ln in (((0,6),(6,5)) if b%2==0 else ((4,7),)): s.put('808',bass(28 if b<28 else (28 if b%4<3 else 33),ln*s.step,(12,.6) if b%8==7 else None,.6),s.at(b,st),.9)
    d=s.lay(q,[(4,12),(32,40)],16)*.95+s.lay(d2,[(12,28),(40,48)],8)*.85; d=s.mute(d,(11.75,12),(39.75,40),(47.75,48)); fxs(s,K,(4,12,32,40)); finish(s,pump(y,d)*.6,d*.75,[s.mute(s.bus['808'],(11.75,12),(39.75,40),(47.75,48))*.55],out,0,2.2)
def song(out,bpm,seed,mel,_ml,drums,bassl=None,b808=None,push=2.0,glue=0,mg=.62,dg=.8,bg=.5,melfx=(),gun=(),sir=(),pa=.75,tri=False,wd=1.,lf=1.5):
    """Intro 4, drop 8, second drums 8, break 4, drop 8, second drums 8, out 4 = 44 bars."""
    s=Song(bpm,44,seed); K=kit(); ms=mel(s); y=sum(g*s.lay(m,[(0,44)],l,{11:ST(0),19:[(0,4,0,0),(4,8,0,0),(8,16,0,1)],35:ST(4)}) for m,l,g in ms)
    if b808 or bassl: y=hp(y,130)
    if melfx: y=s.fx(y,*melfx)
    y/=np.percentile(np.abs(y),99.9)
    y=s.env(y,[(0,600),(3.6,2300),(4,16500),(19.99,16500),(20,500),(23.6,2600),(24,16500),(43.99,16500)],.14); y=nolow(s,s.lift(s.stop(y,20),lf,(0,4),(20,24)),(0,4),(20,24))
    (d1,l1),(d2,l2)=drums(s); d=s.lay(d1,[(4,12),(24,32),(40,44)],l1)+s.lay(d2,[(12,20),(32,40)],l2); cut=((11.75,12),(31.75,32),(43.75,44)); d=s.mute(d,*cut)
    ex=[]; mono=lambda z:np.vstack([z.mean(0)]*2)
    y=y.mean(0)+(y-y.mean(0))*wd
    if bassl: m,l=bassl(s); ex.append(s.mute(s.lay(mono(m),[(4,20),(24,44)],l),*cut)*bg)
    if b808:
        for b in (*range(4,20),*range(24,44)):
            for st,n,ln,sl in b808[b%len(b808)]: s.put('808',bass(n,ln*s.step,sl,.6),s.at(b,st),.9)
        ex.append(s.mute(s.bus['808'],*cut)*bg)
    if tri: [s.hit('tri',K['tri'],b,st,.6,.12) for b in range(44) for st in (0,8)]; ex.append(s.bus['tri']*.18)
    fxs(s,K,(4,12,24,32),sir,gun); finish(s,pump(y,d,pa)*mg,d*dg,ex,out,0,push,glue=glue)
hp=lambda x,f=85: filt(x,'high',f)
R=lambda *n:[[(0,k,6,None),(6,k,8,None)] if j%2==0 else [(0,k,7,None),(10,k,5,(3,.4) if j%8==7 else None)] for j,k in enumerate(n)]  # an 808 that follows the chords
D1=lambda s,f=140:(hp(loop(s,'852273',160,8),f),8)
D2=lambda s,f=140:(hp(loop(s,'852269',160,8),f),8)
def ghostride(o): song(o,164,51,lambda s:[(loop(s,'684852',170,4),4,1)],4,lambda s:(D1(s),D2(s)),b808=[[(0,27,4,None),(6,27,4,None),(12,30,4,None)],[(4,27,6,None),(12,25,4,(2,.5))]],bg=.75,lf=.8,glue=12,push=2.4,mg=.42,melfx=(HighpassFilter(420),Distortion(8),HighShelfFilter(5000,4)),gun=((3,12),(23,12)))
def cagematch(o): song(o,166,55,lambda s:[(loop(s,'585337',170,16),16,1)],16,lambda s:(D1(s),D2(s)),b808=R(28,28,28,28,28,28,28,31),bg=.62,push=2.5,mg=.62,wd=.8,melfx=(HighpassFilter(90),PeakFilter(3000,4,.8)),sir=(4,24))
def redzone(o): song(o,152,57,lambda s:[(loop(s,'859528',150,16),16,.7),(loop(s,'859529',150,16),16,.6)],16,lambda s:((hp(loop(s,'705498',150,8),150),8),D2(s)),b808=R(29,29,25,25,29,29,32,27),bg=1.15,lf=1.1,glue=10,push=2.8,wd=.6,melfx=(HighpassFilter(260),Distortion(10)))
def slowrain(o): song(o,140,58,lambda s:[(loop(s,'843431',140,16),16,.7),(loop(s,'843433',140,32),32,.6),(loop(s,'843428',140,16),16,.4)],16,lambda s:((hp(loop(s,'852278',140,12))[:,:n_(8*s.bar)],8),)*2,b808=R(28,28,30,30,27,27,32,32),bg=.5,push=1.4,mg=.7,dg=.6,wd=.6,melfx=(Chorus(.6,.25),))
def hearse(o): song(o,136,59,lambda s:[(loop(s,'844461',135,16),16,.8),(loop(s,'844459',135,16),16,.55)],16,lambda s:((hp(loop(s,'844463',135,16),90),16),D1(s)),b808=R(31,31,24,26),bg=.62,tri=True,wd=.6,gun=((3,12),(23,12)))
def turnstile(o): song(o,146,52,lambda s:[(loop(s,'852264',150,8,2),8,1),(loop(s,'484638',160,4,0,-1),4,.3)],8,lambda s:((loop(s,'484616',145,4),4),(loop(s,'484621',150,4,0,-1),4)),bassl=lambda s:(loop(s,'484617',145,4),4),bg=.45,mg=.55)
def nowitness(o): song(o,142,53,lambda s:[(loop(s,'852261',140,8),8,1)],8,lambda s:((hp(loop(s,'484626',140,4)),4),(hp(loop(s,'484640',140,4)),4)),b808=[[(0,28,6,None),(6,28,4,(3,.5)),(11,31,5,None)],[(0,28,7,None),(10,26,6,(12,.6))],[(0,28,6,None),(6,28,4,(3,.5)),(11,33,5,None)],[(0,33,7,None),(8,31,4,None),(12,28,4,(12,.4))]],bg=.6,sir=(12,),gun=((3,8),(23,8)))
def rooftopchase(o): song(o,172,54,lambda s:[(loop(s,'852268',165,16),16,1)],16,lambda s:((loop(s,'669926',175,8)+.7*filt(loop(s,'852273',160,8),'low',120)*0,8),(loop(s,'669926',175,8)[:,::1],8)),b808=[[(0,27,10,None),(10,27,5,None)],[(0,27,6,None),(8,30,7,None)],[(0,27,10,None),(10,27,5,None)],[(0,32,7,None),(8,25,7,(2,.5))]],bg=.55,pa=.35,dg=.95)
def lasttrain(o): song(o,134,56,lambda s:[(loop(s,'646152',147,8),8,1)],8,lambda s:((loop(s,'832367',127,4),4),(loop(s,'763642',140,4),4)),b808=[[(0,34,3,None),(6,34,3,None),(11,37,4,None)],[(2,34,3,None),(8,32,6,None)],[(0,34,3,None),(6,34,3,None),(11,37,4,None)],[(2,30,4,None),(8,32,4,None),(13,33,3,None)]],bg=.5,lf=3.2,melfx=(Reverb(.5,.5,.25,.85,1),))
TRACKS=dict(nightshift=nightshift,southeast=southeast,blownspeaker=blownspeaker,twofaced=twofaced,ghostride=ghostride,turnstile=turnstile,nowitness=nowitness,rooftopchase=rooftopchase,cagematch=cagematch,lasttrain=lasttrain,redzone=redzone,slowrain=slowrain,hearse=hearse)
if __name__=='__main__':
    os.makedirs(sys.argv[1],exist_ok=True)
    for k in sys.argv[2:] or TRACKS: TRACKS[k](f"{sys.argv[1]}/{k}.{os.environ.get('EXT','mp3')}")
