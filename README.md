<img src="logo.svg" width="96" alt="SVGButcher logo">

# SVGButcher

Turns a JPEG design into a clean SVG and cuts every letter into its own piece.

If all you have is a blurry, pixelated JPEG, drop it in. Edges become vector curves and the letters come apart. Then pick them one by one, recolor them, move them around and download.

## Usage

Nothing to install. Download the files and open `index.html` in your browser.

The interface is in Turkish, so button names are given in parentheses.

1. Choose an image, drag it onto the page or paste it with Ctrl+V. JPEG, PNG and WebP work.
2. Compare the result with the original side by side (**Karşılaştır**) and adjust the settings if needed.
3. Switch to the editor (**Düzenle**) to change the color, position and size of the letters.
4. Download (**İndir**).

Your image is never uploaded. Everything runs in your browser.

## Downloads

- **Single SVG** (Tek SVG indir): everything in one file, each letter in its own group
- **ZIP** (Ayrı ayrı indir): each letter in its own SVG file
- **Selection** (Seçileni indir): only the letters you selected

## Settings

| Setting | What it does |
|---|---|
| Number of colors (Renk sayısı) | Detected automatically, or set it yourself |
| Smoothness (Yumuşaklık) | Raise it if edges look jagged |
| Speck removal (Leke temizleme) | Raise it if small crumbs show up |
| Remove background (Arka planı kaldır) | Leaves the background out of the SVG |
| Attach dots (i, ö, ü noktalarını harfe bağla) | Keeps the dots of i, ö and ü with their letter |

Changing a setting traces the design again and resets your edits. Undo brings them back.

## Editor shortcuts

| Shortcut | Action |
|---|---|
| Shift + click | Select more than one letter |
| Drag from an empty area | Select everything in the box |
| Arrow keys | Move by 1 unit, or 10 with Shift |
| Ctrl+D | Duplicate |
| Delete | Delete |
| Ctrl+Z / Ctrl+Y | Undo / redo |

## Limits

- Images longer than 2000 pixels on one side are scaled down.
- Hair-thin strokes can break in very blurry images.
- Letters of the same color that touch each other come out as one piece.
- Edits are not saved, so download before you close the page.
