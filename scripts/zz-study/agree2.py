import json,base64,numpy as np
from feats import build
j=json.load(open("bf.json")); m=["ballpos","ours_hit","ours_reach","ours_canmake","ours_dodge","ours_near3","ours_front","theirs_goalside","prone_them","loose_ourtz","loose_score","loose_ourscore","loose_near"]
for t,d in j["out"].items():
    T=np.array(d["rows"],float); x=np.array([np.frombuffer(base64.b64decode(b),np.uint8) for b in d["x"]]); n,E=build(x); E=E[:,[n.index(a) for a in m]]; dd=np.abs(E-T)
    print(t,len(T),"boards; worst",round(dd.max(),6),[ (a,int((dd[:,i]>1e-4).sum())) for i,a in enumerate(j["names"]) if dd[:,i].max()>1e-4])
