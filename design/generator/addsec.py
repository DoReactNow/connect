import json,sys
def add(note_id, text, items, cols=4, path='/home/claude/connect/project/canvas.json'):
    c=json.load(open(path))
    bottom=max(b['y']+b['h'] for b in c['boards'].values())
    y=bottom+120+300
    c['notes'][note_id]={"x":0,"y":y-300,"text":text,"kind":"title1","maxW":cols*(items[0][2]+80)-80}
    x=0; rowh=0; i=0
    for name,title,w,h,exp in items:
        if i and i%cols==0:
            y+=rowh+120; x=0; rowh=0
        e={"x":x,"y":y,"w":w,"h":h,"title":title}
        if exp: e["expand"]="fill"
        c['boards'][name+'.dc.html']=e
        if name+'.dc.html' not in c['order']: c['order'].append(name+'.dc.html')
        x+=w+80; rowh=max(rowh,h); i+=1
    json.dump(c,open(path,'w'),indent=1)
