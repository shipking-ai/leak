import sys,numpy as np; from PIL import Image
Image.MAX_IMAGE_PIXELS=None
P=sys.argv[1]; O=sys.argv[2]
# name, source, size, quality
for k,n,z in (('redbrick','red_brick_03',1024),('brownbrick','factory_brick',1024),('ashlar','white_sandstone_blocks_02',1024),('render','grey_plaster_02',768),('setts','floor_pattern_02',1024),('slabs','concrete_pavement',768),('flags','large_square_pattern_01',768)):
    d=Image.open(f'{P}/tx/{n}.jpg').convert('RGB').resize((z,z),Image.LANCZOS); d.save(f'{O}/{k}_d.webp',quality=74,method=6)
    nn=np.asarray(Image.open(f'{P}/nr/{n}.nor_gl.jpg').convert('RGB').resize((z,z),Image.LANCZOS)).copy(); r=np.asarray(Image.open(f'{P}/nr/{n}.rough.jpg').convert('L').resize((z,z),Image.LANCZOS)); nn[...,2]=r
    Image.fromarray(nn).save(f'{O}/{k}_n.webp',quality=76,method=6)
# rooms: rectilinear crops of the interiors, 512 x 256 each, 4 x 4
R=[('comfy_cafe',20),('warm_restaurant_night',-60),('billiard_hall',0),('gym_01',20),('hotel_room',5),('decor_shop',95),('carpentry_shop_02',150),('pretville_cinema',95),('art_studio',-45),('fireplace',30),('music_hall_02',15),('artist_workshop',-120),('wooden_lounge',20),('comfy_cafe',-150),('warm_restaurant',150),('decor_shop',-100)]
A=Image.new('RGB',(2048,1024)); C={}
for i,(n,yaw) in enumerate(R):
    if n not in C: C[n]=np.asarray(Image.open(f'{P}/hd/{n}.jpg').convert('RGB').resize((4096,2048),Image.LANCZOS))
    H,W=C[n].shape[:2]; w,h=1024,512; f=1.18; x,y=np.meshgrid((np.arange(w)+.5)/w*2-1,(np.arange(h)+.5)/h*2-1); X=x*f; Y=y*f*.5+.12; Z=np.ones_like(X)
    lon=np.arctan2(X,Z)+np.radians(yaw); lat=-np.arctan2(Y,np.hypot(X,Z)); u=((lon/(2*np.pi)+.5)%1*W).astype(int)%W; v=np.clip(((.5-lat/np.pi)*H).astype(int),0,H-1)
    A.paste(Image.fromarray(C[n][v,u]).resize((512,256),Image.LANCZOS),((i%4)*512,(i//4)*256))
A.save(f'{O}/rooms.webp',quality=78,method=6)
