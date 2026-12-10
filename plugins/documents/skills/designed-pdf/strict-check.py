#!/usr/bin/env python3
"""Gap between the last content and the footer rule on every page. Run after build.py.

  python3 strict-check.py <doc.html>

A BAD line means something sits on or under the rule; the script then exits 1.
"""
import os, pathlib, re, subprocess, sys, tempfile

CHROME = os.environ.get("CHROME") or "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
if len(sys.argv) != 2:
    sys.exit("usage: python3 strict-check.py <doc.html>")
doc = pathlib.Path(sys.argv[1]).resolve()
build = doc.parent / "build"
full = build / f"{doc.stem}.full.html"
if not full.is_file():
    sys.exit(f"run build.py on {doc.name} first")
html = full.read_text()
js = """<script>document.fonts.ready.then(()=>{document.body.dataset.strict=[...document.querySelectorAll('.page')].map((p,i)=>{
const f=p.querySelector('.foot').getBoundingClientRect().top;let m=0,who='';
for(const e of p.querySelectorAll('*')){if(e.closest('.foot'))continue;const r=e.getBoundingClientRect();if(r.height&&r.bottom>m){m=r.bottom;who=e.tagName+'.'+e.className+':'+(e.textContent||'').trim().slice(0,40).replace(/[^a-zA-Z0-9 .:,]/g,'')}}
return (i+1)+':gap='+Math.round(f-m)+(m>f-6?' BAD '+who:'')}).join(' | ')})</script></body>"""
html = html.replace("</body>", js)
out = build / f"{doc.stem}.strict.html"
out.write_text(html)
with tempfile.TemporaryDirectory(prefix="pdf-chrome-", ignore_cleanup_errors=True) as prof:
    dom = subprocess.run([CHROME, "--headless=new", "--disable-gpu", f"--user-data-dir={prof}", "--virtual-time-budget=6000",
                          "--dump-dom", out.as_uri()], capture_output=True, text=True).stdout
out.unlink()
m = re.search(r'data-strict="(.*?)"', dom)
if not m:
    sys.exit("the check did not run (fonts never loaded?)")
print(m.group(1).replace(" | ", "\n"))
sys.exit(1 if " BAD " in m.group(1) else 0)
