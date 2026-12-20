"""Générateur de cartes Lorecraft.
Usage : python3 carto.py fiche.json sortie.jpg
La fiche décrit la carte en coordonnées normalisées (0 à 1)."""
import cv2, numpy as np, math, random, json, sys, os
import cairocffi as cairo
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from montagnes import montagne, chaine
ICI=os.path.dirname(os.path.abspath(__file__))
SPR=os.path.join(ICI,'sprites'); POL=os.path.join(ICI,'polices')

NETTOYER={'autel_a','autel_b','campement','temple','porte'}
def charger(f): return json.load(open(f,encoding='utf-8'))

class Carte:
    def __init__(s,fiche):
        s.f=fiche; s.W,s.H=fiche.get('taille',[1800,1200]); s.seed=fiche.get('graine',7)
        s.r=random.Random(s.seed); s.np=np.random.default_rng(s.seed)
        yy,xx=np.mgrid[0:s.H,0:s.W].astype(np.float32); s.X=xx/s.W; s.Y=yy/s.H
        s.interdit=np.zeros((s.H,s.W),np.uint8)   # où l'on ne sème pas de relief
        s.reperes=[]
    # ---------- bruit ----------
    def bruit(s,sc,k):
        r=np.random.default_rng(s.seed*100+k).random((max(2,s.H//sc),max(2,s.W//sc))).astype(np.float32)
        return cv2.resize(r,(s.W,s.H),interpolation=cv2.INTER_CUBIC)
    def fbm(s,k,echelles=(300,120,50,20,8),poids=(1,.6,.35,.2,.12)):
        n=sum(p*s.bruit(e,k+i) for i,(e,p) in enumerate(zip(echelles,poids))); n-=n.min(); return n/n.max()
    def px(s,p): return (p[0]*s.W,p[1]*s.H)
    @staticmethod
    def lerp(img,col,a):
        col=np.array(col[::-1],np.float32).reshape(1,1,3); a=a[...,None]; return img*(1-a)+col*a   # col en RGB
    # ---------- papier ----------
    def papier(s):
        p=s.f.get('papier',{}); n1=s.fbm(1); n2=s.fbm(50,(80,30,12,5),(1,.6,.4,.3))
        img=np.dstack([np.full((s.H,s.W),c,np.float32) for c in p.get('couleur',[214,163,80])[::-1]])
        img=s.lerp(img,p.get('sombre',[168,112,52]),np.clip((n1-.45)*1.6,0,1)*.7)
        img=s.lerp(img,p.get('clair',[236,206,150]),np.clip((.5-n1)*1.4,0,1)*.5)
        img*=(0.9+0.2*n2[...,None])
        edge=np.minimum.reduce([s.X,1-s.X,s.Y*s.H/s.W*1.0+0*s.Y,(1-s.Y)*s.H/s.W]) if False else np.minimum.reduce([s.X*s.W,(1-s.X)*s.W,s.Y*s.H,(1-s.Y)*s.H])/s.W
        s.bord=edge+(s.fbm(9,(60,20,8),(1,.5,.3))-.5)*.035
        s.img=img; s.n2=n2
    def bords_brules(s):
        s.img=s.lerp(s.img,[96,55,22],np.clip((.05-s.bord)/.045,0,1)*.85)
        s.img=s.lerp(s.img,[25,15,8],np.clip((.012-s.bord)/.01,0,1))
    # ---------- zones (lavis aquarelle) ----------
    def masque_poly(s,pts,deforme,flou,k):
        m=np.zeros((s.H,s.W),np.uint8)
        cv2.fillPoly(m,[np.array([s.px(p) for p in pts],np.int32)],255,cv2.LINE_AA)
        if deforme:
            dx=(s.fbm(k,(160,60,20),(1,.5,.25))-.5)*2*deforme; dy=(s.fbm(k+7,(160,60,20),(1,.5,.25))-.5)*2*deforme
            m=cv2.remap(m,(s.X*s.W+dx).astype(np.float32),(s.Y*s.H+dy).astype(np.float32),cv2.INTER_LINEAR)
        m=m.astype(np.float32)/255
        return cv2.GaussianBlur(m,(0,0),flou) if flou else m
    def zones(s):
        for i,z in enumerate(s.f.get('zones',[])):
            m=s.masque_poly(z['forme'],z.get('deforme',45),z.get('flou',14),200+i*13)
            n=s.fbm(300+i*7,(140,50,18),(1,.5,.3))
            a=m*z.get('opacite',.7)*(0.8+0.4*n)
            s.img=s.lerp(s.img,z['couleur'],a)
            if 'coeur' in z:   # cœur plus foncé, marbré
                c=np.clip((m-.55)*2.2,0,1)*np.clip((n-.35)*1.8,0,1)
                s.img=s.lerp(s.img,z['coeur'],c*z.get('opacite_coeur',.55))
            if z.get('eponge'):   # taches d'éponge foncées et paillettes claires
                sp=s.fbm(700+i,(14,6,3),(1,.6,.4)); sp2=s.fbm(800+i,(40,16),(1,.5))
                s.img=s.lerp(s.img,z.get('coeur',z['couleur']),m*np.clip((sp-.55)*3,0,1)*np.clip(sp2*1.4,0,1)*z['eponge'])
                pts=s.np.random((s.H,s.W))>.99975
                pa=cv2.GaussianBlur(pts.astype(np.float32),(0,0),1.1)*6
                s.img=s.lerp(s.img,[240,200,255],np.clip(pa,0,1)*m*.8)
            if 'reflet' in z:
                s.img=s.lerp(s.img,z['reflet'],m*np.clip((.45-s.n2)*3,0,1)*.25)
            # bord assombri (pigment qui s'accumule au bord du lavis)
            e=np.clip(cv2.GaussianBlur(m,(0,0),3)-cv2.GaussianBlur(m,(0,0),12),0,1)
            s.img=s.lerp(s.img,z.get('bord',[int(c*.7) for c in z['couleur']]),np.clip(e*3,0,1)*z.get('opacite_bord',.35))
            if z.get('feuillage'): s.feuillage(z,m,n,i)
            if z.get('sans_relief'): s.interdit|=(m>.5).astype(np.uint8)
    def feuillage(s,z,m,n,i):
        """Forêt peinte en touches : petites taches superposées, sombres au cœur, reflets en haut à gauche."""
        F=z['feuillage']; t=F.get('taille',9); pas=t*.9; rr=random.Random(s.seed+i)
        fonce=np.array(z.get('coeur',z['couleur']))/255; moyen=np.array(z['couleur'])/255; clair=np.array(z.get('reflet',z['couleur']))/255
        sf,c=s.surface()
        ys=np.arange(0,s.H,pas)
        for j,y in enumerate(ys):
            for x in np.arange((j%2)*pas/2,s.W,pas):
                x2,y2=x+rr.uniform(-pas*.5,pas*.5),y+rr.uniform(-pas*.5,pas*.5)
                if not (0<=x2<s.W and 0<=y2<s.H): continue
                v=m[int(y2),int(x2)]
                if v<.12 or rr.random()>F.get('densite',.9)*min(1,v*v*2.2): continue
                prof=np.clip(v*.8+(n[int(y2),int(x2)]-.5)*.9,0,1)   # 1 = cœur sombre
                col=moyen*(1-prof)+fonce*prof; col=np.clip(col*rr.uniform(.88,1.1),0,1)
                for _ in range(2):
                    rx=t*rr.uniform(.5,1.1)*(.7+.8*n[int(y2),int(x2)]); ry=rx*rr.uniform(.6,.9)
                    c.save(); c.translate(x2+rr.uniform(-2,2),y2+rr.uniform(-2,2)); c.rotate(rr.uniform(0,math.pi)); c.scale(rx,ry)
                    c.arc(0,0,1,0,2*math.pi); c.restore(); c.set_source_rgba(*col,F.get('opacite',.38)*min(1,v*1.4)); c.fill()
                if rr.random()<F.get('reflets',.35)*(1-prof*.6):   # petit reflet clair sur le dessus de la touche
                    c.new_path(); c.arc(x2-t*.15,y2-t*.2,t*.45,math.pi*1.05,math.pi*1.7)
                    c.set_source_rgba(*clair,.45); c.set_line_width(1.6); c.stroke()
                if rr.random()<F.get('ombres',.3)*prof:   # creux d'ombre sous la touche
                    c.new_path(); c.arc(x2+t*.1,y2+t*.25,t*.5,math.pi*.15,math.pi*.85)
                    c.set_source_rgba(*(fonce*.7),.4); c.set_line_width(1.8); c.stroke()
        s.composer(sf,flou=F.get('flou',.9))
    # ---------- surfaces cairo ----------
    def surface(s,k=2):
        sf=cairo.ImageSurface(cairo.FORMAT_ARGB32,s.W*k,s.H*k); c=cairo.Context(sf); c.scale(k,k); return sf,c
    def composer(s,sf,k=2,flou=0):
        a=np.ndarray((s.H*k,s.W*k,4),np.uint8,sf.get_data()).copy()
        a=cv2.resize(a,(s.W,s.H),interpolation=cv2.INTER_AREA).astype(np.float32)/255   # BGRA prémultiplié
        if flou: a=cv2.GaussianBlur(a,(0,0),flou)
        al=a[...,3:4]; s.img=s.img*(1-al)+a[...,:3]*255
    # ---------- rivières ----------
    def spline(s,pts,n):
        P=np.array(pts,np.float32); out=[]
        for i in range(len(P)-1):
            p0=P[max(i-1,0)];p1=P[i];p2=P[i+1];p3=P[min(i+2,len(P)-1)]
            for t in np.linspace(0,1,max(2,n//(len(P)-1)),endpoint=False):
                out.append(.5*((2*p1)+(-p0+p2)*t+(2*p0-5*p1+4*p2-p3)*t*t+(-p0+3*p1-3*p2+p3)*t**3))
        out.append(P[-1]); return np.array(out)
    def rivieres(s):
        """Eau dans le style de la carte originale : teinte parchemin-sauge, contour brun fin,
        talus dentelé parallèle aux berges, lac en goutte fondu dans la rivière."""
        from montagnes import pinceau
        K=2; M=np.zeros((s.H*K,s.W*K),np.uint8)
        traces=[]
        for i,rv in enumerate(s.f.get('rivieres',[])):
            P=s.spline([s.px(p) for p in rv['trace']],700)
            d=np.gradient(P,axis=0); N=np.stack([-d[:,1],d[:,0]],1); N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-6
            rr=np.random.default_rng(s.seed+i); w=np.cumsum(rr.normal(0,1,len(P)))
            w=cv2.GaussianBlur(w.reshape(-1,1).astype(np.float32),(1,0),sigmaX=0,sigmaY=rv.get('lissage',9)).ravel()
            w=w-np.linspace(w[0],w[-1],len(P)); w=w/(np.abs(w).max()+1e-6)*rv.get('meandres',28)
            P=P+N*w[:,None]
            t=np.linspace(0,1,len(P)); w0,w1=rv.get('largeur',[8,24])
            vr=cv2.GaussianBlur(np.random.default_rng(s.seed+40+i).normal(0,1,(len(P),1)).astype(np.float32),(1,0),sigmaX=0,sigmaY=25).ravel()
            larg=(w0+(w1-w0)*t**.6)*(1+.9*vr/(np.abs(vr).max()+1e-6)*.3)
            for p,l in zip(P,larg): cv2.circle(M,(int(p[0]*K),int(p[1]*K)),max(1,int(l*K/2)),255,-1,cv2.LINE_AA)
            if 'lac' in rv:   # goutte allongée dans le prolongement de la rivière
                L=rv['lac']; rx,ry=L['rx']*s.W,L['ry']*s.H
                v=P[-1]-P[-25]; v/=np.linalg.norm(v)+1e-6; ang=math.degrees(math.atan2(v[1],v[0]))
                c0=P[-1]+v*rx*.75
                cv2.ellipse(M,(int(c0[0]*K),int(c0[1]*K)),(int(rx*1.1*K),int(ry*.9*K)),ang,0,360,255,-1,cv2.LINE_AA)
                for f in np.linspace(0,1,12):   # col de la goutte, sans étranglement
                    q=P[-1]+v*rx*.75*f; cv2.circle(M,(int(q[0]*K),int(q[1]*K)),int((larg[-1]/2+(ry*.9-larg[-1]/2)*f**2)*K),255,-1,cv2.LINE_AA)
            if 'source' in rv:   # bassin irrégulier à la source
                S=rv['source']; sx,sy=s.px((S['x'],S['y'])); srx,sry=S['rx']*s.W,S['ry']*s.H
                rs=np.random.default_rng(s.seed+90+i); ph=rs.uniform(0,6.28,3)
                def r_(a): return 1+.1*math.sin(3*a+ph[1])+.06*math.sin(5*a+ph[2])
                # entonnoir : large en haut, se resserre vers la rivière en bas
                pts=[(sx+math.cos(a)*srx*r_(a)*(1-.62*max(0,math.sin(a))**1.5),
                      sy+math.sin(a)*sry*r_(a)) for a in np.linspace(0,2*math.pi,120,endpoint=False)]
                s._chutes=(sx,sy,srx,sry)
                poly=(np.array(pts)*K).astype(np.int32)
                cv2.fillPoly(M,[poly],255,cv2.LINE_AA)
                Ms=np.zeros_like(M); cv2.fillPoly(Ms,[poly],255,cv2.LINE_AA); s._source=(Ms,S)
            traces.append(P)
        if not traces: return
        M=cv2.morphologyEx(M,cv2.MORPH_CLOSE,np.ones((9,9),np.uint8))
        M=(cv2.GaussianBlur(M,(0,0),3*K)>127).astype(np.uint8)*255
        # berges irrégulières : petite déformation par bruit
        dx=cv2.resize((s.fbm(620,(18,7),(1,.5))-.5)*2*2.2*K,(s.W*K,s.H*K)); dy=cv2.resize((s.fbm(625,(18,7),(1,.5))-.5)*2*2.2*K,(s.W*K,s.H*K))
        gy,gx=np.mgrid[0:s.H*K,0:s.W*K].astype(np.float32)
        M=cv2.remap(M,gx+dx,gy+dy,cv2.INTER_LINEAR); M=(M>127).astype(np.uint8)*255
        m=cv2.resize(M,(s.W,s.H),interpolation=cv2.INTER_AREA).astype(np.float32)/255
        rv0=s.f['rivieres'][0]
        # 1. eau : beige chaud, plus clair au centre, ombrée à l'intérieur des berges, marbrée
        n=s.fbm(612,(40,14,5),(1,.6,.4)); n2=s.fbm(614,(9,4,2),(1,.6,.4))
        bin_=(m>.5).astype(np.uint8)
        dist=cv2.distanceTransform(bin_,cv2.DIST_L2,5)
        eau=np.array(rv0.get('couleur',[180,162,138])[::-1],np.float32)
        centre=np.clip(dist/7,0,1)[...,None]                     # 0 au bord, 1 au cœur
        col=eau[None,None,:]*(0.80+0.24*centre)                     # dégradé intérieur
        col=col*(0.9+0.12*n[...,None])*(0.93+0.12*n2[...,None])      # marbrure et grain
        if hasattr(s,'_source'):   # bassin : teinte sauge plus claire, fondue vers la rivière
            Ms,S=s._source; ms=cv2.GaussianBlur(cv2.resize(Ms,(s.W,s.H)).astype(np.float32)/255,(0,0),14)
            sauge=np.array(S.get('couleur',[176,180,158])[::-1],np.float32)[None,None,:]*(0.82+0.22*centre)*(0.9+0.12*n[...,None])
            col=col*(1-ms[...,None])+sauge*ms[...,None]
        s.img=s.img*(1-m[...,None])+col*m[...,None]
        # 2. berge : trait brun sombre épais (plus large côté aval/droite), puis halo fauve à l'extérieur
        jit=(s.fbm(613,(12,5),(1,.5))-.5)
        e1=cv2.dilate(bin_,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(7,7))).astype(np.float32)
        dec=np.roll(np.roll(bin_,3,1),3,0)
        e1=np.maximum(e1,cv2.dilate(dec,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(7,7))).astype(np.float32))
        e2=cv2.dilate(e1.astype(np.uint8),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(11,11))).astype(np.float32)
        e2=np.maximum(e2,cv2.dilate(np.roll(np.roll(e1.astype(np.uint8),5,1),4,0),np.ones((5,5),np.uint8)).astype(np.float32))
        trait=np.clip(cv2.GaussianBlur(e1-bin_,(0,0),1.1)*(1+jit*.7),0,1)
        halo=np.clip(cv2.GaussianBlur(e2-e1,(0,0),1.6),0,1)*(0.85+0.3*n2)
        s.img=s.lerp(s.img,rv0.get('halo',[150,118,98]),np.clip(halo,0,1)*.7)
        s.img=s.lerp(s.img,rv0.get('encre',[95,62,48]),trait*.95)
        if hasattr(s,'_chutes'):
            from montagnes import pinceau as _p
            sf2,c2=s.surface(); r3=random.Random(s.seed+5); sx,sy,srx,sry=s._chutes
            for k in range(70):
                x0=sx+r3.uniform(-.75,.75)*srx; y0=sy-sry*r3.uniform(.45,.95)
                if m[int(min(s.H-1,y0+2)),int(min(s.W-1,x0))]<.5: continue
                _p(c2,[(x0,y0),(x0+r3.uniform(-1.5,1.5),y0+r3.uniform(14,34))],r3.uniform(1.6,2.8),[.36,.25,.15],.7,None,(.1,.8))
            s.composer(sf2)
        # 3. petites vagues le long du rivage, dans l'eau
        if rv0.get('vagues',True):
            from montagnes import pinceau as _pv
            sf3,c3=s.surface(); rv_=random.Random(s.seed+31)
            clair=[v/255 for v in rv0.get('ecume',[236,228,206])]; fonce=[v/255 for v in rv0.get('creux',[120,108,86])]
            for ecart_v,prob in ((4,.8),(7,.6),(11,.4)):
                inn=cv2.erode(bin_,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*ecart_v+1,2*ecart_v+1)))
                cs,_=cv2.findContours(inn,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
                for cc in cs:
                    C=cc[:,0,:].astype(np.float32)
                    if len(C)<30: continue
                    j=rv_.randint(0,20)
                    while j<len(C)-20:
                        L=rv_.randint(10,20)
                        if rv_.random()<prob and s.bord[int(C[j][1]),int(C[j][0])]>.05:
                            seg=C[j:j+L]; dec_=rv_.uniform(-1.5,1.5)
                            d=seg[-1]-seg[0]; nrm=np.array([-d[1],d[0]])/(np.linalg.norm(d)+1e-6)
                            nb=rv_.choice((2,2,3))   # vaguelettes : 2 ou 3 petites bosses
                            pts=[tuple(p+nrm*(dec_+1.4*abs(math.sin(math.pi*nb*k/(len(seg)-1))))) for k,p in enumerate(seg)]
                            _pv(c3,[(x+.7,y+1) for x,y in pts],1.2,fonce,.35,None,(.25,.25))
                            _pv(c3,pts,rv_.uniform(1.4,2.0),clair,rv_.uniform(.7,.95),None,(.25,.25))
                        j+=L+rv_.randint(10,28)
            s.composer(sf3)
        Mt=cv2.resize(e2.astype(np.uint8)*255,(s.W*K,s.H*K),interpolation=cv2.INTER_NEAREST)
        ecart=rv0.get('talus',0)
        if ecart:   # talus dentelé facultatif, à distance de la rivière
            sf,c=s.surface(); rr=random.Random(s.seed+77); encre=[v/255 for v in rv0.get('encre',[95,62,48])]
            Mt=cv2.dilate(M,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*ecart*K+1,2*ecart*K+1)))
            bord_ok=lambda p: s.bord[int(min(s.H-1,p[1])),int(min(s.W-1,p[0]))]>.05
            cs,_=cv2.findContours(Mt,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_NONE)
            for cc in cs:
                C=(cc[:,0,:].astype(np.float32)/K)[::3]
                for j in range(0,len(C)-1,24):
                    seg=C[j:j+25]
                    if len(seg)<4 or not all(bord_ok(p) for p in seg[::6]): continue
                    pinceau(c,[tuple(p) for p in seg],2.4,encre,.8,rr,(.15,.15))
            s.composer(sf)
        # 3. zones réservées
        mi=(cv2.resize(Mt,(s.W,s.H))>0).astype(np.uint8)
        s.interdit|=cv2.dilate(mi,np.ones((25,25),np.uint8))
        s.interdit_eau=(m>.5).astype(np.uint8)
    # ---------- routes ----------
    def routes(s):
        sf,c=s.surface()
        for rt in s.f.get('routes',[]):
            P=s.spline([s.px(p) for p in rt['trace']],300)
            d=np.gradient(P,axis=0); N=np.stack([-d[:,1],d[:,0]],1); N/=np.linalg.norm(N,axis=1,keepdims=True)+1e-6
            rr=np.random.default_rng(len(P)+int(P[0][0])); o=cv2.GaussianBlur(rr.normal(0,1,(len(P),1)).astype(np.float32),(1,0),sigmaX=0,sigmaY=4).ravel()*5
            P=P+N*o[:,None]
            c.new_path(); c.move_to(*P[0]); [c.line_to(*p) for p in P[1:]]
            if rt.get('style','plein')=='pointille':
                c.set_dash([9,7]); c.set_source_rgba(.33,.21,.12,.8); c.set_line_width(2.6); c.stroke(); c.set_dash([])
            else:
                c.set_source_rgba(.40,.27,.15,.8); c.set_line_width(5.5); c.stroke_preserve()
                c.set_source_rgba(.80,.68,.50,.9); c.set_line_width(2.6); c.stroke()
            m=np.zeros((s.H,s.W),np.uint8); cv2.polylines(m,[P.astype(np.int32)],False,1,22); s.interdit|=m
        s.composer(sf)
    def clairieres(s):
        """Trouées pâles (givre) dans la forêt, autour d'un lieu."""
        for i,cl in enumerate(s.f.get('clairieres',[])):
            m=np.zeros((s.H,s.W),np.float32); cx,cy=s.px((cl['x'],cl['y']))
            cv2.ellipse(m,(int(cx),int(cy)),(int(cl['rx']*s.W),int(cl['ry']*s.H)),cl.get('angle',0),0,360,1,-1)
            dx=(s.fbm(700+i,(60,20),(1,.5))-.5)*60; dy=(s.fbm(710+i,(60,20),(1,.5))-.5)*60
            m=cv2.remap(m,(s.X*s.W+dx).astype(np.float32),(s.Y*s.H+dy).astype(np.float32),cv2.INTER_LINEAR)
            m=cv2.GaussianBlur(m,(0,0),cl.get('flou',16))
            n=s.fbm(720+i,(30,10,4),(1,.6,.4))
            col=np.array(cl.get('couleur',[214,206,216])[::-1],np.float32)[None,None,:]*(0.9+0.15*n[...,None])
            m=m*cl.get('opacite',.75)
            s.img=s.img*(1-m[...,None])+col*m[...,None]
    def falaises(s):
        """Corniche dans le style de l'original : 3 lignes irrégulières parallèles, bandeau à peine plus clair,
        courtes hachures verticales sombres, ombre douce dessous."""
        from montagnes import pinceau
        for k_,fa in enumerate(s.f.get('falaises',[])):
            P=s.spline([s.px(p) for p in fa['trace']],300); rr=random.Random(s.seed+k_*7)
            d=np.gradient(P,axis=0); T=d/(np.linalg.norm(d,axis=1,keepdims=True)+1e-6); N=np.stack([-T[:,1],T[:,0]],1)
            if N[:,1].mean()<0: N=-N        # N pointe vers le bas de la carte
            n=len(P)
            def bruit(sig,amp,graine):
                w=np.random.default_rng(graine).normal(0,1,n).astype(np.float32)
                w=cv2.GaussianBlur(w.reshape(-1,1),(1,0),sigmaX=0,sigmaY=sig).ravel(); return w/(np.abs(w).max()+1e-6)*amp
            base=bruit(9,fa.get('relief',5),s.seed+k_)+bruit(3,1.4,s.seed+k_+50)
            h=fa.get('hauteur',11)
            lignes=[P-N*(base+bruit(4,1.2,s.seed+k_+60+j)+0)[:,None]+N*(j*h/2+bruit(6,1.5,s.seed+k_+70+j))[:,None] for j in range(3)]
            l0,l1,l2=lignes
            # bandeau légèrement plus clair entre la 1re et la 3e ligne, ombre douce sous la 3e
            bd=np.zeros((s.H,s.W),np.float32); cv2.fillPoly(bd,[np.concatenate([l0,l2[::-1]]).astype(np.int32)],1)
            om=np.zeros((s.H,s.W),np.float32); cv2.fillPoly(om,[np.concatenate([l2,(l2+N*12)[::-1]]).astype(np.int32)],1)
            s.img=s.lerp(s.img,[110,82,70],cv2.GaussianBlur(om,(0,0),4)*.3)
            s.img=s.lerp(s.img,[206,196,196],cv2.GaussianBlur(bd,(0,0),1.5)*.45)
            sf,c=s.surface(); enc=(.34,.24,.16)
            # hachures verticales entre la 2e et la 3e ligne
            i=rr.randint(2,5)
            while i<n-3:   # hachures pendantes, longueurs et inclinaisons variées, pointe effilée
                a0=l1[i]+N[i]*.5; lg=rr.uniform(4,h*.95)
                b0=a0+N[i]*lg+T[i]*rr.uniform(-1.5,1.5)
                pinceau(c,[tuple(a0),tuple((a0+b0)/2+T[i]*rr.uniform(-.8,.8)),tuple(b0)],rr.uniform(2.0,3.2),enc,rr.uniform(.6,.85),None,(0,.9))
                i+=rr.randint(4,11)
            for j,(ln,lw,al) in enumerate(((l0,2.4,.9),(l1,1.9,.8),(l2,1.5,.55))):
                for s0 in range(0,n-1,40):   # tronçons : trait irrégulier, pas un tracé de compas
                    seg=ln[s0:s0+44]
                    if len(seg)>3: pinceau(c,[tuple(p) for p in seg],lw*rr.uniform(.8,1.15),enc,al,rr,(.1,.1))
            s.composer(sf,flou=.7)
            m=np.zeros((s.H,s.W),np.uint8); cv2.polylines(m,[P.astype(np.int32)],False,1,40); s.interdit|=m
    # ---------- lieux : zones réservées avant le relief ----------
    def reserver_lieux(s):
        for l in s.f.get('lieux',[]):
            x,y=s.px((l['x'],l['y'])); t=l.get('taille',80)
            cv2.ellipse(s.interdit,(int(x),int(y)),(int(t*.75),int(t*.7)),0,0,360,1,-1)
            if l.get('nom'):  # bande pour l'étiquette
                ly=y+t*.5+20 if l.get('etiquette','dessous')=='dessous' else y-t*.5-20
                cv2.rectangle(s.interdit,(int(x-len(l['nom'])*7),int(ly-16)),(int(x+len(l['nom'])*7),int(ly+22)),1,-1)
        for t in s.f.get('textes',[]):
            x,y=s.px((t['x'],t['y'])); n=len(t['texte'])*t.get('taille',40)*.36
            cv2.rectangle(s.interdit,(int(x-n),int(y-t.get('taille',40)*.6)),(int(x+n),int(y+t.get('taille',40)*1.1)),1,-1)
    # ---------- relief ----------
    def relief(s):
        R=s.f.get('relief',{}); ms=[]
        for ch in R.get('chaines',[]):
            ms+=chaine(None,[s.px(p) for p in ch['trace']],ch.get('largeur',90),ch.get('densite',1),ch.get('taille',90),s.r)
        ok=lambda x,y: 0<=x<s.W and 0<=y<s.H and not s.interdit[int(y),int(x)] and s.bord[int(y),int(x)]>.06 and y<R.get('limite_bas',.9)*s.H
        ms=[m for m in ms if ok(m[0],m[1])]
        # remplissage automatique des vides
        rp=R.get('remplir')
        if rp:
            zm=np.zeros((s.H,s.W),np.float32)
            for f in rp['formes']: zm=np.maximum(zm,s.masque_poly(f,40,0,999))
            t=rp.get('taille',80); pas=t*rp.get('pas',.5)
            occ=np.zeros((s.H,s.W),np.uint8)
            for x,y,tt in ms: cv2.circle(occ,(int(x),int(y)),int(tt*.38),1,-1)
            ys=np.arange(pas/2,s.H,pas)
            for j,y in enumerate(ys):
                for x in np.arange(pas/2+(j%2)*pas/2,s.W,pas):
                    x2,y2=x+s.r.uniform(-pas*.6,pas*.6),y+s.r.uniform(-pas*.5,pas*.5)
                    if ok(x2,y2) and zm[int(y2),int(x2)]>.5 and not occ[int(y2),int(x2)] and s.r.random()<rp.get('densite',.8):
                        ms.append((x2,y2,t*s.r.uniform(.75,1.15))); cv2.circle(occ,(int(x2),int(y2)),int(t*.3),1,-1)
        s.ms=ms
        sf,c=s.surface()
        for x,y,t in sorted(ms,key=lambda m:m[1]): montagne(c,x,y,t,s.r,R.get('trait',1.0)*t/90*(.55 if getattr(s,'mode','')=='plan_ia' else 1))
        if getattr(s,'mode','')=='plan_ia':   # traits fins et pâles : l'IA reconnaît les montagnes sans les recopier
            base=s.img.copy(); s.composer(sf); s.img=base*.45+s.img*.55; s.relief_doux(ms)
        else: s.composer(sf)
    def relief_doux(s,ms):
        """Pour l'IA : relief en masses floues (sans traits) + carte des hauteurs."""
        h=np.zeros((s.H,s.W),np.float32)
        for x,y,t in ms:   # un pic par montagne, additionnés
            pk=np.zeros((s.H,s.W),np.float32) if False else None
            cv2.circle(h,(int(x),int(y-t*.25)),max(2,int(t*.22)),1.0,-1)
        h=cv2.GaussianBlur(h,(0,0),11)
        h=np.clip(h/ (np.percentile(h[h>0.01],97) if (h>0.01).any() else 1),0,1)
        masse=cv2.GaussianBlur(h,(0,0),22)
        # voile gris-brun léger là où il y a du relief : l'IA y dessinera ses propres montagnes
        # carte des hauteurs : relief clair, forêts à mi-hauteur, eau au plus bas
        foret=np.zeros((s.H,s.W),np.float32)
        for i,z in enumerate(s.f.get('zones',[])):
            if z.get('sans_relief'): foret=np.maximum(foret,s.masque_poly(z['forme'],z.get('deforme',45),z.get('flou',14),200+i*13))
        haut=np.clip(.12+.22*foret+.8*h,0,1)
        eau=(s.interdit_eau if hasattr(s,'interdit_eau') else None)
        if eau is not None: haut=haut*(1-cv2.GaussianBlur(eau.astype(np.float32),(0,0),4))
        s.hauteurs=(haut*255).astype(np.uint8)
    # ---------- lieux (sprites) ----------
    def pil(s):
        s.P=Image.fromarray(cv2.cvtColor(np.clip(s.img,0,255).astype(np.uint8),cv2.COLOR_BGR2RGB)).convert('RGBA')
    def sprite(s,nom,cx,cy,hauteur,retourne=False,ombre=True,lueur=None,eclat=None):
        ic=Image.open(os.path.join(SPR,nom+'.png')).convert('RGBA')
        if nom=='tour_coursevent':
            a=np.array(ic); hsv=cv2.cvtColor(cv2.cvtColor(a[...,:3],cv2.COLOR_RGB2BGR),cv2.COLOR_BGR2HSV)
            a[...,3]=np.where((hsv[...,0]>125)&(hsv[...,0]<165)&(hsv[...,1]>40),0,np.clip(a[...,3].astype(int)*2.2,0,255)).astype(np.uint8)
            a[...,:3]=(a[...,:3]*.82).astype(np.uint8); ic=Image.fromarray(a)
        if nom in NETTOYER:   # retire le fond pâle autour des petites icônes
            a=np.array(ic); hsv=cv2.cvtColor(cv2.cvtColor(a[...,:3],cv2.COLOR_RGB2BGR),cv2.COLOR_BGR2HSV).astype(np.float32)
            k=np.clip((hsv[...,1]-45)/40,0,1)*np.clip((235-hsv[...,2])/40+.3,0,1)
            k=np.maximum(k,np.clip((140-hsv[...,2])/40,0,1))
            a[...,3]=(a[...,3]*np.clip(k,0,1)).astype(np.uint8); ic=Image.fromarray(a)
        if eclat:   # rend la couronne plus lumineuse (mode écran)
            a=np.array(ic).astype(np.float32); col=np.array(eclat,np.float32)
            a[...,:3]=255-(255-a[...,:3])*(255-col*.3)/255; ic=Image.fromarray(a.astype(np.uint8))
        if retourne: ic=ic.transpose(Image.FLIP_LEFT_RIGHT)
        k=hauteur/ic.height; ic=ic.resize((max(1,int(ic.width*k)),max(1,int(hauteur))),Image.LANCZOS)
        x,y=int(cx-ic.width/2),int(cy-ic.height/2)
        if lueur:   # lueur qui épouse la silhouette (couronne des arbres de cristal)
            pad=40; A=Image.new('L',(ic.width+2*pad,ic.height+2*pad),0); A.paste(ic.getchannel('A').point(lambda v:255 if v>170 else 0).filter(ImageFilter.MinFilter(3)),(pad,pad))
            for rayon,force in ((max(3,hauteur*.1),1.3),(max(2,hauteur*.04),.9)):
                gl=Image.new('RGBA',A.size,tuple(lueur)+(0,)); gl.putalpha(A.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(rayon)).point(lambda v:min(255,int(v*force))))
                s.P.alpha_composite(gl,(x-pad,y-pad))
            ombre=False
        if ombre:
            sh=Image.new('RGBA',ic.size,(50,25,10,0)); sh.putalpha(ic.getchannel('A').point(lambda v:int(v*.4)))
            s.P.alpha_composite(sh.filter(ImageFilter.GaussianBlur(5)),(x+5,y+6))
        s.P.alpha_composite(ic,(x,y))
    def lieux(s):
        halo=Image.new('RGBA',(s.W,s.H),(0,0,0,0)); d=ImageDraw.Draw(halo)
        for l in s.f.get('lieux',[]):
            if 'halo' in l:
                x,y=s.px((l['x'],l['y'])); t=l.get('taille',80); col=tuple(l['halo'])+(200,)
                d.ellipse([x-t*.6,y-t*.6,x+t*.6,y+t*.35],fill=col)
        hb=np.array(halo.filter(ImageFilter.GaussianBlur(18))).astype(np.float32)/255
        base=np.array(s.P).astype(np.float32)/255; a=hb[...,3:4]*1.6
        scr=1-(1-base[...,:3])*(1-hb[...,:3]*np.clip(a,0,1))
        base[...,:3]=scr; s.P=Image.fromarray((np.clip(base,0,1)*255).astype(np.uint8))
        for l in sorted(s.f.get('lieux',[]),key=lambda l:l['y']):
            x,y=s.px((l['x'],l['y']))
            if l.get('sprite'): s.sprite(l['sprite'],x,y,l.get('taille',80),l.get('retourne',False),lueur=l.get('lueur'),eclat=l.get('eclat'))
            if l.get('repere',True) and l.get('nom'): s.reperes.append({'nom':l['nom'],'x':round(l['x'],4),'y':round(l['y'],4),'article':l.get('article','')})
    # ---------- textes ----------
    def police(s,f,t): return ImageFont.truetype(os.path.join(POL,f),int(t))
    def ecrire(s,txt,x,y,taille,fonte='IMFeENsc28P.ttf',style='or',espace=0,ancre='mm'):
        lay=Image.new('RGBA',(s.W,s.H),(0,0,0,0)); d=ImageDraw.Draw(lay); f=s.police(fonte,taille)
        if espace: txt=(' '*espace).join(txt)
        if style=='or':
            sh=Image.new('RGBA',(s.W,s.H),(0,0,0,0)); ImageDraw.Draw(sh).text((x+2,y+3),txt,font=f,anchor=ancre,fill=(30,15,5,200),stroke_width=3,stroke_fill=(30,15,5,200))
            s.P.alpha_composite(sh.filter(ImageFilter.GaussianBlur(3)))
            d.text((x,y),txt,font=f,anchor=ancre,fill=(238,204,128,255),stroke_width=max(2,int(taille/14)),stroke_fill=(58,34,14,255))
        elif style=='grave':   # grandes régions : or patiné, sans contour noir
            sh=Image.new('RGBA',(s.W,s.H),(0,0,0,0)); ImageDraw.Draw(sh).text((x+2,y+2),txt,font=f,anchor=ancre,fill=(60,35,10,150))
            s.P.alpha_composite(sh.filter(ImageFilter.GaussianBlur(2)))
            d.text((x,y),txt,font=f,anchor=ancre,fill=(118,78,32,235))
        else:
            d.text((x,y),txt,font=f,anchor=ancre,fill=(62,38,18,255))
        s.P.alpha_composite(lay)
    def textes_de(s,o,cle='nom'):
        """(texte principal, sous-titre) selon la langue : bi (défaut), fr ou en."""
        lg=getattr(s,'langue','bi')
        if lg=='fr': return o.get(cle),None
        if lg=='en': return o.get(cle+'_en') or (o.get('sous') or o.get(cle) or '').title(),None
        return o.get(cle),o.get('sous')
    def etiquettes(s):
        for l in s.f.get('lieux',[]):
            if not l.get('nom'): continue
            l=dict(l); l['nom'],l['sous']=s.textes_de(l)
            x,y=s.px((l['x'],l['y'])); t=l.get('taille',80); tl=l.get('taille_nom',22)
            dy=(t*.5+tl*.8) if l.get('etiquette','dessous')=='dessous' else -(t*.5+tl*(1.6 if l.get('sous') else .8))
            dx=l.get('decalage',[0,0]); x+=dx[0]*s.W; y+=dx[1]*s.H
            s.ecrire(l['nom'],x,y+dy,tl)
            if l.get('sous'): s.ecrire(l['sous'],x,y+dy+tl*.95,tl*.52,'Cinzel.ttf','or')
        for t in s.f.get('textes',[]):
            t=dict(t); t['texte'],t['sous']=s.textes_de(t,'texte')
            s.ecrire(t['texte'],*s.px((t['x'],t['y'])),t.get('taille',40),t.get('police','CinzelDecorative-Bold.ttf'),t.get('style','grave'),t.get('espace',0))
            if t.get('sous'): s.ecrire(t['sous'],s.px((t['x'],t['y']))[0],s.px((t['x'],t['y']))[1]+t.get('taille',40)*.85,t.get('taille',40)*.42,'Cinzel.ttf',t.get('style','grave'),1)
    # ---------- cadre ----------
    def cadre(s):
        for nom,coin,k in (('_coin_hg','hg',1.25),('_coin_bd','bd',1.25)):
            c=cv2.imread(os.path.join(SPR,nom+'.png')); c=cv2.resize(c,None,fx=k,fy=k); h,w=c.shape[:2]
            y,x=np.mgrid[0:h,0:w]/np.array([h,w]).reshape(2,1,1); dd=(x+y) if coin=='hg' else (2-x-y)
            a=np.clip((1.05-dd)/.35,0,1)
            im=Image.fromarray(np.dstack([cv2.cvtColor(c,cv2.COLOR_BGR2RGB),(a*255).astype(np.uint8)]))
            s.P.alpha_composite(im,(0,0) if coin=='hg' else (s.W-w,s.H-h))
        T=s.f.get('titre')
        if T:
            b=cv2.imread(os.path.join(SPR,'_banniere.png')); bh,bw=b.shape[:2]
            m=np.zeros((bh,bw),np.float32); cv2.rectangle(m,(100,8),(575,74),1,-1)
            cv2.ellipse(m,(55,60),(55,28),0,0,360,1,-1); cv2.ellipse(m,(615,60),(55,28),0,0,360,1,-1); m=cv2.GaussianBlur(m,(0,0),3)
            k=T.get('echelle',1.3)
            bi=Image.fromarray(np.dstack([cv2.cvtColor(b,cv2.COLOR_BGR2RGB),(m*255).astype(np.uint8)])).resize((int(bw*k),int(bh*k)),Image.LANCZOS)
            bx,by=int(T.get('x',.5)*s.W-bi.width/2),int(T.get('y',.01)*s.H)
            sh=Image.new('RGBA',bi.size,(40,20,5,0)); sh.putalpha(bi.getchannel('A').point(lambda v:int(v*.5)))
            s.P.alpha_composite(sh.filter(ImageFilter.GaussianBlur(6)),(bx+5,by+7)); s.P.alpha_composite(bi,(bx,by))
            tx,so=s.textes_de(T,'texte')
            s.ecrire(tx,bx+bi.width/2,by+(40 if so else 46)*k,(30 if so else 33)*k,'IMFeENsc28P.ttf','encre')
            if so: s.ecrire(so,bx+bi.width/2,by+64*k,13*k,'Cinzel.ttf','encre')
    # ---------- passe finale ----------
    def finition(s):
        a=cv2.cvtColor(np.array(s.P.convert('RGB')),cv2.COLOR_RGB2BGR).astype(np.float32)
        # grain de papier et fibres, appliqués partout pour unifier
        g=s.fbm(500,(6,3,2),(1,.7,.5)); fib=cv2.GaussianBlur(s.np.random((s.H,s.W)).astype(np.float32),(0,0),sigmaX=6,sigmaY=.6)
        fib=(fib-fib.mean())/fib.std()
        sp=s.fbm(900,(10,4,2),(1,.6,.4))
        a*= (0.90+0.14*g[...,None]+0.004*fib[...,None])*(0.94+0.1*sp[...,None])
        # léger flou pour fondre le vectoriel dans la peinture, puis netteté douce
        b=cv2.GaussianBlur(a,(0,0),0.55); a=cv2.addWeighted(b,1.3,cv2.GaussianBlur(b,(0,0),2.5),-.3,0)
        # transfert des couleurs vers la carte de référence
        ref=s.f.get('reference')
        if ref and os.path.exists(os.path.join(ICI,ref)):
            R=cv2.cvtColor(cv2.imread(os.path.join(ICI,ref)),cv2.COLOR_BGR2LAB).astype(np.float32)
            L=cv2.cvtColor(np.clip(a,0,255).astype(np.uint8),cv2.COLOR_BGR2LAB).astype(np.float32)
            k=s.f.get('force_reference',.35)
            for c in range(3):
                m1,s1=L[...,c].mean(),L[...,c].std(); m2,s2=R[...,c].mean(),R[...,c].std()
                L[...,c]=L[...,c]*(1-k)+((L[...,c]-m1)*(s2/s1)+m2)*k
            a=cv2.cvtColor(np.clip(L,0,255).astype(np.uint8),cv2.COLOR_LAB2BGR).astype(np.float32)
        # vignette
        v=np.clip(1-((s.X-.5)**2+(s.Y-.5)**2)*.5,0,1); a*=v[...,None]**.6
        s.final=np.clip(a,0,255).astype(np.uint8)
    def rendre(s,sortie,mode='complet',fond=None):
        """mode : complet ; plan (terrain au trait) ; plan_ia (terrain sans traits ni routes + carte des hauteurs, pour la peinture IA) ;
        habiller (monuments, noms et cadre posés sur l'image peinte `fond`)."""
        s.mode=mode
        if mode=='habiller':
            img=cv2.imread(fond); img=cv2.resize(img,(s.W,s.H),interpolation=cv2.INTER_LANCZOS4)
            if getattr(s,'style',False):
                from style import styliser; img=styliser(img)
            s.img=img.astype(np.float32)
            s.papier_bord_seul()
            if getattr(s,'eau',False):   # redessine clairières, eau, routes et falaises par-dessus l'image peinte
                s.clairieres(); s.rivieres(); s.routes(); s.falaises()
        else:
            s.papier(); s.zones(); s.reserver_lieux(); s.rivieres()
            if mode!='plan_ia': s.routes(); s.falaises()
            s.relief(); s.bords_brules()
        s.pil()
        if mode not in ('plan','plan_ia'):
            s.lieux(); s.etiquettes(); s.cadre()
        if mode=='habiller':
            s.final=cv2.cvtColor(np.array(s.P.convert('RGB')),cv2.COLOR_RGB2BGR)
            if getattr(s,'style',False):
                from style import grain_final; s.final=grain_final(s.final)
        else:
            s.finition()
        cv2.imwrite(sortie,s.final,[cv2.IMWRITE_JPEG_QUALITY,93])
        if mode=='plan_ia':
            cv2.imwrite(os.path.splitext(sortie)[0]+'-hauteurs.png',s.hauteurs)
            # masque des forêts (blanc), rivières et lacs exclus : pour repeindre les forêts seules
            fo=np.zeros((s.H,s.W),np.float32)
            for i,z in enumerate(s.f.get('zones',[])):
                if z.get('feuillage') or z.get('sans_relief'): fo=np.maximum(fo,s.masque_poly(z['forme'],z.get('deforme',45),z.get('flou',14),200+i*13))
            fo=np.clip((fo-.35)/.3,0,1)
            if hasattr(s,'interdit_eau'): fo*=1-cv2.GaussianBlur(cv2.dilate(s.interdit_eau.astype(np.float32),np.ones((15,15))),(0,0),3)
            cv2.imwrite(os.path.splitext(sortie)[0]+'-forets.png',(np.clip(fo,0,1)*255).astype(np.uint8))
        if mode not in ('plan','plan_ia'):
            json.dump(s.reperes,open(os.path.splitext(sortie)[0]+'-reperes.json','w',encoding='utf-8'),ensure_ascii=False,indent=1)
    def papier_bord_seul(s):
        s.n2=s.fbm(50,(80,30,12,5),(1,.6,.4,.3))
        edge=np.minimum.reduce([s.X*s.W,(1-s.X)*s.W,s.Y*s.H,(1-s.Y)*s.H])/s.W
        s.bord=edge+(s.fbm(9,(60,20,8),(1,.5,.3))-.5)*.035
if __name__=='__main__':
    import argparse
    ap=argparse.ArgumentParser(description='Générateur de cartes Lorecraft')
    ap.add_argument('fiche'); ap.add_argument('sortie')
    ap.add_argument('--mode',choices=['complet','plan','plan_ia','habiller'],default='complet')
    ap.add_argument('--fond',help="image peinte à habiller (mode habiller)")
    ap.add_argument('--langue',choices=['bi','fr','en'],default='bi',help="noms : bilingue, français ou anglais")
    ap.add_argument('--style',action='store_true',help="retouche le fond peint dans le style de la carte originale (mode habiller)")
    ap.add_argument('--eau',action='store_true',help="redessine rivières et lacs sur l'image peinte (mode habiller)")
    a=ap.parse_args()
    k=Carte(charger(a.fiche)); k.eau=a.eau; k.style=a.style; k.langue=a.langue; k.rendre(a.sortie,a.mode,a.fond)
