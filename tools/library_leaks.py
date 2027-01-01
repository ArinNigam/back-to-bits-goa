# rays from a grid of standing points inside the rooms; a level or downward ray that leaves the building without touching the model = hole
import bpy, math, sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=sys.argv[sys.argv.index('--')+1])
V=[];F=[];C=[]
for o in bpy.context.scene.objects:
    if o.type!='MESH' or o.name.startswith('COL'): continue
    n=len(V); V+= [o.matrix_world@v.co for v in o.data.vertices]; F+=[tuple(n+i for i in p.vertices) for p in o.data.polygons]; C+=[o.data.materials[p.material_index].use_backface_culling for p in o.data.polygons]
t=BVHTree.FromPolygons(V,F)
F0,F1=0.45,3.85
rooms={'passage':(-23.3,-18.5,-7.8,1.0,F0),'link':(-23.9,-10.0,1.5,13.0,F0),'conf':(-30,-24,-7.7,.7,F0),'hall':(-42,-18.5,-32.3,-8.4,F0),'lounge':(-42.5,-30.8,-7.6,.6,F0),'cooler':(-18,-11,-16.8,-15.2,F0),'boys':(-17,-14.2,-14.4,-11.8,F0),'passage1':(-23.3,-18.5,-7.8,1.0,F1),'gallery':(-42,-18.5,-12.5,-8.6,F1)}
def free(p,d):
    o=p
    for _ in range(40):
        h=t.ray_cast(o,d,80)
        if h[0] is None: return True
        if not C[h[2]] or h[1].dot(d)<0: return False      # a face seen from the front, or glass
        o=h[0]+d*0.002
    return False
def out(p,d):
    q=p.copy()
    for k in range(900):
        q=p+d*(k*0.05)
        if not any(a-.35<q.x<b_+.35 and c-.35<q.y<e+.35 for a,b_,c,e,_ in BOX): break
    return q
BOX=list(rooms.values())+[(-23.3,-18.5,-9,1.6,0),(-42,-11,-17,-8,0),(-17.9,-11,-17,-8.4,0)]
tot={}
for nm,(x0,x1,y0,y1,z) in rooms.items():
    n=c=0
    for i in range(6):
        for j in range(6):
            p=Vector((x0+(x1-x0)*(i+.5)/6,y0+(y1-y0)*(j+.5)/6,z+1.6))
            h=t.ray_cast(p,Vector((0,0,-1)),2)
            if h[0] is None: continue
            for a in range(0,360,2):
                for e in (-50,-35,-25,-16,-10,-5,0,5,10,16,25,35,50):
                    A=math.radians(a+i*.3+j*.05); El=math.radians(e+j*.4)
                    d=Vector((math.cos(A)*math.cos(El),math.sin(A)*math.cos(El),math.sin(El))); n+=1
                    if free(p,d):
                        c+=1; q=out(p,d); k=(round(q.x),round(q.y),round(q.z*2)/2); tot.setdefault(k,[0,set()]); tot[k][0]+=1; tot[k][1].add(nm)
    print('LEAK',nm,n,c)
for k,v in sorted(tot.items(),key=lambda k:-k[1][0])[:40]: print('AT',k,v)
