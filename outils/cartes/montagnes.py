import cairocffi as cairo, math, random
import numpy as np
BRUN=(0.46,0.30,0.17); BRUN_F=(0.30,0.18,0.09); TAN=(0.72,0.58,0.42)
NEIGE=(0.91,0.90,0.92); NEIGE2=(0.70,0.69,0.75); OMBRE=(0.50,0.40,0.32)
def poly(ctx,pts):
    ctx.move_to(*pts[0])
    for p in pts[1:]: ctx.line_to(*p)
def lisse(pts,n=4):
    """Chaikin : adoucit une ligne brisée."""
    for _ in range(n):
        out=[pts[0]]
        for a,b in zip(pts,pts[1:]): out+= [(a[0]*.75+b[0]*.25,a[1]*.75+b[1]*.25),(a[0]*.25+b[0]*.75,a[1]*.25+b[1]*.75)]
        out.append(pts[-1]); pts=out
    return pts
def pinceau(ctx,pts,larg,col,a=1.0,r=None,effile=(0.15,0.15)):
    """Coup de pinceau : polygone de largeur variable, effilé aux deux bouts."""
    pts=lisse(pts,2); n=len(pts)
    if n<2: return
    G=[];D=[]
    for i,p in enumerate(pts):
        q0=pts[max(0,i-1)]; q1=pts[min(n-1,i+1)]; dx,dy=q1[0]-q0[0],q1[1]-q0[1]; L=math.hypot(dx,dy) or 1
        nx,ny=-dy/L,dx/L; t=i/(n-1)
        w=larg*min(1,t/effile[0] if effile[0] else 1,(1-t)/effile[1] if effile[1] else 1)
        if r: w*=r.uniform(.8,1.15)
        G.append((p[0]+nx*w/2,p[1]+ny*w/2)); D.append((p[0]-nx*w/2,p[1]-ny*w/2))
    poly(ctx,G+D[::-1]); ctx.close_path(); ctx.set_source_rgba(*col,a); ctx.fill()
def jag(p,q,n,amp,r):
    out=[p]
    for k in range(1,n):
        t=k/n; out.append((p[0]+(q[0]-p[0])*t+r.uniform(-amp,amp)*.4, p[1]+(q[1]-p[1])*t+r.uniform(-amp,amp)))
    out.append(q); return out
FORMES=(('pic',.44),('jumeaux',.26),('plateau',.14),('aiguille',.08),('colline',.08))
def choisir_forme(r):
    t=r.random(); c=0
    for f,p in FORMES:
        c+=p
        if t<c: return f
    return 'pic'
def crete(forme,x,y,w,r):
    """Renvoie (ligne de crête, indice du sommet principal, hauteur)."""
    L=(x-w/2,y+r.uniform(-.04,.04)*w); R=(x+w/2,y+r.uniform(0,.08)*w)
    if forme=='jumeaux':
        h=w*r.uniform(.32,.5); p1=(x-w*r.uniform(.12,.22),y-h); p2=(x+w*r.uniform(.1,.2),y-h*r.uniform(.7,.9))
        col=((p1[0]+p2[0])/2,y-h*r.uniform(.35,.5))
        pts=jag(L,p1,4,w*.04,r)+jag(p1,col,3,w*.03,r)[1:]+jag(col,p2,3,w*.03,r)[1:]+jag(p2,R,4,w*.045,r)[1:]
        return pts,pts.index(p1),h
    if forme=='plateau':
        h=w*r.uniform(.22,.32); a=(x-w*r.uniform(.22,.3),y-h); b=(x+w*r.uniform(.18,.28),y-h*r.uniform(.92,1.0))
        haut=[a]+[(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t+r.uniform(-1.5,1.5)) for t in (.25,.5,.75)]+[b]
        pts=jag(L,a,3,w*.03,r)+haut[1:]+jag(b,R,3,w*.03,r)[1:]
        return pts,pts.index(a),h
    if forme=='aiguille':
        w2=w*.7; h=w*r.uniform(.45,.6); L=(x-w2/2,L[1]); R=(x+w2/2,R[1]); p=(x+r.uniform(-.08,.08)*w2,y-h)
        pts=jag(L,p,5,w2*.04,r)+jag(p,R,5,w2*.05,r)[1:]
        return pts,pts.index(p),h
    if forme=='colline':
        h=w*r.uniform(.12,.2); pts=[]; b=r.uniform(.3,.7)
        for t in np.linspace(0,1,13):
            bosse=math.sin(math.pi*t)**1.2*(1+.35*math.sin(2*math.pi*(t-b)))
            pts.append((L[0]+(R[0]-L[0])*t, L[1]+(R[1]-L[1])*t - h*bosse + r.uniform(-2,2)))
        i=min(range(len(pts)),key=lambda j:pts[j][1]); return pts,i,h
    h=w*r.uniform(.28,.5); p=(x+r.uniform(-.2,.12)*w,y-h)
    right=jag(p,R,6,w*.05,r)
    if r.random()<.55:
        i=len(right)//2; right[i]=(right[i][0],right[i][1]-w*r.uniform(.05,.12))
    pts=jag(L,p,5,w*.045,r)+right[1:]
    return pts,pts.index(p),h
def montagne(ctx,x,y,w,r,k=1.0,_sub=False,forme=None):
    forme=forme or choisir_forme(r)
    if not _sub and forme in ('pic','jumeaux','aiguille') and r.random()<.5:
        montagne(ctx,x+r.uniform(-.4,.4)*w,y-w*r.uniform(.12,.22),w*r.uniform(.55,.8),r,k*.8,True,'pic')
    ridge,ip,h=crete(forme,x,y,w,r); px,py=ridge[ip]
    left=ridge[:ip+1]; right=ridge[ip:]
    neige=forme!='colline'
    bas=[(p[0]+(x-p[0])*.06,p[1]+h*r.uniform(.6,.85)) for p in reversed(ridge)]
    g=cairo.LinearGradient(0,py,0,y+h*.4)
    if neige:
        g.add_color_stop_rgba(0,*NEIGE,.97); g.add_color_stop_rgba(.4,*NEIGE,.9); g.add_color_stop_rgba(.75,*NEIGE2,.55); g.add_color_stop_rgba(1,*NEIGE2,0)
    else:   # colline : herbe sèche / terre
        g.add_color_stop_rgba(0,*TAN,.75); g.add_color_stop_rgba(.6,*TAN,.45); g.add_color_stop_rgba(1,*TAN,0)
    poly(ctx,ridge); [ctx.line_to(*p) for p in bas]; ctx.close_path(); ctx.set_source(g); ctx.fill()
    # versant droit ombré
    sh=[(p[0]-w*.02,p[1]+h*r.uniform(.35,.5)) for p in right]
    g=cairo.LinearGradient(px,py,px+w*.3,py+h*.6); g.add_color_stop_rgba(0,*OMBRE,.45); g.add_color_stop_rgba(1,*OMBRE,0)
    poly(ctx,right); [ctx.line_to(*p) for p in reversed(sh)]; ctx.close_path(); ctx.set_source(g); ctx.fill()
    if forme=='plateau':   # parois verticales hachurées sous le plateau
        for i in range(r.randint(5,8)):
            t=r.uniform(.05,.95); j=int(t*(len(ridge)-1)); a0=ridge[j]
            pinceau(ctx,[a0,(a0[0]+r.uniform(-1,1),a0[1]+h*r.uniform(.35,.7))],2.2*k,BRUN,.7,None,(0,.8))
    # strates (écailles)
    if forme!='colline':
        for d in range(r.randint(1,2)):
            dd=h*(.22+.2*d); a=r.uniform(.15,.35); b=r.uniform(.6,.9)
            seg=[(p[0]+(px-p[0])*.1, p[1]+dd+r.uniform(-1,1)) for p in ridge]
            i0,i1=int(a*len(seg)),int(b*len(seg)); s2=seg[i0:i1]
            if len(s2)>2: pinceau(ctx,s2,2.4*k,BRUN,.6,r)
    # ravines du versant gauche
    for _ in range(r.randint(1,3) if forme!='colline' else r.randint(0,1)):
        i=r.randint(1,max(1,ip)); a0=left[min(i,len(left)-1)]; L2=r.uniform(.15,.32)*w; ang=math.radians(r.uniform(55,80))
        b0=(a0[0]+math.cos(ang)*L2*.5,a0[1]+math.sin(ang)*L2)
        pinceau(ctx,[a0,((a0[0]+b0[0])/2+r.uniform(-2,2),(a0[1]+b0[1])/2),b0],2.4*k,BRUN,.75,None,(0,.9))
    # crête
    e=.6 if forme=='colline' else 1.0
    pinceau(ctx,[(p[0],p[1]+2.2*k) for p in ridge],4.5*k*e,TAN,.55,r)
    pinceau(ctx,ridge,5.2*k*e,BRUN,.95,r,(.12,.18))
    pinceau(ctx,[(p[0],p[1]-1.0*k) for p in ridge],1.8*k*e,BRUN_F,.85,r,(.2,.25))
def chaine(ctx,pts,largeur,densite,taille,r,k=1.0):
    seg=[]
    for i in range(len(pts)-1):
        a,b=pts[i],pts[i+1]; d=math.dist(a,b); n=max(1,int(d/(taille*.35)*densite))
        for j in range(n):
            t=(j+r.random())/n; seg.append((a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t))
    out=[]
    for (x,y) in seg:
        for _ in range(2): out.append((x+r.gauss(0,largeur*.3),y+r.gauss(0,largeur*.5),taille*r.uniform(.7,1.25)))
    return out
if __name__=='__main__':
    W,H=700,400; s=cairo.ImageSurface(cairo.FORMAT_ARGB32,W,H); c=cairo.Context(s)
    c.set_source_rgb(.78,.74,.80); c.paint()
    r=random.Random(3); ms=chaine(c,[(30,120),(350,100),(680,150)],80,1,90,r)+chaine(c,[(30,320),(680,300)],80,1,90,r)
    for x,y,t in sorted(ms,key=lambda m:m[1]): montagne(c,x,y,t,r,t/90)
    s.write_to_png('test_m.png')
