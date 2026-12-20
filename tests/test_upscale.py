"""Numerical, service and failure-path tests for the optional portrait renderer."""
import http.client
from io import BytesIO
import json
from pathlib import Path
import struct
import sys
from tempfile import TemporaryDirectory
import threading
import unittest
from unittest.mock import patch

from library import Library, art_path
from server import GameServer
from superres import Upscaler
from superres.d3d11 import GPU
from superres.shaders import MODEL_FILE

try:
    from PIL import Image
except ImportError:
    Image = None


def half(value):
    return struct.unpack("e",struct.pack("e",value))[0]


def reference(w,h,rgba):
    """Scalar CNN oracle, including FP16 feature maps and coverage reconstruction."""
    clamp = lambda n,size: max(0,min(n,size-1))
    source = [[n/255 for n in rgba[i:i+4]] for i in range(0,len(rgba),4)]
    features = [[v*pixel[3]+0.5*(1-pixel[3]) for v in pixel[:3]] for pixel in source]
    for stage, layer in enumerate(json.loads(MODEL_FILE.read_bytes())["layers"]):
        result = []
        for y in range(h):
            for x in range(w):
                neighborhood = [features[clamp(y+dy,h)*w+clamp(x+dx,w)]
                                for dx in (-1,0,1) for dy in (-1,0,1)]
                signals = (neighborhood if stage==0 else
                           [[max(sign*v,0) for v in pixel[start:start+4]]
                            for sign in (1,-1) for start in (0,4) for pixel in neighborhood])
                channels = []
                for bias,*kernel in layer:
                    for i,b in enumerate(bias):
                        total=b+sum(value*m[k*4+i] for s,m in zip(signals,kernel,strict=True)
                                    for k,value in enumerate(s))
                        channels.append(half(total) if stage<3 else total)
                result.append(channels)
        features=result
    out = bytearray()
    for y in range(2*h):
        for x in range(2*w):
            xx,yy=x/2-0.25,y/2-0.25
            x0,y0=int(xx//1),int(yy//1)
            base=[0.0]*4
            for sx in (x0,x0+1):
                for sy in (y0,y0+1):
                    pixel=source[clamp(sy,h)*w+clamp(sx,w)]
                    coeff=(1-abs(sx-xx))*(1-abs(sy-yy))*pixel[3]
                    for i in range(3):
                        base[i]+=pixel[i]*coeff
                    base[3]+=coeff
            a=base[3]
            if a<0.5/255:
                out.extend(bytes(4))
                continue
            t=min(1,max(0,(a-.1)/.85))
            q=(x%2)+(y%2)*2
            channels=features[(y//2)*w+x//2]
            for i in range(3):
                value=base[i]/a + channels[i*4+q]*t*t*(3-2*t)
                out.append(round(min(1,max(0,value))*255))
            out.append(round(a*255))
    return bytes(out)


class GraphicsTests(unittest.TestCase):
    @unittest.skipUnless(sys.platform=="win32","Windows Direct3D")
    def test_four_pass_gpu_matches_scalar_pixels(self):
        w,h=9,7
        data=bytes(v for y in range(h) for x in range(w) for v in
                   (x*23, y*39, 255 if x<y else x, (0,16,112,236,255,255,255,255,255)[x]))
        expected=reference(w,h,data)
        # The WARP reference adapter also works in a Windows VM without a physical GPU.
        gpu=GPU(software=True)
        try:
            actual=gpu.render(w,h,data)
            self.assertEqual(len(actual),len(expected))
            errors=[abs(a-b) for a,b in zip(actual,expected)]
            self.assertLessEqual(max(errors),2)
            self.assertLessEqual(max(errors[3::4]),1)
            self.assertGreater(len(set(actual)),60)
            with self.assertRaises(ValueError):
                gpu.render(w,h,b"bad input")
        finally:
            gpu.close()

    def test_failure_does_not_require_cudnn_or_crash(self):
        calls=[]
        def unavailable():
            calls.append("shader")
            raise OSError("GPU initialization error")
        def check():
            calls.append("cuDNN")
            return None
        up=Upscaler({},gpu_factory=unavailable,probe=check)
        self.assertEqual(up.configure(False)["backend"],"smooth")
        self.assertFalse(calls)
        with self.assertLogs(level="WARNING"):
            self.assertFalse(up.configure(True)["ready"])
        self.assertEqual(calls,["cuDNN","shader"] if Image else ["cuDNN"])
        with self.assertRaises(KeyError):
            up.picture("../.env")
        up.close()


class MockAdapter:
    def __init__(self):
        self.closed=False
        self.calls=0

    def render(self,w,h,data):
        self.calls+=1
        return data*4

    def close(self):
        self.closed=True


@unittest.skipUnless(Image,"Optional Pillow decoder")
class UpscaleServiceTests(unittest.TestCase):
    def setUp(self):
        tmp=TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root=Path(tmp.name)
        self.file=root/art_path("100102")
        self.file.parent.mkdir(parents=True)
        Image.new("RGBA",(8,6),(145,74,96,255)).save(self.file)
        lib=Library(root)
        lib.build_catalog()
        self.server=GameServer(0,lib,root/"local")
        self.adapter=MockAdapter()
        self.server.upscaler=Upscaler(lib.media,gpu_factory=lambda:self.adapter,probe=lambda:"9.6.1")
        thread=threading.Thread(target=self.server.serve_forever,daemon=True)
        thread.start()
        self.addCleanup(thread.join,3)
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.server.shutdown)

    def fetch(self,path,body=None,headers=None):
        c=http.client.HTTPConnection("127.0.0.1",self.server.server_port,timeout=4)
        try:
            c.request("POST" if body else "GET",path,body,headers or {})
            r=c.getresponse()
            return r.status,r.read()
        finally:
            c.close()

    def test_switch_cache_allowed_ids_and_unchanged_media(self):
        path="/upscale/100102.png"
        mode="/api/upscale"
        headers={"X-Game":"reverie"}
        self.assertEqual(self.fetch(path)[0],503)
        self.assertEqual(self.fetch(mode,'{"enabled":true}')[0],403)
        self.assertEqual(self.fetch(mode,'{"enabled":1}',headers)[0],400)
        status,result=self.fetch(mode,'{"enabled":true}',headers)
        self.assertEqual(status,200)
        self.assertEqual(json.loads(result)["cudnn"],"9.6.1")
        status,data=self.fetch(path)
        self.assertEqual(status,200)
        with Image.open(BytesIO(data)) as im:
            self.assertEqual(im.size,(16,12))
        self.assertEqual(self.fetch(path)[1],data)
        self.assertEqual(self.adapter.calls,2)  # self-test and one cache miss
        self.assertEqual(self.fetch("/media/"+art_path("100102"))[1],self.file.read_bytes())
        for name in ("100103.png","123456.png","../server.py","abc.png","100102.jpg"):
            self.assertEqual(self.fetch("/upscale/"+name)[0],404)
        self.assertEqual(self.fetch(path,headers={"Origin":"https://example.com"})[0],403)
        self.assertEqual(self.fetch(mode,'{"enabled":false}',headers)[0],200)
        self.assertTrue(self.adapter.closed)
        self.assertEqual(self.fetch(path)[0],503)

    def test_render_failure_releases_adapter(self):
        up=self.server.upscaler
        self.assertTrue(up.configure(True)["ready"])
        with patch.object(self.adapter,"render",side_effect=OSError("removed")), self.assertLogs(level="WARNING"):
            self.assertIsNone(up.picture("100102"))
        self.assertTrue(self.adapter.closed)
