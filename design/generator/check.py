import re,sys
void={'meta','link','br','input','img','hr','source','col','area','base','wbr'}
for f in sys.argv[1:]:
    s=open(f).read()
    if '{{' in s: print(f,'HAS {{')
    s=re.sub(r'<script.*?</script>','',s,flags=re.S); s=re.sub(r'<style>.*?</style>','',s,flags=re.S)
    st=[];bad=0
    for m in re.finditer(r'<(/?)([a-zA-Z][\w-]*)([^>]*)>',s):
        c,tag,rest=m.groups(); tag=tag.lower()
        if tag in void: continue
        if c:
            if st and st[-1]==tag: st.pop()
            else: bad=1; print(f,'MISMATCH',tag,st[-4:]); break
        else: st.append(tag)
    if st or bad: print(f,'left',st[:4])
    ids=re.findall(r' id="([^"]+)"',s); d={i for i in ids if ids.count(i)>1}
    if d: print(f,'dup ids',d)
print('checked',len(sys.argv)-1)
