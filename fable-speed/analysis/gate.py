import json,glob,math,sys
import numpy as np
S=[]
for f in sorted(glob.glob(sys.argv[1]+'/*.json')):
    if 'sync' in f: continue
    d=json.load(open(f))
    for s in d['searches']:
        s['file']=f.split('/')[-1]; S.append(s)
tot=sum(s['ms'] for s in S); totp=sum(s['playouts'] for s in S)
print('searches',len(S),'time %.0f s'%(tot/1000),'playouts',totp)
r1=sum(len(r['rows'])*len(r['alive']) for s in S for r in s['rounds'][1:])
print('playouts in the second round: %.2f of all'%(r1/totp))
print('searches where the planner choice stood: %d/%d'%(sum(1 for s in S if s['pick']==0),len(S)))
for probe in (2,3):
  for delta in (0.0,0.02,0.05):
    saved=0; flips=0; gated=0; savedp=0
    for s in S:
        r0=np.array(s['rounds'][0]['rows']); n=r0.shape[1]
        d=r0[:probe,1:]-r0[:probe,[0]]
        if np.all(np.abs(d.mean(axis=0))<=delta+1e-12):
            gated+=1
            keep=probe*n
            savedp+=s['playouts']-keep
            saved+=s['ms']*(1-keep/s['playouts'])
            if s['pick']!=0: flips+=1
    print(f'probe {probe} samples, stop when every rival mean is within {delta:.2f} of the planner choice: gated {gated}/{len(S)} searches, playouts saved {savedp/totp:.2f}, time saved {saved/tot:.2f}, of gated searches the full search had overruled the planner in {flips}')
# rule: after round 0 (8 samples), stop if no rival beats baseline mean
saved=0; flips=0; gated=0
for s in S:
    if len(s['rounds'])<2: continue
    r0=np.array(s['rounds'][0]['rows']); d=(r0[:,1:]-r0[:,[0]]).mean(axis=0)
    if np.all(d<=1e-12):
        gated+=1; p0=r0.size; saved+=s['ms']*(1-p0/s['playouts']); flips+= s['pick']!=0
print(f'after round 0, stop when no rival leads the planner choice: applies to {gated} two-round searches, time saved {saved/tot:.2f}, full search had overruled in {flips}')
# low-stakes share by kind
low=sum(s['ms'] for s in S if s.get('meta') and all(m['kind'] in('reposition','stand-up') for m in s['meta']))
print('time in declaration searches whose shortlist is only reposition/stand-up: %.2f'%(low/tot))
