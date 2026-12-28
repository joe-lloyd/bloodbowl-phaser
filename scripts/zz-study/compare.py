import sys; files=sys.argv[1:]; sys.argv=["compare","."]; src=open("rich.py").read().split("print(\"\\nshare of the half-time")[0]; exec(src)
tail=open("rich.py").read(); exec("def paired"+tail.split("def paired")[1].split("for w in (4,10)")[0])
key=lambda k:k[:,0].astype(np.int64)*10**9+k[:,1]*10**8+k[:,2]*10**4+k[:,3]*100+k[:,4]
mine=key(K.astype(np.int64)); cand={}
s,*_=fitted(np.column_stack([base,E]),half,1000); cand["richer linear"]=s
for f in files:
    z=np.load(f+".npz"); o=np.argsort(key(z["K"].astype(np.int64))); ks=key(z["K"].astype(np.int64))[o]; at=np.searchsorted(ks,mine); at=np.minimum(at,len(ks)-1)
    if (ks[at]!=mine).any(): print(f,"covers",np.mean(ks[at]==mine)); continue
    cand[f]=z["p"].mean(0)[o][at].astype(np.float64)
nets=[c for c in cand if c!="richer linear"]
if nets: cand["net + linear"]=sum(dem(cand[n])[:,0] for n in nets)/len(nets)*.5+.5*dem(cand["richer linear"])[:,0]
print(f"{len(half)} rows, {len(roots)} positions, {len(np.unique(gid))} games")
print("%-16s explained  "%""+"  ".join(f"best of {w:2d} against today" for w in (2,4,6,10)))
print(f"{'today':16s} {r2(cut)[0] if 0 else 0:.0f}") if 0 else None
def ex(s):
    x=dem(s)[:,0];t=dem(half)[:,0];b=(x@t)/(x@x);return 1-((t-b*x)**2).sum()/(t@t)
print(f"{'today':16s} {ex(cut):.4f}")
for n,s in cand.items(): print(f"{n:16s} {ex(s):.4f}   "+"   ".join("%+.3f +- %.3f"%paired(cut,s,w)[:2] for w in (2,4,6,10)))
for n,s in [("today",cut)]+list(cand.items()): show(n,s,truth=half,wides=(4,10))
