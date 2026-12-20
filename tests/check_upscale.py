"""Check a separate test EXE on localhost. No save is loaded or modified."""
from http.client import HTTPConnection
from io import BytesIO
from pathlib import Path
import argparse
import json
import sys
import time
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from library import ART, art_path


def run(port,all_art=False):
    def get(url, status=200, enabled=None):
        conn=HTTPConnection("127.0.0.1",port,timeout=45)
        try:
            if enabled is None:
                conn.request("GET",url)
            else:
                conn.request("POST",url,json.dumps({"enabled":enabled}),
                             {"X-Game":"reverie","Content-Type":"application/json"})
            result=conn.getresponse()
            data=result.read()
            if result.status!=status:
                raise ValueError(f"{url}: unexpected response {result.status}")
            return data
        finally:
            conn.close()

    def switch(enabled):
        return json.loads(get("/api/upscale",enabled=enabled))

    assert get("/upscale.mjs")
    assert not switch(False)["ready"]
    get("/upscale/101403.png",503)
    get("/upscale/000000.png",404)
    start=time.perf_counter()
    info=switch(True)
    assert info["ready"] and info["scale"]==2, info
    print("Device",info,"startup %.2fs"%(time.perf_counter()-start),flush=True)
    try:
        portraits=sorted(ART) if all_art else ["101403","100102","100103","101405"]
        for i,code in enumerate(portraits,1):
            data=get("/upscale/"+code+".png")
            original=get("/media/"+art_path(code))
            with Image.open(BytesIO(original)) as src,Image.open(BytesIO(data)) as dst:
                assert src.size==(1200,1200)
                assert dst.size==(2400,2400) and dst.mode=="RGBA"
                old_alpha=src.convert("RGBA").getchannel("A")
                new_alpha=dst.getchannel("A")
                assert new_alpha.getextrema()[0]==0 and new_alpha.getextrema()[1]>0
                # Bilinear coverage preserves the total opaque area within quantization.
                opaque=lambda mask:sum(level*count for level,count in enumerate(mask.histogram()))
                assert abs(opaque(new_alpha)/(4*opaque(old_alpha))-1)<.002,code
                assert sum(dst.getchannel("R").getextrema())>0
            if i in (1,len(portraits)):
                assert get("/upscale/"+code+".png")==data
            if i%25==0 or i==len(portraits):
                print(f"Checked {i}/{len(portraits)} portraits in {time.perf_counter()-start:.2f}s",flush=True)
    finally:
        assert not switch(False)["ready"]
    get("/upscale/101403.png",503)
    print("Original, upscale, alpha, cache and disable checks passed.",flush=True)


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--port",type=int,required=True)
    p.add_argument("--all",action="store_true")
    args=p.parse_args()
    run(args.port,args.all)
