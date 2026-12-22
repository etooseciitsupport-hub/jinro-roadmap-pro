# 맥 내장 글자 인식(Vision) — 쪽 그림에서 낱말과 위치를 얻는다. 쪽별로 저장해 다시 읽지 않는다
import Vision, Quartz, pymupdf, os, json, sys
from Foundation import NSData
W=os.path.dirname(os.path.abspath(__file__))
def ocr_png(b):
    h=Vision.VNImageRequestHandler.alloc().initWithData_options_(NSData.dataWithBytes_length_(b,len(b)),None)
    r=Vision.VNRecognizeTextRequest.alloc().init(); r.setRecognitionLanguages_(['ko-KR','en-US']); r.setRecognitionLevel_(0); r.setUsesLanguageCorrection_(False); r.setMinimumTextHeight_(0.004)
    h.performRequests_error_([r],None); o=[]
    for x in r.results() or []:
        c=x.topCandidates_(1)[0]; bb=x.boundingBox(); o.append((bb.origin.x,1-bb.origin.y-bb.size.height,bb.origin.x+bb.size.width,1-bb.origin.y,str(c.string()),float(c.confidence())))
    return o
def words(p,i,pg):
    q=f'{p}.{i}.ocr.json'
    if os.path.exists(q): return [tuple(x) for x in json.load(open(q))]
    b=pg.get_pixmap(dpi=220).tobytes('png'); R=pg.rect; w=[(a*R.width,b0*R.height,c*R.width,d*R.height,t,cf) for a,b0,c,d,t,cf in ocr_png(b)]
    json.dump(w,open(q,'w'),ensure_ascii=False); return w
if __name__=='__main__':
    import time
    m=json.load(open(W+'/manifest.json')); st=json.load(open(W+'/stat.json'))
    for s in ['개포고등학교','경동고등학교','반포고등학교','한영외국어고등학교','보성여자고등학교','영동고등학교','인창고등학교','자양고등학교']:
        for f,q in m[s]['files']:
            if not q.endswith('.pdf') : continue
            d=pymupdf.open(q); print(s,f[-26:],'쪽',len(d),'글자수',[len(p.get_text().strip()) for p in d][:12],'그림',[len(p.get_images()) for p in d][:12])
    d=pymupdf.open(next(q for f,q in m['경동고등학교']['files'] if q.endswith('pdf')))
    t=time.time(); 
    for i in range(min(len(d),6)):
        w=ocr_png(d[i].get_pixmap(dpi=220).tobytes('png')); print(i,len(w),[x[4] for x in w][:40] if i<6 else '')
    print(round(time.time()-t,1),'초')
