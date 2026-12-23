import yaml, html, base64, os
cfg=yaml.safe_load(open('stack.yaml'))
NW,NH,GX,GY,PAD=150,96,84,52,44
nodes={n['id']:n for n in cfg['nodes']}
cols=max(n['col'] for n in cfg['nodes'])+1; rows=max(n['row'] for n in cfg['nodes'])+1
W=PAD*2+cols*NW+(cols-1)*GX; H=PAD*2+40+rows*NH+(rows-1)*GY
def pos(n): return PAD+n['col']*(NW+GX), PAD+40+n['row']*(NH+GY)
out=[f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="sans-serif">',
f'<rect width="{W}" height="{H}" rx="20" fill="#ffffff"/>',
f'<text x="{PAD}" y="{PAD+6}" fill="#111827" font-size="20" font-weight="700">{html.escape(cfg["title"])}</text>']
for g in cfg.get('groups',[]):
    ms=[n for n in cfg['nodes'] if n.get('group')==g['id']]
    xs=[pos(n)[0] for n in ms]; ys=[pos(n)[1] for n in ms]
    x0,y0=min(xs)-18,min(ys)-34; x1=max(xs)+NW+18; y1=max(ys)+NH+18
    out.append(f'<rect x="{x0}" y="{y0}" width="{x1-x0}" height="{y1-y0}" rx="10" fill="none" stroke="#1e3a5f" stroke-dasharray="5 4"/>')
    out.append(f'<text x="{x0+10}" y="{y0+20}" fill="#1e3a5f" font-size="14" font-weight="700">{html.escape(g["label"])}</text>')
for e in cfg['edges']:
    a,b=nodes[e['from']],nodes[e['to']]; ax,ay=pos(a); bx,by=pos(b)
    if b['col']>a['col']: x1,y1,x2,y2=ax+NW,ay+NH/2,bx,by+NH/2
    elif b['row']<a['row']: x1,y1,x2,y2=ax+NW/2,ay,bx+NW/2,by+NH
    else: x1,y1,x2,y2=ax+NW/2,ay+NH,bx+NW/2,by
    m=' marker-start="url(#a)"' if e.get('both') else ''
    if y1!=y2 and x1!=x2:
        mx=(x1+x2)/2
        d=f'M{x1} {y1} H{mx} V{y2} H{x2}'
    else:
        d=f'M{x1} {y1} L{x2} {y2}'
    out.append(f'<path d="{d}" fill="none" stroke="#7d8aa0" stroke-width="1.2" marker-end="url(#a)"{m}/>')
for n in cfg['nodes']:
    x,y=pos(n)
    dark = 'group' not in n and n['col']==0
    fill='#16283f' if dark else '#ffffff'; tc='#ffffff' if dark else '#111827'
    out.append(f'<rect x="{x}" y="{y}" width="{NW}" height="{NH}" rx="8" fill="{fill}" stroke="#1e3a5f" stroke-width="1.6"/>')
    icon=n.get('icon')
    if icon and os.path.exists(f'icon-{icon}.svg'):
        b64=base64.b64encode(open(f'icon-{icon}.svg','rb').read()).decode()
        out.append(f'<image x="{x+NW/2-26}" y="{y+12}" width="52" height="52" href="data:image/svg+xml;base64,{b64}"/>')
        out.append(f'<text x="{x+NW/2}" y="{y+84}" fill="{tc}" font-size="13" font-weight="600" text-anchor="middle">{html.escape(n["label"])}</text>')
    else:
        out.append(f'<text x="{x+NW/2}" y="{y+NH/2+5}" fill="{tc}" font-size="14" font-weight="600" text-anchor="middle">{html.escape(n["label"])}</text>')
out.append('<defs><marker id="a" markerWidth="9" markerHeight="9" refX="7" refY="4.5" orient="auto-start-reverse"><path d="M0 0 L9 4.5 L0 9 z" fill="#1e3a5f"/></marker></defs></svg>')
open('stack.svg','w').write('\n'.join(out)); print('ok',W,H)
