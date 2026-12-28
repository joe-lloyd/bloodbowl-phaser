# net.py <data root> <out.npz> [epochs] [width] [seeds]: 5 folds by game, loss on differences inside a position
import sys,json,glob,os,time
import numpy as np, torch
from torch import nn
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from feats import build
root,out=sys.argv[1:3]; EP=int(sys.argv[3]) if len(sys.argv)>3 else 30; W=int(sys.argv[4]) if len(sys.argv)>4 else 32; REP=int(sys.argv[5]) if len(sys.argv)>5 else 2
LEVEL=float(os.environ.get("LEVEL","0.15")); WD=float(os.environ.get("WD","0.05")); DROP=float(os.environ.get("DROP","0.2")); LR=float(os.environ.get("LR","0.002"))
dev="cuda" if torch.cuda.is_available() else "cpu"; torch.manual_seed(1); np.random.seed(1)
X=[];Y=[];K=[];names=None
for d in sorted(glob.glob(root+"/truth-*/*/w*")):
    if not os.path.exists(d+"/features.json"): continue
    n=json.load(open(d+"/features.json")); names=names or n
    y=np.fromfile(d+"/Y.f32",np.float32).reshape(-1,5+len(n)); k=np.fromfile(d+"/K.i32",np.int32).reshape(-1,8); x=np.fromfile(d+"/X.u8",np.uint8).reshape(-1,1001)
    m=min(len(y),len(k),len(x)); X.append(x[:m]);Y.append(y[:m]);K.append(k[:m])
X=np.concatenate(X);Y=np.concatenate(Y);K=np.concatenate(K)
gid=K[:,0].astype(np.int64)*4+K[:,1]; rid=gid*10000+K[:,2]
ok=np.isfinite(Y[:,0])&np.isfinite(Y[:,2]); R,ri=np.unique(rid,return_inverse=True); G,gi=np.unique(gid,return_inverse=True); fold=(gi*7919)%5
en,E=build(X); E=np.where((K[:,5]==1)[:,None],0,E); B=np.column_stack([Y[:,4],Y[:,5:],Y[:,3],Y[:,2]]); H=np.nan_to_num(np.column_stack([X[:,:25].astype(np.float32),B,E]).astype(np.float32))
H=(H-H.mean(0))/(H.std(0)+1e-6); H=np.clip(H,-6,6)
T=X[:,25:].reshape(-1,2,8,61).astype(np.float32); sc=np.maximum(T.reshape(-1,61).max(0),1); T/=sc
drive=(K[:,5]==1); T[drive]=0
start=K[:,7].astype(np.float32); y=np.where(ok,Y[:,0],0).astype(np.float32)
t=lambda a:torch.tensor(a).to(dev)
T,H,yy,rr,okk=t(T.astype(np.float16)),t(H),t(y),t(ri),t(ok)
class Net(nn.Module):
    def __init__(s):
        super().__init__(); s.a=nn.Sequential(nn.Linear(61,W),nn.ReLU(),nn.Linear(W,W),nn.ReLU()); s.b=nn.Sequential(nn.Linear(61,W),nn.ReLU(),nn.Linear(W,W),nn.ReLU())
        s.h=nn.Sequential(nn.Linear(4*W+H.shape[1],64),nn.ReLU(),nn.Dropout(DROP),nn.Linear(64,32),nn.ReLU(),nn.Linear(32,1)); s.lin=nn.Linear(H.shape[1],1)
        nn.init.zeros_(s.h[-1].weight); nn.init.zeros_(s.lin.weight)
    def forward(s,T,H):
        z=[]
        for f,a in ((s.a,T[:,0]),(s.b,T[:,1])):
            q=f(a)*a[:,:,:1]; z+= [q.sum(1),q.max(1).values]
        return (s.h(torch.cat(z+[H],1))+s.lin(H))[:,0]
roots=[np.flatnonzero(ri==0)]; order=np.argsort(ri,kind="stable"); b=np.flatnonzero(np.r_[True,np.diff(ri[order])!=0,True]); rows=[order[a:c] for a,c in zip(b[:-1],b[1:])]; rf=np.array([fold[r[0]] for r in rows])
oof=np.zeros((REP,len(y)),np.float32)
def dem(v,idx,n):
    s=torch.zeros(n,device=dev).index_add_(0,idx,v); c=torch.zeros(n,device=dev).index_add_(0,idx,torch.ones_like(v)); return v-(s/c)[idx]
t0=time.time()
for rep in range(REP):
    for f in range(5):
        torch.manual_seed(100*rep+f); net=Net().to(dev); tr=[r for r,q in zip(rows,rf) if q!=f]; te=np.flatnonzero(fold==f)
        opt=torch.optim.AdamW([{"params":[p for n,p in net.named_parameters() if not n.startswith("lin")]},{"params":net.lin.parameters(),"weight_decay":0.5}],lr=LR,weight_decay=WD); sch=torch.optim.lr_scheduler.CosineAnnealingLR(opt,EP)
        for ep in range(EP):
            net.train(); perm=np.random.permutation(len(tr))
            for a in range(0,len(perm),24):
                rs=[tr[i] for i in perm[a:a+24]]; idx=np.concatenate(rs); loc=np.concatenate([np.full(len(r),i) for i,r in enumerate(rs)]); i=t(idx); l=t(loc)
                p=net(T[i].float(),H[i]); w=okk[i].float(); dy=dem(yy[i],l,len(rs)); dp=dem(p,l,len(rs)); loss=((dy-dp)**2*w).mean()+LEVEL*((yy[i]-p)**2*w).mean()
                opt.zero_grad(); loss.backward(); nn.utils.clip_grad_norm_(net.parameters(),1.0); opt.step()
            sch.step()
        net.eval()
        with torch.no_grad():
            for a in range(0,len(te),20000): i=t(te[a:a+20000]); oof[rep,te[a:a+20000]]=net(T[i].float(),H[i]).cpu().numpy()
    print(f"rep {rep} {time.time()-t0:.0f}s",flush=True)
np.savez_compressed(out,p=oof,K=K)
def within(v): return v-(np.bincount(ri,v)/np.bincount(ri))[ri]
for nm,p in (("today",Y[:,2]),("net",oof.mean(0))):
    a=within(np.nan_to_num(p.astype(np.float64)));q=within(y.astype(np.float64)); bb=(a@q)/(a@a); print(f"{nm}: explained {1-((q-bb*a)**2).sum()/(q@q):.4f} slope {bb:.3f}")
