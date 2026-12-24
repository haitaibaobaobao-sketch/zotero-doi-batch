# -*- coding: utf-8 -*-
"""打包 DOI 批量导入 插件为 .xpi"""
import os, zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
VER = "1.0.3"
OUT = os.path.join(HERE, "dist", "zotero-doi-batch-%s.xpi" % VER)
FILES = ["manifest.json", "bootstrap.js", "doibatch.js", "icon.png", "README.md", "LICENSE"]

def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    if os.path.exists(OUT):
        os.remove(OUT)
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
        for f in FILES:
            p = os.path.join(HERE, f)
            if not os.path.exists(p):
                print("MISSING:", f)
                continue
            z.write(p, f)
    with zipfile.ZipFile(OUT) as z:
        for i in z.infolist():
            print("%-18s %7d" % (i.filename, i.file_size))
    print("built:", OUT, os.path.getsize(OUT), "bytes")

if __name__ == "__main__":
    main()
