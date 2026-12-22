# 과목명 표준화와 검사 — 여러 학교가 쓰는 표기를 기준으로 맞추고, 잘린 이름·붙은 이름이 있으면 학교를 보류한다
import re,collections,pickle,json,glob,unicodedata
from ext import APP
def key(s):
    s=unicodedata.normalize('NFKC',s); s=re.sub(r'[\s·ㆍ・⋅∙‧.,]','',s); s=re.sub(r'(?<=[가-힣)])(?:II|ll|Il|lI|\|\|)$','2',s); s=re.sub(r'(?<=[가-힣)])(?:I|l|\|)$','1',s); return s.replace('진로·','진로')
def build(res,pick):
    cnt=collections.defaultdict(collections.Counter)
    for p in glob.glob(APP+'/**/*.json',recursive=True):
        if json.load(open(p))['schoolId'].split('-')[-1].isdigit(): continue
        for t in json.load(open(p))['tracks']:
            for ph in t['phases']:
                for o in ph['options']: cnt[key(o['subject'])][o['subject']]+=6
    for x in pick:
        for n in {o['subject'] for o in x['fixed']+[o for q in x['groups'] for o in q['options']]}: cnt[key(n)][n]+=1
    for k in list(cnt):      # '융합역사로 …'처럼 유형 글자가 붙은 이름은 표준 이름이 될 수 없다
        m=re.match('(일반|진로|융합)(.+)',k)
        if m and sum(cnt.get(m[2],{}).values())>sum(cnt[k].values()): del cnt[k]
    for p in glob.glob(APP+'/**/*.json',recursive=True):      # 이미 앱에 실린 표기는 바꾸지 않는다
        d=json.load(open(p))
        if d['schoolId'].split('-')[-1].isdigit():
            for nm in {o['subject'] for t in d['tracks'] for ph in t['phases'] for o in ph['options']}:
                if cnt.get(key(nm)): cnt[key(nm)][nm.replace('Ⅱ','II').replace('Ⅰ','I') if nm.replace('Ⅱ','II').replace('Ⅰ','I') in cnt[key(nm)] else nm]+=50
    canon={}
    for k,c in cnt.items():
        if sum(c.values())<4: continue
        n=max(c.items(),key=lambda z:(z[1]+(2 if ' ' in z[0] else 0),z[0]))[0]
        if re.search(r'[가-힣](II|I)$',n): n=re.sub('II$','Ⅱ',n) if n.endswith('II') else re.sub('I$','Ⅰ',n)
        canon[k]=n
    for k,c in cnt.items():      # 드문 과목도 표기는 한 가지로(띄어쓰기 있는 쪽, 많이 쓰는 쪽)
        if k not in canon: ALT[k]=TYPO(max(c.items(),key=lambda z:(z[1]+(2 if ' ' in z[0] else 0),z[0]))[0])
    return canon
ALT={}
TYPO=lambda n:re.sub('II$','Ⅱ',re.sub(r'(?<!I)I$','Ⅰ',n)).replace('셰계','세계').replace('헌대','현대')
NUM2={'대수':0}
def judge(x,canon):
    bad=[]; new=[]
    seen={}
    for o in x['fixed']+[o for q in x['groups'] for o in q['options']]:
        o['subject']=o['subject'].replace('셰계','세계').replace('헌대','현대'); k=key(o['subject'])
        if k in canon: o['name']=canon[k]; continue
        m=re.match('(일반|진로|융합|공통)(.+)',k)      # 유형 글자가 과목 칸에 붙어 읽힌 경우
        if m and m[2] in canon: o['name']=o['subject']=canon[m[2]]; o['category']=o['category'] or {'일반':'일반선택','진로':'진로선택','융합':'융합선택','공통':'공통과목'}[m[1]]; continue
        n=o['subject']; o['name']=ALT.get(k,TYPO(n))
        if k in('연극','체조','육상'): new.append(n); continue
        frag=[c for c in canon if c!=k and (c.endswith(k) or c.startswith(k)) and len(k)>=2 and not re.fullmatch(re.escape(k)+r'\d',c)]
        parts=[c for c in canon if len(c)>=4 and c in k]
        if len(k)<=2 or (frag and len(k)<=6): bad.append(f'잘린 과목명으로 보임: {n}')
        elif any(k.startswith(c) and k[len(c):] in canon for c in canon if len(c)>=4): bad.append(f'붙은 과목명으로 보임: {n}')
        elif sum(len(c) for c in parts)>=len(k)*.75 and len(parts)>=2 and len(k)>14: bad.append(f'붙은 과목명으로 보임: {n}')
        elif x['ocr']: bad.append(f'글자 인식 과목명 확인 필요: {n}')
        else: new.append(n)
    total=len({key(o['subject']) for o in x['fixed']+[o for q in x['groups'] for o in q['options']]})
    if len(set(new))>max(4,total*.12): bad.append(f'처음 보는 과목명이 많음 {len(set(new))}/{total}: {sorted(set(new))[:6]}')
    for q in x['groups']:
        ks=[key(o['subject']) for o in q['options']]
        d=[k for k,v in collections.Counter(ks).items() if v>1]
        if d: bad.append(f'한 묶음에 같은 과목이 두 번: {d[:3]}')
    return bad,sorted(set(new))
if __name__=='__main__':
    res=pickle.load(open('res.pkl','rb')); pick=[next(iter([x for x in v if not x['bad'] and x['cohort']==2026]),None) for v in res.values()]; canon=build(res,[x for x in pick if x])
    ok=0; allnew=collections.Counter()
    for s,v in res.items():
        r=[]
        for x in v:
            if x['bad'] or x['cohort']!=2026: continue
            b,n=judge(x,canon); r.append((len(b),b,n,x['var']))
        if not r: continue
        r.sort(key=lambda z:z[0])
        if r[0][0]==0: ok+=1; allnew.update(r[0][2])
        else: print(s,r[0][3],r[0][1][:3])
    print('이름 검사까지 통과',ok,'| 표준 이름',len(canon)); print('새 과목',allnew.most_common(70))
