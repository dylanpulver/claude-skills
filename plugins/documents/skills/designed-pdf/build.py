#!/usr/bin/env python3
"""Designed PDFs from HTML and print CSS: fixed Letter pages, real fonts, an overflow check.

  python3 build.py <doc.html> <out.pdf>

The first line of <doc.html> is `<!-- theme:<class> foot:<footer label> title:<pdf title> -->`, then one
<section class="page"> per Letter page. Adds the "Page X of Y" footer, prints with headless Chrome, and exits 1 if
any page overflows. Page images land in build/png/ beside the document, so you can look at every one.
Needs Google Chrome (set CHROME to its path if it is not the macOS default) and poppler.
"""
import os, pathlib, re, subprocess, sys, tempfile

HERE = pathlib.Path(__file__).parent
CHROME = os.environ.get("CHROME") or "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def main(doc, out, prof):
    out = str(pathlib.Path(out).resolve())
    doc = pathlib.Path(doc).resolve()
    name = doc.stem
    if not doc.is_file():
        sys.exit(f"no such file: {doc}")
    if not pathlib.Path(CHROME).is_file():
        sys.exit(f"Chrome not found at {CHROME}; set CHROME to its path")
    src = doc.read_text()
    head = re.match(r"<!--\s*theme:(\S+)\s+foot:(.*?)\s+title:(.*?)\s*-->", src)
    if not head:
        sys.exit(f"{doc.name}: the first line must be <!-- theme:... foot:... title:... -->")
    theme, label, title = head.groups()
    pages = src.count('<section class="page')
    n = 0

    def foot(m):
        nonlocal n
        n += 1
        return f'<div class="foot"><span>{label}</span><span>Page <b>{n}</b> of {pages}</span></div></section>'

    body = re.sub(r"</section>", foot, src)
    body = re.sub(r"(?<=\w)'(?=\w)", "\u2019", body)  # typographic apostrophes in running text
    fonts = (HERE / "fonts/fonts.css").read_text().replace("url(fonts/", f"url({(HERE / 'fonts').as_uri()}/")
    css = (HERE / "pack.css").read_text()
    build = doc.parent / "build"
    (build / "png").mkdir(parents=True, exist_ok=True)
    html = (f'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{title}</title>'
            f"<style>{fonts}\n{css}</style></head><body class=\"{theme}\">{body}</body></html>")
    # overflow check: a page whose content runs past the bottom margin or the right edge gets named in a data attribute
    # (not <title>: Chrome prints <title> into the PDF's Title, which tabs and Preview show)
    # measured only after web fonts load: fallback metrics can hide text spilling under the footer
    html = html.replace("</body>", "<script>document.fonts.ready.then(()=>{document.body.dataset.over=[...document.querySelectorAll('.page')].map((p,i)=>{"
                        "const pb=parseFloat(getComputedStyle(p).paddingBottom);let m=0,x=0;"
                        "for(const e of p.querySelectorAll('*')){if(e.closest('.foot'))continue;const b=e.getBoundingClientRect();if(b.height)m=Math.max(m,b.bottom)}"
                        "const g=document.createRange();g.selectNodeContents(p);for(const b of g.getClientRects())x=Math.max(x,b.right);"
                        "const r=p.getBoundingClientRect(),o=[];if(m>r.bottom-pb+1)o.push('+'+Math.round(m-(r.bottom-pb))+'px down');"
                        "if(x>r.right+1)o.push('+'+Math.round(x-r.right)+'px right');return o.length?(i+1)+' ('+o.join(', ')+')':''}).filter(Boolean).join(',')})</script></body>")
    full = build / f"{name}.full.html"
    full.write_text(html)
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-pdf-header-footer",
                    f"--user-data-dir={prof}", "--virtual-time-budget=4000",
                    f"--print-to-pdf={out}", full.as_uri()], check=True, capture_output=True)
    dom = subprocess.run([CHROME, "--headless=new", "--disable-gpu", f"--user-data-dir={prof}",
                          "--virtual-time-budget=4000", "--dump-dom", full.as_uri()], capture_output=True, text=True).stdout
    m_over = re.search(r'data-over="(.*?)"', dom)
    if not m_over:
        sys.exit(f"{name}: overflow check did not run (fonts never loaded?)")
    over = m_over.group(1)
    got = int(re.search(r"Pages:\s+(\d+)", subprocess.run(["pdfinfo", out], capture_output=True, text=True).stdout).group(1))
    for old in (build / "png").glob(f"{name}-*.png"):
        if re.fullmatch(re.escape(name) + r"-\d+\.png", old.name):  # not another document whose name starts the same
            old.unlink()
    subprocess.run(["pdftoppm", "-r", "80", "-png", out, str(build / "png" / name)], check=True)
    fontlist = subprocess.run(["pdffonts", out], capture_output=True, text=True).stdout
    used = sorted({l.split("+")[1].split()[0] for l in fontlist.splitlines()[2:] if "+" in l})
    print(f"{name}: {got} pages (expected {pages}) {'OK' if got == pages and not over else 'OVERFLOW on page ' + over}; fonts: {', '.join(used)}")
    sys.exit(0 if got == pages and not over else 1)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("usage: python3 build.py <doc.html> <out.pdf>")
    with tempfile.TemporaryDirectory(prefix="pdf-chrome-", ignore_cleanup_errors=True) as prof:  # no Chrome profile left behind
        main(sys.argv[1], sys.argv[2], prof)
