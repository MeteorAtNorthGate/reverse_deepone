"""Small Direct3D 11 compute backend for the four Anime4K passes on Windows.

Only d3d11.dll and d3dcompiler_47.dll from System32 are loaded. No graphics
hooks, desktop capture, other processes or external shader files are involved.
The service serializes operations on the immediate context.
"""
from __future__ import annotations

import ctypes as c
import os
import uuid
from contextlib import ExitStack

from .shaders import programs

P, U, H, Z = c.c_void_p, c.c_uint32, c.c_int32, c.c_size_t
PP = c.POINTER(P)
SYSTEM32 = 0x800
RGBA8, RGBA16F = 28, 10  # DXGI_FORMAT_R8G8B8A8_UNORM and R16G16B16A16_FLOAT
SRV, UAV = 0x8, 0x80
FEATURE_11_0 = 0xB000


class TextureDesc(c.Structure):
    _fields_ = [(n,U) for n in ("Width","Height","MipLevels","ArraySize","Format",
                                "SampleCount","SampleQuality","Usage","BindFlags",
                                "CPUAccessFlags","MiscFlags")]


class PitchedData(c.Structure):
    _fields_ = [("data",P),("pitch",U),("slice_pitch",U)]


# Vtable indices include IUnknown and, for ID3D11DeviceContext, ID3D11DeviceChild.
# All call sites use the fixed signatures from d3d11.h and d3dcommon.h.
def method(obj, slot, result, *args):
    address = c.cast(obj,c.POINTER(PP))[0][slot]
    return c.WINFUNCTYPE(result,P,*args)(address)


def release(obj):
    if obj:
        method(obj,2,U)(obj)


def adapter_name(device):
    """Identify the active adapter, including on machines with multiple GPUs."""
    dxgi,adapter=P(),P()
    iid=uuid.UUID("54ec77fa-1377-44e6-8c32-88fd5f44c84c").bytes_le  # IDXGIDevice
    try:
        check(method(device,0,H,P,PP)(device,iid,c.byref(dxgi)),"QueryInterface")
        check(method(dxgi,7,H,PP)(dxgi,c.byref(adapter)),"GetAdapter")
        # DXGI_ADAPTER_DESC starts with WCHAR Description[128].
        desc=c.create_unicode_buffer(256)
        check(method(adapter,8,H,P)(adapter,desc),"GetDesc")
        return desc.value[:128]
    except OSError:
        return ""
    finally:
        release(adapter)
        release(dxgi)


def check(hr, label):
    if hr < 0:
        raise OSError(f"{label}: HRESULT 0x{hr & 0xffffffff:08x}")


def create(pool, device, slot, label, signature, *values):
    obj = P()
    check(method(device,slot,H,*signature,PP)(device,*values,c.byref(obj)),label)
    pool.callback(release,obj)
    return obj


def blob_bytes(blob):
    return c.string_at(method(blob,3,P)(blob),method(blob,4,Z)(blob))


def compile_kernel(compiler, src):
    data = src.encode("ascii")
    bytecode, diagnostics = P(),P()
    try:
        hr = compiler(data,len(data),None,None,None,b"main",b"cs_5_0",0x8000,0,
                      c.byref(bytecode),c.byref(diagnostics))
        if hr<0 and diagnostics:
            raise OSError(blob_bytes(diagnostics).decode("utf8","replace")[:500])
        check(hr,"D3DCompile")
        return blob_bytes(bytecode)
    finally:
        release(diagnostics)
        release(bytecode)


class GPU:
    def __init__(self, *, software=False):
        if os.name!="nt":
            raise OSError("Direct3D 11 requires Windows")
        self._d3d = c.WinDLL("d3d11.dll",winmode=SYSTEM32)
        self._compiler = c.WinDLL("d3dcompiler_47.dll",winmode=SYSTEM32)
        new_device = self._d3d.D3D11CreateDevice
        new_device.argtypes = [P,U,P,U,c.POINTER(U),U,U,PP,c.POINTER(U),PP]
        new_device.restype = H
        compile_fn = self._compiler.D3DCompile
        compile_fn.argtypes = [P,Z,P,P,P,P,P,U,U,PP,PP]
        compile_fn.restype = H
        # WARP is only used by explicit conformance tests, never as silent CPU fallback.
        device,ctx,level=P(),P(),U(FEATURE_11_0)
        with ExitStack() as pool:
            check(new_device(None,5 if software else 1,None,0,c.byref(level),1,7,
                             c.byref(device),None,c.byref(ctx)),"D3D11CreateDevice")
            pool.callback(release,device)
            pool.callback(release,ctx)
            self.device, self.ctx = device,ctx
            self.name = adapter_name(device)
            self.shaders = []
            for src in programs():
                data = compile_kernel(compile_fn,src)
                shader = create(pool,device,18,"CreateComputeShader",(P,Z,P),data,len(data),None)
                self.shaders.append(shader)
            self._resources = pool.pop_all()

    def close(self):
        self._resources.close()
        self.ctx = self.device = None

    def _texture(self,pool,w,h,fmt,bind,pixels=None):
        # Staging readback uses D3D11_USAGE_STAGING and D3D11_CPU_ACCESS_READ.
        desc = TextureDesc(w,h,1,1,fmt,1,0,0 if bind else 3,bind,0 if bind else 0x20000,0)
        init = PitchedData(c.cast(c.c_char_p(pixels),P),w*4,0) if pixels else None
        tex = create(pool,self.device,5,"CreateTexture2D",(P,P),c.byref(desc),
                     c.byref(init) if init else None)
        read = create(pool,self.device,7,"CreateShaderResourceView",(P,P),tex,None) if bind&SRV else None
        write = create(pool,self.device,8,"CreateUnorderedAccessView",(P,P),tex,None) if bind&UAV else None
        return tex,read,write

    def _dispatch(self,shader,inputs,outputs,w,h):
        ctx = self.ctx
        read = method(ctx,67,None,U,U,PP)       # CSSetShaderResources
        write = method(ctx,68,None,U,U,PP,P)    # CSSetUnorderedAccessViews
        use = method(ctx,69,None,P,P,U)         # CSSetShader
        dispatch = method(ctx,41,None,U,U,U)
        srvs=(P*len(inputs))(*(x[1] for x in inputs))
        uavs=(P*len(outputs))(*(x[2] for x in outputs))
        read(ctx,0,len(inputs),srvs)
        write(ctx,0,len(outputs),uavs,None)
        use(ctx,shader,None,0)
        try:
            dispatch(ctx,(w+7)//8,(h+7)//8,1)
        finally:
            # Alternate texture pairs become inputs in the very next pass.
            read(ctx,0,len(inputs),(P*len(inputs))())
            write(ctx,0,len(outputs),(P*len(outputs))(),None)
            use(ctx,None,None,0)

    def render(self,w,h,rgba):
        """Input and output are straight RGBA8, row major. Output dimensions are doubled."""
        if not self.ctx or not (0<w<=2048 and 0<h<=2048) or len(rgba)!=w*h*4:
            raise ValueError("Invalid image or closed renderer")
        ctx = self.ctx
        with ExitStack() as pool:
            original = self._texture(pool,w,h,RGBA8,SRV,rgba)
            a = [self._texture(pool,w,h,RGBA16F,SRV|UAV) for _ in range(2)]
            b = [self._texture(pool,w,h,RGBA16F,SRV|UAV) for _ in range(2)]
            result = self._texture(pool,2*w,2*h,RGBA8,UAV)
            staging = self._texture(pool,2*w,2*h,RGBA8,0)
            self._dispatch(self.shaders[0],[original],a,w,h)
            self._dispatch(self.shaders[1],a,b,w,h)
            self._dispatch(self.shaders[2],b,a,w,h)
            self._dispatch(self.shaders[3],[*a,original],[result],w,h)
            method(ctx,47,None,P,P)(ctx,staging[0],result[0])  # CopyResource
            mapped = PitchedData()
            check(method(ctx,14,H,P,U,U,U,P)(ctx,staging[0],0,1,0,c.byref(mapped)),"Map")
            try:
                stride=8*w
                if not mapped.data or mapped.pitch<stride:
                    raise OSError("Invalid readback")
                if mapped.pitch==stride:
                    return c.string_at(mapped.data,2*h*stride)
                return b"".join(c.string_at(mapped.data+i*mapped.pitch,stride) for i in range(2*h))
            finally:
                method(ctx,15,None,P,U)(ctx,staging[0],0)  # Unmap
