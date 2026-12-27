import json,numpy as np
from feats import build
j=json.load(open("ts.json")); T=np.array(j["rows"]); x=np.fromfile("truth-h1/sevens/w0/X.u8",np.uint8).reshape(-1,1001)[:len(T)]
n,E=build(x); print("same names",n==j["names"]); E=E[:, [n.index(a) for a in j["names"]]]; d=np.abs(E-T)
for i,a in enumerate(j["names"]):
    if d[:,i].max()>1e-3: print(a,"differs on",int((d[:,i]>1e-3).sum()),"of",len(T),"max",d[:,i].max())
print("rows",len(T),"worst",d.max())
