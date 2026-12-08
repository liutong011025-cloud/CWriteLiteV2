from pathlib import Path
import json, csv, html, math
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor, Color
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
import pypdfium2 as pdfium

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'outputs/activity-20261024'
OUT = ROOT / 'output/pdf'
OUT.mkdir(parents=True, exist_ok=True)
names = json.loads((DATA/'wgg-name-map.json').read_text(encoding='utf-8'))
summary = json.loads((DATA/'wgg-excel/activity-summary.json').read_text(encoding='utf-8'))
images = json.loads((DATA/'downloaded-wgg-characters.json').read_text(encoding='utf-8-sig'))
selected = [('wgg10','17-wgg10.webp'),('wgg22','30-wgg22.webp'),('wgg01','02-wgg01.webp'),('wgg16','27-wgg16.webp'),('wgg15','23-wgg15.webp'),('wgg06','14-wgg06.webp')]
image_by_file = {Path(item['localPath']).name:item for item in images if item['status']=='downloaded'}
for user,filename in selected:
    assert image_by_file[filename]['username']==user
    assert (DATA/'characters'/filename).is_file()

pdfmetrics.registerFont(TTFont('Heading','C:/Windows/Fonts/segoeuib.ttf'))
pdfmetrics.registerFont(TTFont('Body','C:/Windows/Fonts/segoeui.ttf'))
pdfmetrics.registerFont(TTFont('Name','C:/Windows/Fonts/msyhbd.ttc'))
W,H=841.89,1190.55
cream='#F8F2E5'; ink='#284E49'; muted='#7C8073'; line='#DED5BE'; gold='#C39A4B'
target=OUT/'celebrating-our-students.pdf'
c=canvas.Canvas(str(target),pagesize=(W,H),pageCompression=1)
c.setTitle('Celebrating Our Students | MuseAIWrite')
c.setAuthor('MuseAIWrite')
c.setFillColor(HexColor(cream));c.rect(0,0,W,H,fill=1,stroke=0)
def text(x,y,value,font,size,color=ink,center=False):
    c.setFillColor(HexColor(color));c.setFont(font,size)
    (c.drawCentredString if center else c.drawString)(x,y,value)
def star(x,y,r,color=gold):
    p=c.beginPath()
    for i in range(10):
        a=math.pi/2+i*math.pi/5;rr=r if i%2==0 else r*.43
        px=x+math.cos(a)*rr;py=y+math.sin(a)*rr
        (p.moveTo if i==0 else p.lineTo)(px,py)
    p.close();c.setFillColor(HexColor(color));c.drawPath(p,fill=1,stroke=0)

text(W/2,1126,'MUSEAIWRITE  /  STUDENT SPOTLIGHT','Heading',12,muted,True)
text(W/2,1064,'Celebrating','Heading',56,ink,True)
text(W/2,999,'Our Students','Heading',56,ink,True)
text(W/2,963,'A little imagination. A world of possibilities.','Body',16,muted,True)
star(99,1049,14);star(W-99,1049,14)
c.setStrokeColor(HexColor(line));c.setLineWidth(.8);c.line(57,929,W-57,929)

cardw=(W-2*54-2*21)/3; cardh=324; top=899; gapy=26
accents=['#CFAB62','#D3997E','#98A68B','#91ACAE','#BEA58E','#9BACA0']
for i,(user,filename) in enumerate(selected):
    col=i%3;row=i//3;x=54+col*(cardw+21);y=top-row*(cardh+gapy)-cardh
    c.setFillColor(HexColor('#E9E0CE'));c.roundRect(x,y-3,cardw,cardh,15,fill=1,stroke=0)
    c.setFillColor(HexColor('#FFFDF6'));c.setStrokeColor(HexColor(line));c.setLineWidth(.6)
    c.roundRect(x,y,cardw,cardh,15,fill=1,stroke=1)
    size=cardw-22;ix=x+11;iy=y+cardh-11-size
    # The supplied original is embedded intact; no retouching or regeneration.
    c.drawImage(ImageReader(str(DATA/'characters'/filename)),ix,iy,width=size,height=size,preserveAspectRatio=True,mask='auto')
    c.setStrokeColor(HexColor(accents[i]));c.setLineWidth(2);c.line(x+cardw/2-17,y+84,x+cardw/2+17,y+84)
    text(x+cardw/2,y+52,names[user],'Name',24,ink,True)
    text(x+cardw/2,y+28,image_by_file[filename]['characterName'].upper(),'Heading',11,muted,True)

text(W/2,160,'Keep creating. Keep exploring.','Heading',22,ink,True)
text(W/2,125,'Your ideas deserve to be celebrated.','Body',14,muted,True)
c.setStrokeColor(HexColor(line));c.setLineWidth(.8);c.line(57,99,W-57,99)
text(57,73,'CREATIVE CHARACTER SHOWCASE','Heading',10,muted)
text(W-168,73,'24 OCTOBER 2026','Heading',10,muted)
c.showPage();c.save()
doc=pdfium.PdfDocument(str(target));page=doc[0]
page.render(scale=2).to_pil().save(OUT/'celebrating-our-students.png')
page.close();doc.close()

counts={u:sum(i['username']==u for i in images if i['status']=='downloaded') for u in names}
with (DATA/'wgg-student-activity.csv').open('w',encoding='utf-8-sig',newline='') as f:
    writer=csv.writer(f)
    writer.writerow(['姓名','用户名','创作操作次数','写作修改片段','主动AI请求','已保存角色数','保存作品次数','不同已保存作品数','首次记录(北京时间)','最后记录(北京时间)'])
    for u in summary['users']:
        writer.writerow([names[u['username']],u['username'],u['meaningfulOperations'],u['writingEditSegments'],u['voluntaryAiRequests'],counts[u['username']],u['successfulWorkSaves'],len(u['completedWorkIds']),u['firstObserved'],u['lastObserved']])

esc=html.escape
cards=[]
for user in [u['username'] for u in summary['users']]:
    chosen=[i for i in images if i['username']==user and i['status']=='downloaded']
    if not chosen: continue
    imgs=''.join(f'<figure><img src="{esc(i["relativePath"])}" loading="lazy"><figcaption>{esc(i["characterName"])}</figcaption></figure>' for i in chosen)
    cards.append(f'<section><h2>{esc(names[user])} <small>{esc(user)} · {len(chosen)} 个角色</small></h2><div class="grid">{imgs}</div></section>')
gallery='''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>WGG 角色图册</title><style>body{margin:0;background:#f8f2e5;color:#284e49;font-family:"Microsoft YaHei",sans-serif}main{max-width:1100px;margin:45px auto;padding:0 30px}h1{font-size:38px}p,small{color:#7c8073}small{font-size:15px;font-weight:400}section{margin:40px 0}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:18px}figure{margin:0;background:#fffdf6;border:1px solid #ded5be;border-radius:14px;overflow:hidden}img{width:100%;display:block}figcaption{padding:14px;text-align:center}@media(max-width:700px){.grid{grid-template-columns:repeat(2,1fr)}}</style><main><h1>WGG 学生角色图册</h1><p>2026-10-24 上午 10 点后记录 · 10 位学生 · 38 个已保存角色 · 原始图片，不含故事正文</p>'''+''.join(cards)+'</main></html>'
(DATA/'wgg-character-gallery.html').write_text(gallery,encoding='utf-8')
(DATA/'poster-selection.json').write_text(json.dumps([{'username':u,'name':names[u],'characterName':image_by_file[f]['characterName'],'sourceImage':str(DATA/'characters'/f)} for u,f in selected],ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'poster':str(target),'preview':str(OUT/'celebrating-our-students.png'),'users':len(summary['users']),'characters':sum(counts.values()),'selectedNames':[names[u] for u,f in selected]},ensure_ascii=False))
