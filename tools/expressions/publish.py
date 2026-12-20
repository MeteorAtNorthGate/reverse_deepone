"""Check and export finished face strips. Models, crops and drafts never enter the game."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
from zipfile import ZipFile, ZIP_STORED

import numpy as np
from PIL import Image

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT))
from assets import PACKNAME
from expressions import ARCHIVE, MEMBER, Expressions, include_expressions
from library import ART, MOODS, art_path

LAB=ROOT.parent/"expression-lab"
BASE={art_path(k) for k in ART}


def export():
    folder=LAB/"export"
    index=json.loads((folder/"index.json").read_bytes())
    sources=json.loads((LAB/"export-sources.json").read_bytes())
    roster=json.loads((LAB/"roster.json").read_bytes())
    if set(index["strips"])!=ART:
        raise ValueError("Incomplete portrait list")
    counts={}
    temp=ARCHIVE.with_suffix(".pending")
    with ZipFile(temp,"w",compression=ZIP_STORED) as z:
        z.writestr("index.json",json.dumps(index,separators=(",",":")))
        for art in sorted(ART):
            x,y,s,labels=index["strips"][art]
            if s!=128 or tuple(labels)!=MOODS:
                raise ValueError("Unexpected row "+art)
            path=folder/(art+".png")
            with Image.open(path) as im,Image.open(LAB/"protected"/(art+".png")) as matte:
                if im.size!=(2*s*len(labels),2*s) or im.mode!="RGBA":
                    raise ValueError(f"Wrong size for {art}")
                a=np.asarray(im)
                held=np.asarray(matte)[:,:,3]==255
            row=[]
            for i,label in enumerate(labels):
                name=art+"-"+label+".png"
                candidate=LAB/"candidates"/sources[art][i]/name
                if not candidate.is_file():
                    raise ValueError("Unrendered face "+name)
                pixel=a[:,2*s*i:2*s*(i+1)]
                alpha=pixel[:,:,3]
                painted=int((alpha>=32).sum())
                if (np.any(alpha[held]) or np.any(alpha[:3]) or np.any(alpha[-3:])
                        or np.any(alpha[:,:3]) or np.any(alpha[:,-3:])):
                    raise ValueError("Protected area changed "+name)
                if painted<20 or painted>23000 or any(np.array_equal(pixel,old) for old in row):
                    raise ValueError(f"Empty, oversized or repeated expression {name} ({painted} px)")
                row.append(pixel)
                counts[name]={"pixels":painted,"uses":roster[art]["uses"].get(label,0)}
            z.write(path,art+".png")
    pack=Expressions(BASE,temp,strict=True)
    pack.close()
    temp.replace(ARCHIVE)
    (LAB/"coverage.json").write_text(json.dumps(counts,indent=1)+"\n",encoding="utf8")
    print(f"{len(ART)} portraits, {len(counts)} expressions, "
          f"{sum(c['uses']>0 for c in counts.values())} scripted pairs, "
          f"{sum(c['uses'] for c in counts.values()):,} commands. {ARCHIVE.stat().st_size:,} bytes.")


def attach():
    """Only append to the separate staged copy of a verified original resource pack."""
    path=ROOT/"build"/"portable"/PACKNAME
    original=ROOT/"release"/PACKNAME
    if not path.is_file() or path.samefile(original) or path.resolve()!=path or path.stat().st_size!=original.stat().st_size:
        raise ValueError("Expect a separate, fresh staging copy in build/portable")
    def entries(z):
        return [(f.filename,f.file_size,f.CRC,f.header_offset,f.compress_type) for f in z.infolist()
                if f.filename!=MEMBER]
    with ZipFile(original) as z:
        if MEMBER in z.namelist():
            raise ValueError("For a new revision use build.py --mode full")
        expected=entries(z)
    with ZipFile(path,"a",allowZip64=True) as z:
        if expected!=entries(z):
            raise ValueError("Staging copy differs from the original")
        include_expressions(z)
    with ZipFile(path) as z:
        if entries(z)!=expected or z.read(MEMBER)!=ARCHIVE.read_bytes():
            raise ValueError("Pack read-back failed")
    faces=Expressions.for_game(BASE,path)
    try:
        if set(faces.index)!=ART:
            raise ValueError("Incomplete face pack")
        print(f"Original {len(expected):,} files retain their CRCs, sizes and positions.")
    finally:
        faces.close()


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--attach-staged-copy",action="store_true")
    args=parser.parse_args()
    export()
    if args.attach_staged_copy:
        attach()
