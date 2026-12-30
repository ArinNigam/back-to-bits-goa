"""Quick SVG preview of the raw OSM extract (for the lead's eyes; not part of the game)."""
import json, math, sys
d=json.load(open('research/osm/raw_overpass.json'))
els=d['elements']
LAT0,LON0=15.3911,73.8780
R=6378137.0
def proj(lon,lat):
    x=(lon-LON0)*math.cos(math.radians(LAT0))*math.pi/180*R
    y=(lat-LAT0)*math.pi/180*R
    return x,y
campus=[e for e in els if e['type']=='way' and e['id']==124552890][0]
cpoly=[proj(p['lon'],p['lat']) for p in campus['geometry']]
xs=[p[0] for p in cpoly]; ys=[p[1] for p in cpoly]
print('campus extent m: x',round(min(xs)),round(max(xs)),' y',round(min(ys)),round(max(ys)))
# area
a=0
for i in range(len(cpoly)):
    x1,y1=cpoly[i]; x2,y2=cpoly[(i+1)%len(cpoly)]
    a+=x1*y2-x2*y1
print('campus area ha',abs(a)/2/1e4,'acres',abs(a)/2/4046.86)
PAD=450
minx,maxx,miny,maxy=min(xs)-PAD,max(xs)+PAD,min(ys)-PAD,max(ys)+PAD
S=float(sys.argv[1]) if len(sys.argv)>1 else 1.6
W=(maxx-minx)*S; H=(maxy-miny)*S
def P(pt): return f"{(pt[0]-minx)*S:.1f},{(maxy-pt[1])*S:.1f}"
out=[f'<svg xmlns="http://www.w3.org/2000/svg" width="{W:.0f}" height="{H:.0f}" viewBox="0 0 {W:.0f} {H:.0f}" font-family="Helvetica" font-size="9">','<rect width="100%" height="100%" fill="#efe9dc"/>']
def poly(g,fill,stroke='none',sw=0.5,op=1):
    pts=' '.join(P(proj(p['lon'],p['lat'])) for p in g)
    out.append(f'<polygon points="{pts}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" fill-opacity="{op}"/>')
def line(g,stroke,sw,dash=None):
    pts=' '.join(P(proj(p['lon'],p['lat'])) for p in g)
    da=f' stroke-dasharray="{dash}"' if dash else ''
    out.append(f'<polyline points="{pts}" fill="none" stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round" stroke-linecap="round"{da}/>')
labels=[]
def cen(g):
    return (sum(p['lon'] for p in g)/len(g), sum(p['lat'] for p in g)/len(g))
# landuse/natural areas first
order=[]
for e in els:
    t=e.get('tags') or {}
    if e['type']=='way' and 'geometry' in e:
        g=e['geometry']
        closed=len(g)>3 and g[0]==g[-1]
        if closed and (t.get('natural') in ('wood','grassland','scrub','water','wetland','sand','beach') or t.get('landuse') or t.get('leisure') in ('garden','park','pitch','sports_centre')) and 'building' not in t:
            col={'wood':'#9cc48a','grassland':'#d8dfa8','scrub':'#bcd49a','water':'#8fc1e3','wetland':'#a9d3d3'}.get(t.get('natural'))
            if t.get('landuse'): col={'grass':'#c9e3a5','residential':'#e6dccd','forest':'#9cc48a','industrial':'#d9cfe0','religious':'#f1d6c5','construction':'#e0d5b5','farmland':'#e9e2b0','meadow':'#d1e3a8'}.get(t['landuse'],'#e4e0d0')
            if t.get('leisure')=='pitch': col='#7fcf8f'
            if t.get('leisure') in('garden','park'): col='#b5e3a0'
            if col: poly(g,col,'#7a8','0.3',0.9)
            if t.get('leisure')=='pitch': labels.append((cen(g),t.get('sport','pitch'),'#063'))
for e in els:
    t=e.get('tags') or {}
    if e['type']=='relation' and (t.get('natural') or t.get('landuse') or t.get('waterway')):
        for m in e.get('members',[]):
            if m.get('geometry') and m['type']=='way':
                line(m['geometry'],'#58a' if t.get('natural')=='water' or t.get('waterway') else '#8a8',1.2)
# roads
RW={'trunk':7,'primary':6,'secondary':5,'tertiary':4.5,'unclassified':3.5,'residential':3.5,'service':2.6,'track':2,'footway':1.2,'path':1.2,'steps':1.6,'pedestrian':2,'cycleway':1.4,'trunk_link':4,'living_street':3}
for e in els:
    t=e.get('tags') or {}
    if e['type']=='way' and 'highway' in t and 'geometry' in e:
        h=t['highway']
        col={'trunk':'#e8875a','primary':'#f0b060','secondary':'#f3d37a','footway':'#b07050','path':'#b08870','steps':'#d04040','track':'#a58a60'}.get(h,'#ffffff')
        line(e['geometry'],'#777',RW.get(h,2)*S*0.55+1)
        line(e['geometry'],col,RW.get(h,2)*S*0.55, '3,2' if h in('footway','path') else None)
        if t.get('ref') or t.get('name'):
            g=e['geometry']; mid=g[len(g)//2]
            labels.append(((mid['lon'],mid['lat']), t.get('ref') or t.get('name'), '#a30'))
    if e['type']=='way' and t.get('railway') and 'geometry' in e: line(e['geometry'],'#333',1.5,'6,3')
    if e['type']=='way' and t.get('waterway') and 'geometry' in e: line(e['geometry'],'#49c',1.5)
    if e['type']=='way' and t.get('barrier') and 'geometry' in e: line(e['geometry'],'#c0f',1.4)
# buildings
nb=0
for e in els:
    t=e.get('tags') or {}
    if 'building' in t:
        if e['type']=='way' and 'geometry' in e:
            poly(e['geometry'],'#c9a48a','#6b4a3a',0.5); nb+=1
            if t.get('name'): labels.append((cen(e['geometry']),t['name'],'#000'))
        elif e['type']=='relation':
            for m in e.get('members',[]):
                if m.get('geometry'):
                    poly(m['geometry'],'#c9a48a' if m.get('role')=='outer' else '#efe9dc','#6b4a3a',0.5)
            nb+=1
            allp=[p for m in e['members'] if m.get('geometry') and m.get('role')=='outer' for p in m['geometry']]
            if t.get('name') and allp: labels.append((cen(allp),t['name'],'#000'))
print('buildings drawn',nb)
# campus outline
pts=' '.join(P(p) for p in cpoly)
out.append(f'<polygon points="{pts}" fill="none" stroke="#d00" stroke-width="2" stroke-dasharray="8,4"/>')
# nodes: named + gates + trees
for e in els:
    t=e.get('tags') or {}
    if e['type']=='node':
        x,y=proj(e['lon'],e['lat'])
        if t.get('natural')=='tree':
            out.append(f'<circle cx="{(x-minx)*S:.1f}" cy="{(maxy-y)*S:.1f}" r="2" fill="#2a7"/>')
        if t.get('barrier') or t.get('entrance'):
            out.append(f'<circle cx="{(x-minx)*S:.1f}" cy="{(maxy-y)*S:.1f}" r="4" fill="#f0f" stroke="#000"/>')
            labels.append(((e['lon'],e['lat']),'['+(t.get('barrier') or t.get('entrance'))+']','#909'))
        if t.get('name') and not t.get('place'):
            out.append(f'<circle cx="{(x-minx)*S:.1f}" cy="{(maxy-y)*S:.1f}" r="2.5" fill="#06c"/>')
            labels.append(((e['lon'],e['lat']),t['name'],'#03a'))
for (lon,lat),txt,col in labels:
    x,y=proj(lon,lat)
    if minx<x<maxx and miny<y<maxy:
        txt=txt.replace('&','&amp;').replace('<','&lt;')
        out.append(f'<text x="{(x-minx)*S+3:.1f}" y="{(maxy-y)*S-2:.1f}" fill="{col}" stroke="#fff" stroke-width="2" paint-order="stroke">{txt}</text>')
# scale bar + north
out.append(f'<line x1="20" y1="{H-20}" x2="{20+200*S}" y2="{H-20}" stroke="#000" stroke-width="3"/><text x="20" y="{H-26}" font-size="12">200 m</text>')
out.append(f'<text x="{W-60}" y="30" font-size="16">N ↑</text>')
out.append('</svg>')
open(sys.argv[2] if len(sys.argv)>2 else 'research/osm/preview.svg','w').write('\n'.join(out))
print('svg size',round(W),round(H))
