import sys
from PIL import Image
src=sys.argv[1];size=int(sys.argv[2]) if len(sys.argv)>2 else 128
im=Image.open(src);im.thumbnail((size,size));out='/tmp/claude-0/s/823060252966/scratchpad/_view_%d.png'%size
im.convert('RGB').save(out);print(out,im.size)
