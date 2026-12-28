import sys; src=open("rich.py").read().split('print("\\nshare of the half-time')[0]; exec(src)
M=np.column_stack([base,E]); nn=bn+en; use=M.std(0)>1e-9; M=M[:,use]; nn=[n for n,u in zip(nn,use) if u]
D=dem(M); sd=D.std(0)+1e-9; D/=sd; t=dem(half)[:,0]; RID=1000.0
XX=[D[fold==f].T@D[fold==f] for f in range(5)]; XY=[D[fold==f].T@t[fold==f] for f in range(5)]; TT=t@t; A=sum(XX); Bv=sum(XY)
def score(ix,rid=RID):
    ix=np.array(ix); sse=0
    for f in range(5):
        a=(A-XX[f])[np.ix_(ix,ix)]+rid*np.eye(len(ix)); w=np.linalg.solve(a,(Bv-XY[f])[ix]); sse+=-2*w@XY[f][ix]+w@XX[f][np.ix_(ix,ix)]@w
    return -sse/TT
base_ix=[nn.index(n) for n in nn if n in bn]; cur=list(base_ix); print(f"base {len(cur)} {score(cur):.4f}; everything {score(range(len(nn))):.4f}")
for step in range(28):
    best=max((score(cur+[j]),j) for j in range(len(nn)) if j not in cur); cur.append(best[1]); print(f"+ {nn[best[1]]:16s} {best[0]:.4f}")
keep=list(cur)
print("\ndrop what adds nothing")
while len(keep)>14:
    s,j=max((score([k for k in keep if k!=j]),j) for j in keep); 
    if s<score(keep)-0.00004: break
    keep.remove(j); print(f"- {nn[j]:16s} {s:.4f} ({len(keep)} left)")
print("left:",[nn[k] for k in keep],round(score(keep),4))
P=M/sd; pred=np.zeros(len(t)); W=[]
for f in range(5):
    ix=np.array(keep); w=np.linalg.solve((A-XX[f])[np.ix_(ix,ix)]+RID*np.eye(len(ix)),(Bv-XY[f])[ix]); W.append(w); pred[fold==f]=P[fold==f][:,ix]@w
show("small set, to half time",pred,truth=half,wides=(2,4,10))
