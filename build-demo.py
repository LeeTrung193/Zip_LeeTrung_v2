import base64, json, re, pathlib
root=pathlib.Path.home()/'workspace/nen-giai-nen-app/resources'
html=(root/'index.html').read_text(encoding='utf-8')
css=(root/'css/styles.css').read_text(encoding='utf-8')
fonts_css=(root/'css/fonts.css').read_text(encoding='utf-8')
def font_repl(m):
    p=(root/'css'/m.group(1)).resolve()
    return "url(data:font/woff2;base64,"+base64.b64encode(p.read_bytes()).decode()+")"
fonts_css=re.sub(r"url\('([^']+)'\)", font_repl, fonts_css)
icon_b64=base64.b64encode((root/'icons/appIcon.png').read_bytes()).decode()
zipjs=(root/'js/zip.min.js').read_text(encoding='utf-8').replace('</script','<\\/script')
umd=(root/'js/7zz.umd.js').read_text(encoding='utf-8')
wasm_b64=base64.b64encode((root/'js/7zz.wasm').read_bytes()).decode()
appjs=(root/'js/app.js').read_text(encoding='utf-8').replace('</script','<\\/script')
inject=('<script>window.__SEVENZIP_SRC__='+json.dumps(umd)+
        ';window.__SEVENZIP_WASM_B64__='+json.dumps(wasm_b64)+';</script>')
html=html.replace('<link rel="stylesheet" href="css/fonts.css">','<style>'+fonts_css+'</style>')
html=html.replace('<link rel="stylesheet" href="css/styles.css">','<style>'+css+'</style>')
html=html.replace('src="icons/appIcon.png"',f'src="data:image/png;base64,{icon_b64}"')
html=html.replace('<script src="js/zip.min.js"></script>','<script>'+zipjs+'</script>')
html=html.replace('<script src="js/7zz.umd.js"></script>',
                  '<script>'+umd.replace('</script','<\\/script')+'</script>\n'+inject)
html=html.replace('<script src="js/neutralino.js"></script>\n','')
html=html.replace('<script src="js/app.js"></script>','<script>'+appjs+'</script>')
html=html.replace('<title>','<title>[DEMO] ')
out=pathlib.Path.home()/'workspace/your_files/ZipByLeeTrung_Demo.html'
out.write_text(html,encoding='utf-8')
print(out.name, round(out.stat().st_size/1024/1024,2),'MB')
for bad in ['src="js/','href="css/']:
    assert bad not in html, bad
print('demo built OK')
