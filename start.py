from localweb import *
from uuid import uuid4
import analysis,vision,detector,density,numpy as np,cv2
lock=threading.Lock()
sessions={}
with db() as c:
    c.execute('create table if not exists review(id integer primary key, ts text, camera text, captured text, label text, note text, result text, image blob)')
def create_cfg(d):
    d.setdefault('model',detector.DEFAULT)
    d.setdefault('density',False)
    d.setdefault('precise',False)
    if not isinstance(d['model'],str) or d['model'] not in detector.NAMES or not detector.available(d['model']):
        raise ValueError('行人模型缺失或校验失败，请检查所选权重。')
    if not isinstance(d['density'],bool):raise ValueError('请确认辅助估算选项')
    if not isinstance(d['precise'],bool):raise ValueError('请确认切片精检选项')
    if 'times' in d:
        times=d['times']
        if (not isinstance(times,list) or not 1<=len(times)<=120
                or not all(type(t) in (int,float) and 0<=t<=71400 for t in times)
                or times[0]!=0
                or any(not .1-1e-9<=b-a<=600+1e-9 for a,b in zip(times,times[1:]))):
            raise ValueError('时间轴需含 1–120 个秒数，从 0 开始，递增间隔为 0.1–600 秒。')
        d.setdefault('interval',1)
    for key,lo,hi in [('interval',.1,600),('radius',.2,2.5),('rise',1,999),('dwell',.5,3600),('window',1,3600),('minimum',2,999)]:
        if type(d[key]) not in (int,float) or not lo<=d[key]<=hi:raise ValueError('参数超出范围：'+key)
        if key in ('rise','minimum') and not float(d[key]).is_integer():raise ValueError('人数应为整数')
    for key in ('begin','end'):
        if not re.fullmatch(r'(?:[01][0-9]|2[0-3]):[0-5][0-9]',d[key]):raise ValueError('请检查免提示时段')
    for name in ('roi','exclude'):
        p=d[name]
        if not 3<=len(p)<=32 or not all(len(pt)==2 and all(0<=x<=1 for x in pt) for pt in p) or cv2.contourArea(np.array(p,np.float32))<.0001:raise ValueError('区域至少需要三个有效顶点')
    datetime.fromisoformat(d['stamp'])
    return d


def _frame(batch,raw):
    t0=time.perf_counter()
    i,cfg=batch['i'],batch['cfg']
    if 'times' in cfg and i>=len(cfg['times']):
        raise ValueError('帧数超过所提供的时间轴。')
    t=cfg['times'][i] if 'times' in cfg else i*cfg['interval']
    im=vision._decode(raw)
    independent=cfg.get('independent',False) or ID=='06'
    if not independent and im.shape!=batch.get('shape',im.shape):
        raise ValueError('连续图组请使用同机位、同尺寸图片。')
    # 推理、规则和结果序列化都成功后再提交状态，失败可原序号重试。
    state={} if independent else batch['state'].copy()
    result=analysis.step(ID,im,state,t,cfg)
    result.update(ms=round(1000*(time.perf_counter()-t0)),t=t)
    result=json.loads(json.dumps(result,default=lambda x:x.item(),allow_nan=False))
    if not independent:
        batch.update(state=state,shape=im.shape)
    batch['i']+=1
    return result


def api(path,d):
    if d is None:
        if path=='/api/info':
            models=[dict(id=k,name=v) for k,v in detector.NAMES.items() if detector.available(k)]
            if not models:raise ValueError('未找到校验通过的行人检测模型。')
            return {**CFG,'models':models,'defaultModel':models[0]['id'],
                    'demo':sorted(f.name for f in (BASE/'demo').glob('*') if f.suffix.lower() in ('.jpg','.png','.jpeg'))}
        if path=='/api/log':
            with db() as c:return [dict(r) for r in c.execute('select id, ts,camera,captured,label,note,result from review order by id desc limit 200')]
        if path.startswith('/api/photo/'):
            with db() as c:return c.execute('select image from review where id=?',(int(path.split('/')[-1]),)).fetchone()[0]
    elif path=='/api/new':
        with lock:
            cfg=create_cfg(d)
            if not cfg['density']:density.release()
            if len(sessions)>=8:sessions.pop(next(iter(sessions)))
            sid=uuid4().hex
            sessions[sid]=dict(cfg=cfg,state={},i=0)
            return {'id':sid}
    elif path.startswith('/api/frame/'):
        sid,i=path.split('/')[-2:]
        with lock:
            batch=sessions.get(sid)
            if not batch or int(i)!=batch['i'] or batch['i']>=120:raise ValueError('批次已结束或次序错误，请重试')
            try:
                return _frame(batch,d)
            except Exception as exc:
                if is_memory_error(exc):
                    detector.release()
                    density.release()
                raise
    elif path=='/api/record':
        if d['result'] not in ['确认','误报','证据不足','已处置']:raise ValueError('复核类型错误')
        with db() as c:
            cursor=c.execute('insert into review(ts,camera,captured,label,note,result,image) values (?,?,?,?,?,?,?)',(stamp(),d['camera'][:48],d['captured'][:30],d['label'][:260],d['note'][:300],d['result'],picture(d['image'])))
            return {'id':cursor.lastrowid}
    raise ValueError('请求类型不符')
if __name__=='__main__':serve(api)
