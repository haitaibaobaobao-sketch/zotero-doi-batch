# -*- coding: utf-8 -*-
from PIL import Image, ImageDraw, ImageFont

S = 96
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle([2, 2, S - 3, S - 3], radius=20, fill=(24, 49, 120, 255))
d.rounded_rectangle([2, 2, S - 3, S - 3], radius=20, outline=(94, 156, 255, 255), width=3)
f = ImageFont.truetype(r"C:\Windows\Fonts\msyhbd.ttc", 40)
bb = d.textbbox((0, 0), "DOI", font=f)
tw, th = bb[2] - bb[0], bb[3] - bb[1]
d.text(((S - tw) / 2 - bb[0], (S - th) / 2 - bb[1] - 2), "DOI", font=f, fill=(245, 200, 76, 255))
import os
img.save(os.path.join(os.path.dirname(os.path.abspath(__file__)), "icon.png"))
print("icon ok")
