import json,sys
for f in sys.argv[1:]:
    d=json.load(open(f))
    print(f, 'steps',d['steps'],'coachMs',round(d['coachMs']),'searches',len(d['searches']))
    tot=dict(playouts=0,ms=0,own=0,opp=0,ownC=0,oppC=0,ownE=0,oppE=0,ownX=0,oppX=0,hit=0,hitC=0,hitE=0,ghit=0,rep=0)
    for s in d['searches']:
        dec=s['ownDec']+s['oppDec']
        print(f"  {s['kind']:22s} n={s['n']} rounds={len(s['rounds'])} alive={[len(r['alive']) for r in s['rounds']]} playouts={s['playouts']:3d} ms={s['ms']:7.0f} dec/po={dec/max(1,s['playouts']):5.1f} own={s['ownDec']:5d} opp={s['oppDec']:5d} hit={s['hitDec']/max(1,dec):.2f} hitChoose={s['hitChooseMs']/max(1e-9,s['ownChooseMs']+s['oppChooseMs']):.2f} pick={s['pick']}")
        tot['playouts']+=s['playouts'];tot['ms']+=s['ms'];tot['own']+=s['ownDec'];tot['opp']+=s['oppDec'];tot['ownC']+=s['ownChooseMs'];tot['oppC']+=s['oppChooseMs'];tot['ownE']+=s['ownEnumMs'];tot['oppE']+=s['oppEnumMs'];tot['ownX']+=s['ownExecMs'];tot['oppX']+=s['oppExecMs'];tot['hit']+=s['hitDec'];tot['hitC']+=s['hitChooseMs'];tot['hitE']+=s['hitEnumMs'];tot['ghit']+=s['ghitDec'];tot['rep']+=s['replayMs']
    t=tot; dec=t['own']+t['opp']
    print(f"  TOTAL playouts={t['playouts']} searchMs={t['ms']:.0f} ms/playout={t['ms']/max(1,t['playouts']):.1f} dec={dec} dec/playout={dec/max(1,t['playouts']):.1f}")
    print(f"  time split: own choose {t['ownC']:.0f} enum {t['ownE']:.0f} exec {t['ownX']:.0f} | opp choose {t['oppC']:.0f} enum {t['oppE']:.0f} exec {t['oppX']:.0f} | replay {t['rep']:.0f}")
    print(f"  own share of decisions {t['own']/max(1,dec):.2f}; opp share of time {(t['oppC']+t['oppE']+t['oppX'])/max(1,(t['ownC']+t['oppC']+t['ownE']+t['oppE']+t['ownX']+t['oppX'])):.2f}")
    print(f"  dup-state decisions within a search: {t['hit']/max(1,dec):.3f} of decisions, {t['hitC']/max(1e-9,t['ownC']+t['oppC']):.3f} of choose time, {t['hitE']/max(1e-9,t['ownE']+t['oppE']):.3f} of enum time; across searches {t['ghit']/max(1,dec):.3f}")
