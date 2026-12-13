frame()
def hills(x,y):
    if kind=='keep':
        mesa(x,y,rand(6,23),rand(5,12))
    elif kind=='bloom':
        island(x,y,rand(3,8))
        if R.random()<.33:pavilion(x,y)
    elif kind in ('fair','bloodbowl'):
        for i in range(3):house(x+i*8,y,rand(5,11))
    elif kind=='crypt':
        for i in range(7):cypress(x+rand(-6,6),y+rand(-6,6),rand(5,14))
        if R.random()<.34:chapel(x,y)
    else:
        h=rand(-6,13)
        outcrop(x,y,h,rand(3,8))
        if magic:shards(x,y,h,rand(1,2))
        if abyss and R.random()<.17:pylon(x,y,h+5)

for i in range(-10,11):
    for j in range(-11,12):
        x,y=i*24+rand(-3,3),j*19+rand(-3,3)
        sx=ox+(x+y)*25/sqrt(2)-width/2
        sy=oy+(x-y)*12.5/sqrt(2)-height/2
        if abs(sx)>3600 or abs(sy)>3710:continue
        if abs(sx)<width/2+435 and -height/2-270<sy<height/2+647:continue
        hills(x,y)
