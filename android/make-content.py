"""Sign an ABK local-content bundle; the private key must never leave private storage."""
import io, pathlib, struct, subprocess, sys, zipfile
root=pathlib.Path(sys.argv[1])
version=int(sys.argv[2])
out=pathlib.Path(sys.argv[3])
key=pathlib.Path(sys.argv[4])
names="index.html ride.css ride.js leaflet.js leaflet.css sql-wasm.js sql-wasm.wasm city-map.js region-map.js demo-core.js osm-notice.txt leaflet-license.txt sql-js-license.txt".split()
blob=io.BytesIO()
with zipfile.ZipFile(blob,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as f:
 for name in names:
  meta=zipfile.ZipInfo(name,date_time=(2020,1,1,0,0,0))
  meta.compress_type=zipfile.ZIP_DEFLATED
  f.writestr(meta,(root/name).read_bytes())
payload=b'ABK1'+struct.pack('>Q',version)+blob.getvalue()
sig=subprocess.run(['openssl','dgst','-sha256','-sign',str(key)],input=payload,capture_output=True,check=True).stdout
if len(payload)+len(sig)>2_000_000 or len(sig)!=384:raise ValueError('Invalid content size or signing key size')
out.write_bytes(payload+sig)
