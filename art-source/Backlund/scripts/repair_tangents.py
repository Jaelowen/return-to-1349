"""Give UV-degenerate stone corners an orthogonal fallback tangent after export.
This preserves all positions, indices, UVs, normals, materials and scene transforms.
"""
from pathlib import Path
import sys,struct,json,math,hashlib
_root=Path(sys.argv[sys.argv.index('--')+1]);_path=_root/'backlund-street.glb'
_data=bytearray(_path.read_bytes());_jsonlen=struct.unpack_from('<I',_data,12)[0]
_doc=json.loads(_data[20:20+_jsonlen]);_binstart=20+_jsonlen+8
_seen=set();_fixed=0
def _reader(accessor):
    a=_doc['accessors'][accessor];v=_doc['bufferViews'][a['bufferView']]
    return _binstart+v.get('byteOffset',0)+a.get('byteOffset',0),v.get('byteStride',16 if a['type']=='VEC4'else 12),a['count']
for _mesh in _doc['meshes']:
    for _primitive in _mesh['primitives']:
        _attributes=_primitive['attributes']
        if 'TANGENT'not in _attributes or _attributes['TANGENT']in _seen:continue
        _seen.add(_attributes['TANGENT']);_offset,_stride,_count=_reader(_attributes['TANGENT']);_noffset,_nstride,_=_reader(_attributes['NORMAL'])
        for _i in range(_count):
            _at=_offset+_stride*_i;_x,_y,_z,_w=struct.unpack_from('<4f',_data,_at);_length=math.sqrt(_x*_x+_y*_y+_z*_z)
            if _length>1e-8:continue
            _nx,_ny,_nz=struct.unpack_from('<3f',_data,_noffset+_nstride*_i)
            # Cross with the least parallel coordinate axis, then normalise.
            _axis=min(range(3),key=lambda k:abs((_nx,_ny,_nz)[k]))
            _t=(0,_nz,-_ny)if _axis==0 else(-_nz,0,_nx)if _axis==1 else(_ny,-_nx,0)
            _l=math.sqrt(sum(v*v for v in _t));assert _l>1e-8
            struct.pack_into('<4f',_data,_at,*[v/_l for v in _t],-1.0 if _w<0 else 1.0);_fixed+=1
_path.write_bytes(_data)
(_root/'validation'/'tangent-fix.json').write_text(json.dumps({'zero_length_tangents_repaired':_fixed,'geometry_unchanged':True,'fallback':'normal-orthogonal unit vector on UV-degenerate corners','sha256':hashlib.sha256(_data).hexdigest()},indent=2))
print('REPAIRED_TANGENTS',_fixed,flush=True)
