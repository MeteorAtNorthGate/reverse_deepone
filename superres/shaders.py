"""Generate four fixed Direct3D 11 kernels from the Anime4K x2 L model.

Each thread owns one source pixel. We use integer texel loads, clamped borders,
two RGBA feature maps and the four subpixels produced by each output channel.
The original model expects opaque colour. A separate coverage path keeps the
background transparent and avoids blending invisible palette entries into hair.
"""
from pathlib import Path
import json
import math

MODEL = "Anime4K_Upscale_Denoise_CNN_x2_L"
MODEL_FILE = Path(__file__).with_name("denoise_l.json")
NEIGHBORS = [(x,y) for x in (-1,0,1) for y in (-1,0,1)]


def values(row, width):
    if len(row)!=width or not all(math.isfinite(x) for x in row):
        raise ValueError("Invalid Anime4K model")
    return ",".join(format(x,".10g") for x in row)


COVERAGE = """
float4 covered(int2 p, int2 last) {
    float4 pixel = original.Load(int3(clamp(p,int2(0,0),last),0));
    return float4(pixel.rgb * pixel.a, pixel.a);
}
float4 combine(int2 p, int2 side, int2 last, float3 correction) {
    float4 base = (covered(p,last)*9.0 + covered(p+int2(side.x,0),last)*3.0
                   + covered(p+int2(0,side.y),last)*3.0 + covered(p+side,last)) / 16.0;
    if (base.a < 0.5/255.0) return 0;
    float3 rgb = base.rgb / base.a + correction*smoothstep(0.1,0.95,base.a);
    return float4(saturate(rgb),base.a);
}
"""


def kernel(stage, outputs):
    first, last = stage==0, stage==3
    if len(outputs)!=(3 if last else 2):
        raise ValueError("Invalid Anime4K channels")
    inputs = 1 if first else 2
    lines = [f"Texture2D<float4> s{slot}:register(t{slot});" for slot in range(inputs)]
    if last:
        lines.extend(("Texture2D<float4> original:register(t2);", COVERAGE))
    lines.extend(f"RWTexture2D<float4> o{k}:register(u{k});" for k in range(1 if last else 2))
    lines.extend((
        "[numthreads(8,8,1)] void main(uint3 id : SV_DispatchThreadID) {",
        "uint w,h; s0.GetDimensions(w,h); if (id.x>=w || id.y>=h) return;",
        "int2 p = int2(id.xy), limit = int2(w-1,h-1);",
    ))
    samples = []
    for slot in range(inputs):
        for x,y in NEIGHBORS:
            name = f"v{len(samples)}"
            lines.append(f"float4 {name}=s{slot}.Load(int3(clamp(p+int2({x},{y}),int2(0,0),limit),0));")
            samples.append(name)
    if first:
        # Composite against neutral grey for the network only.
        signals = [f"lerp(float3(0.5,0.5,0.5),{n}.rgb,{n}.a)" for n in samples]
    else:
        signals = [f"max({sign}{n},0.0)" for sign in ("","-") for n in samples]
    width = 3 if first else 4
    for k, (bias,*matrices) in enumerate(outputs):
        lines.append(f"float4 c{k}=float4({values(bias,4)});")
        for signal,matrix in zip(signals,matrices,strict=True):
            lines.append(f"c{k}+=mul({signal},float{width}x4({values(matrix,width*4)}));")
    if last:
        for i,channel in enumerate("xyzw"):
            x,y=i%2,i//2
            lines.append(f"o0[p*2+int2({x},{y})]=combine(p,int2({2*x-1},{2*y-1}),limit,"
                         f"float3(c0.{channel},c1.{channel},c2.{channel}));")
    else:
        lines.extend(("o0[p]=c0;", "o1[p]=c1;"))
    return "\n".join([*lines,"}"])


def programs():
    model = json.loads(MODEL_FILE.read_bytes())
    if model["model"]!=MODEL or len(model["layers"])!=4:
        raise ValueError("Unsupported Anime4K model")
    return tuple(kernel(i,layer) for i,layer in enumerate(model["layers"]))
