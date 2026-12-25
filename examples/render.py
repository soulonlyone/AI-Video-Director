from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import math, subprocess

ROOT = Path(__file__).resolve().parent
W,H,FPS=960,540,24
S=2
BG=(246,242,233)
INK='#23494B'
FONT='/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'

def px(v): return round(v*S)
def box(x0,y0,x1,y1): return tuple(px(x) for x in (x0,y0,x1,y1))
def rr(draw,coords,r,fill,outline=None,width=1):
    draw.rounded_rectangle(box(*coords),radius=px(r),fill=fill,outline=outline,width=px(width))
def line(draw,points,fill,width=1):
    draw.line([(px(x),px(y)) for x,y in points],fill=fill,width=px(width),joint='curve')
def poly(draw,points,fill): draw.polygon([(px(x),px(y)) for x,y in points],fill=fill)
def ellipse(draw,coords,fill): draw.ellipse(box(*coords),fill=fill)
def mix(a,b,u): return a+(b-a)*u
def ease(u): u=max(0,min(1,u)); return u*u*(3-2*u)
def smooth(u): u=max(0,min(1,u)); return u*u*u*(u*(u*6-15)+10)
def bezier(p0,p1,p2,p3,u):
    return tuple((1-u)**3*a+3*(1-u)**2*u*b+3*(1-u)*u*u*c+u**3*d for a,b,c,d in zip(p0,p1,p2,p3))
def paste_center(frame,tile,cx,cy):
    frame.alpha_composite(tile,(px(cx)-tile.width//2,px(cy)-tile.height//2))

def canvas(w,h):
    return Image.new('RGBA',(px(w),px(h)),(0,0,0,0))

# Reusable original paper assets: the accent and line pattern preserve identity.
def make_sheet(accent, bars):
    im=canvas(160,192)
    sh=canvas(160,192)
    dr=ImageDraw.Draw(sh)
    rr(dr,(15,17,147,180),7,(39,58,57,33))
    im.alpha_composite(sh.filter(ImageFilter.GaussianBlur(px(5))))
    dr=ImageDraw.Draw(im)
    rr(dr,(14,10,146,174),7,'#FFFEF8','#B4C1B8',1)
    poly(dr,[(121,10),(146,35),(121,35)],'#DEEBE4')
    line(dr,[(121,11),(121,34),(144,34)],'#B4C1B8',1)
    rr(dr,(28,28,90,37),4,accent)
    rr(dr,(28,53,112,57),2,'#A2B7B0')
    rr(dr,(28,66,101,70),2,'#C2CFC9')
    for i,length in enumerate(bars):
        yy=88+i*15
        rr(dr,(28,yy,28+length,yy+4),2,'#C2CFC9')
    rr(dr,(28,146,66,150),2,accent)
    return im

SHEETS=[
    make_sheet('#CE775E',[91,74,83]),
    make_sheet('#3E8F92',[81,92,63]),
    make_sheet('#D5A34A',[91,60,75])
]
START=[(211,194,-16),(354,286,13),(197,363,-9)]
END=[(-58,-72,0),(0,-84,0),(58,-96,0)]
START_TIMES=[0.62,1.65,2.68]
DUR=0.95

def background():
    im=Image.new('RGBA',(px(W),px(H)),BG+(255,))
    d=ImageDraw.Draw(im)
    # Deliberately quiet warm paper background and grounding plane.
    # No unrelated text or graphic claims.
    return im
BG_IMAGE=background()

def folder_shadow(frame,cx,cy):
    tile=canvas(360,48)
    d=ImageDraw.Draw(tile)
    ellipse(d,(28,10,332,37),(36,73,64,46))
    tile=tile.filter(ImageFilter.GaussianBlur(px(9)))
    paste_center(frame,tile,cx,cy+97)

def folder_back(frame,cx,cy):
    d=ImageDraw.Draw(frame)
    # Rear cover and raised file tab form a clear folder silhouette.
    rr(d,(cx-145,cy-94,cx+145,cy+97),17,'#65A59C')
    rr(d,(cx-145,cy-112,cx-30,cy-48),13,'#65A59C')
    rr(d,(cx-136,cy-84,cx+136,cy+83),12,'#568F89')
    rr(d,(cx-135,cy-83,cx-30,cy-78),2,'#9FC7B4')
 
def folder_front(frame,cx,cy):
    d=ImageDraw.Draw(frame)
    # Pocket overlaps document bottoms to show that papers are inside, not merely underneath.
    rr(d,(cx-145,cy-38,cx+145,cy+102),17,'#347F7C')
    rr(d,(cx-145,cy-38,cx+145,cy+97),17,'#3E8D87')
    rr(d,(cx-134,cy-27,cx+134,cy-22),2,'#6CAAA0')
    rr(d,(cx-112,cy+64,cx+112,cy+68),2,'#337975')
    # Small simple inset label area with no extra words or claims.
    rr(d,(cx-44,cy+16,cx+44,cy+43),5,'#E9EFE2')
    rr(d,(cx-31,cy+26,cx+31,cy+29),2,'#96B6AA')

def draw_sheet(frame,i,cx,cy,angle):
    asset=SHEETS[i]
    if angle:
        asset=asset.rotate(angle,resample=Image.Resampling.BICUBIC,expand=True)
    paste_center(frame,asset,cx,cy)

def render(t):
    frame=BG_IMAGE.copy()
    settle=smooth((t-3.68)/0.80)
    cx=mix(688,480,settle)
    cy=mix(275,236,settle)
    folder_shadow(frame,cx,cy)
    folder_back(frame,cx,cy)

    # First, resting documents; then moving and inserted documents in stack order.
    positions=[]
    for i,(sx,sy,rot) in enumerate(START):
        q=(t-START_TIMES[i])/DUR
        p=ease(q)
        dx,dy,_=END[i]
        if q<=0:
            positions.append((0,sx,sy,rot,i))
        elif q>=1:
            positions.append((1,cx+dx,cy+dy,0,i))
        else:
            target=(cx+dx,cy+dy)
            x,y=bezier((sx,sy),(sx+68,sy-130),(target[0]-135,target[1]-95),target,p)
            positions.append((2,x,y,mix(rot,0,ease(q)),i))
    for state,x,y,a,i in sorted(positions,key=lambda v:(v[0],v[-1])):
        draw_sheet(frame,i,x,y,a)

    folder_front(frame,cx,cy)

    # Final wording appears only after all three pages are fully inserted.
    opacity=ease((t-4.38)/0.30)
    if opacity>0:
        title=canvas(440,92); d=ImageDraw.Draw(title)
        font=ImageFont.truetype(FONT,px(48),index=2)
        d.text((px(220),px(46)), '整理完成', font=font, fill=(35,73,75,round(255*opacity)),anchor='mm')
        paste_center(frame,title,480,411+mix(8,0,opacity))
    return frame.convert('RGB').resize((W,H),Image.Resampling.LANCZOS)

def main():
    # H.264 video only: no silent audio track is added.
    out=ROOT/'paper_to_folder.mp4'
    cmd=['ffmpeg','-y','-hide_banner','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s','960x540','-r','24','-i','-','-an','-c:v','libx264','-preset','medium','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',str(out)]
    with subprocess.Popen(cmd,stdin=subprocess.PIPE) as proc:
        for i in range(6*FPS):
            proc.stdin.write(render(i/FPS).tobytes())
        proc.stdin.close()
        if proc.wait()!=0: raise RuntimeError('ffmpeg encode failed')
    print(out)

if __name__=='__main__': main()
