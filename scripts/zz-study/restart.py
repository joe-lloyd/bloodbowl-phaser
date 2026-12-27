src=open("fit_game.py").read().split("keep=~over")[0]; exec(src)
keep=~over; allr=np.where(drive&~over&(hl<1),recv*hl,0)
def go(M_,nm):
    def solve(rows,ridge=1000.0):
        r=ri[rows]; A=M_[rows]; t=half[rows]; n=np.maximum(np.bincount(r,minlength=len(R)),1)
        D=np.column_stack([A[:,c]-(np.bincount(r,A[:,c],minlength=len(R))/n)[r] for c in range(A.shape[1])]); y=t-(np.bincount(r,t,minlength=len(R))/n)[r]
        sd=D.std(0); use=sd>1e-9; D=D[:,use]/sd[use]; w=np.zeros(A.shape[1]); w[use]=np.linalg.solve(D.T@D+ridge*np.eye(use.sum()),D.T@y)/sd[use]; return w,float((t-A@w).mean())
    s=np.zeros(len(half))
    for f in range(5):
        w,b=solve(keep&(fold!=f)); te=fold==f; s[te]=np.where(over[te],lead[te],M_[te]@w+b)
    w,b=solve(keep); g=lambda n:w[cn.index(n)]
    print(f"{nm:44s} explains {r2(s)[0]:.5f}; drives only err {np.sqrt(np.mean((dem(s)[:,0]-dem(half)[:,0])[drive&keep]**2)):.4f}; lead {g('lead'):.3f} turns {g('turns'):+.3f} driveOver {g('driveOver'):+.3f} restart {w[-1]:+.3f}; best of 10 against today %+.3f +- %.3f"%paired(cut,s,10)[:2]); return s
A=M.copy(); go(A,"as is")
B=M.copy(); B[:,cn.index("turns")]=0; go(B,"no turns term")
C=B.copy(); C[:,-1]=allr; go(C,"no turns term, restart in both halves")
Dm=M.copy(); Dm[:,-1]=allr; go(Dm,"turns term, restart in both halves")
d=drive&keep; print("drives by who receives and half:"); 
for h in (0,1):
    for rc in (-1,0,1):
        q=d&(K[:,6]==h)&(recv==rc); print("  half",h+1,"receives",{-1:"them",0:"nobody",1:"us"}[rc],int(q.sum()),"lead then %.2f, at half time %.2f, turns left %.2f, 'turns' %.2f"%(lead[q].mean(),half[q].mean(),hl[q].mean()*6,f_("turns")[q].mean()*6) if q.sum() else "")
