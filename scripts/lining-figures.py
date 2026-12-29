"""Young Serif's own figures are old style (its 11 looks like II), and a canvas can't ask for the others.
This makes its lining figures the default, so scores read the same everywhere.

    pip install fonttools brotli
    python3 scripts/lining-figures.py young-serif-latin-400-normal.woff2 public/fonts/young-serif.woff2

The source file is from the npm package @fontsource/young-serif."""
import sys
from fontTools.ttLib import TTFont

font = TTFont(sys.argv[1])
gsub = font['GSUB'].table
swap = {}
for record in gsub.FeatureList.FeatureRecord:
    if record.FeatureTag == 'lnum':
        for i in record.Feature.LookupListIndex:
            for sub in gsub.LookupList.Lookup[i].SubTable:
                swap.update(getattr(sub, 'ExtSubTable', sub).mapping)
for table in font['cmap'].tables:
    for code in range(ord('0'), ord('9') + 1):
        if table.cmap.get(code) in swap:
            table.cmap[code] = swap[table.cmap[code]]
print({chr(c): font.getBestCmap()[c] for c in range(48, 58)})
font.save(sys.argv[2])
