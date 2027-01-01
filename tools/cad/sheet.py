import sys
from pathlib import Path
from PIL import Image
out, files = sys.argv[1], sys.argv[2:]
ims = [Image.open(f).convert('RGB') for f in files]
w, h = ims[0].size
cols = min(3, len(ims)); rows = -(-len(ims) // cols)
s = Image.new('RGB', (w * cols, h * rows))
for i, im in enumerate(ims):
    s.paste(im.resize((w, h)), (i % cols * w, i // cols * h))
s.thumbnail((2000, 2000)); s.save(out, quality=88)
