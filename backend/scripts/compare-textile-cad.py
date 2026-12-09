"""Build side-by-side source/CAD PNGs for manual visual acceptance."""
import io
import pathlib
import sys
import cairosvg
from PIL import Image

for filename in sys.argv[1:]:
    source = pathlib.Path(filename)
    cad = source.with_suffix('.cad.svg')
    images = []
    for path in (source, cad):
        png = cairosvg.svg2png(url=str(path), output_width=520, output_height=620)
        images.append(Image.open(io.BytesIO(png)).convert('RGB'))
    side = Image.new('RGB', (1040, 620), 'white')
    side.paste(images[0], (0, 0))
    side.paste(images[1], (520, 0))
    output = source.with_suffix('.comparison.png')
    side.save(output)
    print(output)
