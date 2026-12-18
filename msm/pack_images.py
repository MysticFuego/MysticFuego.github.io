"""Pack workbook icons into cacheable 8x8 WebP sheets. Requires Pillow."""
import base64
import io
import json
from pathlib import Path
from PIL import Image

def pack(root, icons):
    size = 80  # two device pixels per displayed pixel
    sheet = None
    mapping = {}
    for index, (key, data) in enumerate(icons.items()):
        offset = index % 64
        if not offset:
            sheet = Image.new("RGBA", (size*8, size*8))
        image = Image.open(io.BytesIO(base64.b64decode(data))).convert("RGBA")
        image.thumbnail((size,size), Image.Resampling.LANCZOS)
        sheet.paste(image, ((offset%8)*size+(size-image.width)//2,
                            (offset//8)*size+(size-image.height)//2))
        mapping[key] = index
        if offset == 63 or index == len(icons)-1:
            sheet.save(root / f"icons-{index//64}.webp", quality=90, method=6)
    (root / "portraits.js").write_text("const portraits = "+json.dumps(mapping,separators=(',',':'))+";\n")
