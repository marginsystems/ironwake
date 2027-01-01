"""Lays the pictures of a folder out on one contact sheet."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

folder = Path(sys.argv[1])
cols = int(sys.argv[2]) if len(sys.argv) > 2 else 3
files = sorted(f for f in folder.glob('*.jpg') if f.name != 'sheet.jpg')
w = 640
ims = [Image.open(f).convert('RGB') for f in files]
h = round(w * ims[0].height / ims[0].width)
sheet = Image.new('RGB', (w * cols, h * -(-len(ims) // cols)))
for i, (f, im) in enumerate(zip(files, ims)):
    x, y = i % cols * w, i // cols * h
    sheet.paste(im.resize((w, h)), (x, y))
    ImageDraw.Draw(sheet).text((x + 6, y + 4), f.stem, fill='white')
sheet.save(folder / 'sheet.jpg', quality=88)
