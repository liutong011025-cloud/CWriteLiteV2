from pathlib import Path
import csv, json, math, shutil, zipfile, hashlib
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
import pypdfium2 as pdfium
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'outputs/activity-20261025'
OLD = ROOT / 'outputs/activity-20261024'
OUT = ROOT / 'output/pdf'
OUT.mkdir(parents=True, exist_ok=True)
rows = list(csv.DictReader((DATA/'wgg-two-day-summary.csv').open(encoding='utf-8-sig')))
selected = [
    ('wgg10','16-wgg10.webp'), ('wgg22','32-wgg22.webp'),
    ('wgg01','03-wgg01.webp'), ('wgg15','22-wgg15.webp'),
    ('wgg16','26-wgg16.webp'), ('wgg06','11-wgg06.webp'),
    ('wgg23','34-wgg23.webp'), ('wgg28','38-wgg28.webp'),
    ('wgg14','21-wgg14.webp'), ('wgg03','wgg03-pip.webp'),
]
old_images = json.loads((OLD/'downloaded-wgg-characters.json').read_text(encoding='utf-8-sig'))
by_filename = {Path(i['localPath']).name:i for i in old_images if i['status']=='downloaded'}
all_candidates = json.loads((DATA/'wgg-two-day-image-candidates.json').read_text(encoding='utf-8'))
previous_poster = {i['username']:i for i in json.loads((OLD/'poster-selection.json').read_text(encoding='utf-8'))}
assert [r['username'] for r in rows[:10]] == [u for u,_ in selected]
for font, filename in [('Title','Nunito-ExtraBold.ttf'),('Bold','Nunito-Bold.ttf'),('Body','Nunito-Regular.ttf')]:
    pdfmetrics.registerFont(TTFont(font,str(ROOT/'public/fonts'/filename)))
pdfmetrics.registerFont(TTFont('Name','C:/Windows/Fonts/msyhbd.ttc'))

W,H = 840,1260
ink='#284F45'; blue='#183350'; muted='#71816C'; border='#E1CEA5'
pdf_path = OUT/'cwrite-creative-growth-board-20261025-v2.pdf'
c = canvas.Canvas(str(pdf_path), pagesize=(W,H), pageCompression=1)
c.setTitle('Our Creative Growth Board | CWrite | 24-25 October 2026')
c.setAuthor('CWrite')
c.drawImage(str(DATA/'farm-poster-background.png'),0,0,W,H)

def text(x,y,value,font='Body',size=12,color=ink,center=False):
    c.setFillColor(HexColor(color)); c.setFont(font,size)
    (c.drawCentredString if center else c.drawString)(x,y,str(value))

def star(x,y,r,color):
    p=c.beginPath()
    for i in range(10):
        a=math.pi/2+i*math.pi/5
        rr=r if i%2==0 else r*.44
        pt=(x+math.cos(a)*rr,y+math.sin(a)*rr)
        (p.moveTo if i==0 else p.lineTo)(*pt)
    p.close();c.setFillColor(HexColor(color));c.drawPath(p,fill=1,stroke=0)

# Typography and all reported values remain vector text over the farm artwork.
text(W/2,981,'CWrite  /  STUDENT SPOTLIGHT','Bold',11,muted,True)
text(W/2,943,'Our Creative Growth Board','Title',34,ink,True)
text(W/2,916,'Celebrating curiosity, imagination & every little step','Body',14,ink,True)
text(W/2,893,'24-25 OCTOBER 2026','Bold',10.5,muted,True)
star(132,955,10,'#D7A343');star(708,955,10,'#D7A343')

accents=['#D0A047','#91AA81','#85ABAE','#B297C3','#D69B7B']
manifest=[]
cw,ch,gapx,gapy=326,122,22,11
left,top=83,873
for i, ((user,filename), row) in enumerate(zip(selected,rows)):
    col=i%2; rr=i//2; x=left+col*(cw+gapx); y=top-rr*(ch+gapy)-ch
    accent=accents[rr]
    c.setFillColor(HexColor('#E6D7B7'));c.roundRect(x,y-3,cw,ch,16,fill=1,stroke=0)
    c.setFillColor(HexColor('#FFFCF2'));c.setStrokeColor(HexColor(border));c.setLineWidth(.8)
    c.roundRect(x,y,cw,ch,16,fill=1,stroke=1)

    image_path = (DATA/'characters'/filename) if user=='wgg03' else (OLD/'characters'/filename)
    if user=='wgg03':
        item=next(j for j in all_candidates if j['username']==user and j['characterName']=='Pip' and j['imageUrl'].endswith('y_nAcNtCO6OaKQ5_Gvoeh_1lzaZNwv.webp'))
    else:
        item=by_filename[filename]
        assert item['username']==user
        assert any(j['username']==user and j['imageUrl']==item['imageUrl'] for j in all_candidates)
    assert image_path.exists()
    if user in previous_poster:
        prior_path=Path(previous_poster[user]['sourceImage'])
        prior_item=by_filename[prior_path.name]
        assert item['characterId'] != prior_item['characterId'], f'Same previous character for {user}'
        assert item['imageUrl'] != prior_item['imageUrl']
        assert hashlib.sha256(image_path.read_bytes()).digest()!=hashlib.sha256(prior_path.read_bytes()).digest()
    # Original saved character artwork, embedded without retouching or regeneration.
    c.saveState()
    p=c.beginPath();p.roundRect(x+10,y+26,93,86,10)
    c.clipPath(p,stroke=0)
    c.drawImage(ImageReader(str(image_path)),x+10,y+23,93,93,preserveAspectRatio=True,mask='auto')
    c.restoreState()

    text(x+116,y+92,row['name'],'Name',20,blue)
    c.setFillColor(HexColor(accent));c.circle(x+cw-23,y+ch-23,13,fill=1,stroke=0)
    text(x+cw-23,y+ch-27.5,str(i+1),'Title',12,'#FFFFFF',True)
    ops=int(row['meaningfulOperations'])
    text(x+116,y+67,f'{ops:,}','Title',20,ink)
    tx=x+116+pdfmetrics.stringWidth(f'{ops:,}','Title',20)+6
    text(tx,y+68,'creative actions','Body',10,muted)
    c.setFillColor(HexColor('#E8E6D1'));c.roundRect(x+116,y+48,190,7,3.5,fill=1,stroke=0)
    c.setFillColor(HexColor(accent));c.roundRect(x+116,y+48,190*ops/int(rows[0]['meaningfulOperations']),7,3.5,fill=1,stroke=0)
    # Progress milestones are real recorded saves/edits, not a fabricated completion percentage.
    metrics=[(label,value) for label,value in [('Cards saved',row['distinctSavedCharacters']),('Writing edits',row['writingEditSegments']),('Works saved',row['distinctCompletedWorks'])] if int(value)>0]
    c.setStrokeColor(HexColor('#EFE4CC'));c.setLineWidth(.6);c.line(x+14,y+28,x+cw-14,y+28)
    for k,(label,value) in enumerate(metrics):
        mx=x+14+k*(102 if len(metrics)==3 else 152)
        text(mx,y+12,value,'Title',10.5,ink)
        text(mx+pdfmetrics.stringWidth(value,'Title',10.5)+4,y+12,label,'Body',9,muted)
    if len(metrics)==1:
        text(x+166,y+12,'Character explorer','Bold',9,muted)

    portable=DATA/'characters'/f'{user}-featured.webp'
    shutil.copyfile(image_path,portable)
    manifest.append({'rank':i+1,'username':user,'name':row['name'],'creativeActions':ops,
        'savedCharacterCards':int(row['distinctSavedCharacters']),'writingEdits':int(row['writingEditSegments']),
        'savedWorks':int(row['distinctCompletedWorks']),'characterName':item['characterName'],
        'originalImageUrl':item['imageUrl'],'localImage':str(portable)})

text(W/2,183,'Thank you for trying CWrite!','Title',22,ink,True)
text(W/2,159,'Every idea helps our creativity garden grow.','Body',13.5,ink,True)
c.drawImage(ImageReader(str(ROOT/'public/cagent-celebrate-v2.webp')),684,116,width=67,height=78,preserveAspectRatio=True,mask='auto')
c.showPage();c.save()

reader=PdfReader(str(pdf_path));assert len(reader.pages)==1
pdf_text=reader.pages[0].extract_text()
for r in rows[:10]:
    assert r['name'] in pdf_text
    assert f"{int(r['meaningfulOperations']):,}" in pdf_text
assert 'Thank you for trying CWrite!' in pdf_text
assert 'museaiwrite' not in pdf_text.lower()
doc=pdfium.PdfDocument(str(pdf_path));page=doc[0]
page.render(scale=3).to_pil().save(OUT/'cwrite-creative-growth-board-20261025-v2.png')
page.render(scale=1.5).to_pil().save(DATA/'poster-review.png')
page.close();doc.close()
(DATA/'poster-selection.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({'pdf':str(pdf_path),'png':str(OUT/'cwrite-creative-growth-board-20261025-v2.png'),'students':len(manifest),'replacedPreviousCharacters':len(previous_poster),'verifiedNamesAndMetrics':True},ensure_ascii=False))
