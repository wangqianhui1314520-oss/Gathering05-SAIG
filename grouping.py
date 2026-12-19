"""05 聚集规则。批次内仅记录区域人数、组心及计时信息，不关联个人。"""
from datetime import datetime, timedelta
import math

import cv2
import numpy as np


# 图像纵向的脚点间距受透视压缩；这是近似补偿，不是地面距离标定。
_DEPTH = 1.6
_MAX_GAP = 20  # 秒；只限制组心续时，人数突增仍按完整时间窗计算。
_MIN_SAMPLES = 3


def _clusters(points, radius, minimum):
    """DBSCAN，含自身；半径为两人框高几何平均值的 radius 倍。"""
    if len(points) < minimum:
        return []
    x, y, h = np.asarray(points, dtype=float).T
    visited = np.zeros(len(points), dtype=bool)
    assigned = np.zeros(len(points), dtype=bool)

    def neighbors(i):
        # 逐点查询，避免密集场景建立整张 N×N 距离表。
        d2 = (x - x[i]) ** 2 + (y - y[i]) ** 2
        return np.flatnonzero(d2 <= radius ** 2 * h * h[i] + 1e-12)

    groups = []
    # 固定空间顺序，不让检测置信度排序影响边界点归属。
    for i in sorted(range(len(points)), key=points.__getitem__):
        if visited[i]:
            continue
        visited[i] = True
        near = neighbors(i)
        if len(near) < minimum:
            continue  # 非核心点仍可能被后续组吸收为边界点。
        members = near[~assigned[near]].tolist()
        assigned[members] = True
        # 列表兼作扩展队列；只有核心点能引入新成员。
        for j in members:
            if visited[j]:
                continue
            visited[j] = True
            near = neighbors(j)
            if len(near) >= minimum:
                extra = near[~assigned[near]]
                assigned[extra] = True
                members.extend(extra.tolist())
        if len(members) >= minimum:
            groups.append(members)
    return groups


def _timers(points, groups, previous, t, radius):
    """按组中心位置一对一续时；同时约束相邻位移和累计漂移。"""
    centers = [np.median([points[i] for i in group], axis=0).tolist()
               for group in groups]
    tolerance = min(0.4, 0.75 * radius)
    matches = []
    for i, center in enumerate(centers):
        for j, (anchor, last, _, _) in enumerate(previous):
            drift = max(math.dist(center[:2], p[:2]) / min(center[2], p[2])
                        for p in (last, anchor))
            if drift <= tolerance:
                matches.append((drift, i, j))
    timers = [(p, p, t, 1) for p in centers]
    used, claimed = set(), set()
    for _, i, j in sorted(matches):
        if i not in used and j not in claimed:
            anchor, _, start, samples = previous[j]
            timers[i] = (anchor, centers[i], start, samples + 1)
            used.add(i)
            claimed.add(j)
    return timers


def _quiet(c, t, prev):
    """返回当前是否免提示、两帧间是否经过免提示时段；支持跨日和全天。"""
    if not c.get('timeMute'):
        return False, False
    origin = datetime.fromisoformat(c['stamp'])
    now = origin + timedelta(seconds=t)
    hour, minute = map(int, c['begin'].split(':'))
    begin = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
    if begin > now:
        begin -= timedelta(days=1)
    hour, minute = map(int, c['end'].split(':'))
    end = begin.replace(hour=hour, minute=minute)
    if end <= begin:
        end += timedelta(days=1)
    return now < end, origin + timedelta(seconds=prev) < end


def gather(people, s, t, c):
    """people 为归一化 xyxy+置信度；c['aspect'] 为图宽/图高，t 单位秒。"""
    t = round(t, 6)
    prev = s.get('time', t)
    muted, crossed = _quiet(c, t, prev)
    independent = c.get('independent', False)
    isolated = muted or independent
    reset = isolated or crossed or t < prev
    roi = np.asarray(c['roi'], dtype=np.float32)
    exclude = np.asarray(c['exclude'], dtype=np.float32) if c.get('whitelist') else None
    tags, points, indices = [], [], []
    omitted = 0
    for b in people:
        x, y = float((b[0] + b[2]) / 2), float(b[3])
        if cv2.pointPolygonTest(roi, (x, y), False) < 0:
            label = '区外'
        elif exclude is not None and cv2.pointPolygonTest(exclude, (x, y), False) >= 0:
            label = '排除'
            omitted += 1
        else:
            label = '区域内'
            indices.append(len(tags))
            points.append((x * c.get('aspect', 1), y * _DEPTH, max(1e-6, b[3] - b[1])))
        tags.append(dict(box=b[:4], score=round(b[4], 3), label=label, hot=False, group=0))

    # 突增以监测区内所有有效脚点为准，即使这些人彼此分散。
    n = len(points)
    recent = [] if reset else [(u, v) for u, v in s.get('series', [])
                               if t - u <= c['window'] + 1e-9]
    recent.append((t, n))
    baseline = min(v for _, v in recent)
    growth = n - baseline
    rapid = not isolated and growth >= c['rise']

    groups = _clusters(points, c['radius'], c['minimum'])
    # 稀疏采样、重复时间戳都不能补足稳定观测次数。
    gap = round(t - prev, 6)
    previous = s.get('timers', []) if not reset and 0 < gap <= _MAX_GAP else []
    timers = _timers(points, groups, previous, t, c['radius'])
    observations = [(round(t - start, 6), count) for _, _, start, count in timers]
    longest, samples = max(observations, default=(0, 0))
    stable = [not isolated and count >= _MIN_SAMPLES and seconds >= c['dwell']
              for seconds, count in observations]
    staying = any(stable)
    s.update(time=t, series=[] if isolated else recent, timers=[] if isolated else timers)

    if rapid:
        for idx in indices:
            tags[idx]['hot'] = True
    for number, (members, sustained) in enumerate(zip(groups, stable), 1):
        hot = rapid or sustained
        for i in members:
            tags[indices[i]].update(group=number, label=f'组{number}', hot=hot)

    why = '、'.join(reason for reason, active in
                   [('人数突增', rapid), ('持续围聚', staying)] if active)
    heading = '时段白名单生效' if muted else why or '未触发聚集规则'
    summary = (f'{len(groups)} 组，最长稳定 {longest:g} 秒（连续观测 {samples} 次）' if groups
               else f'未形成 {c["minimum"]} 人近邻组')
    if isolated:
        heading = heading if muted else '独立图片'
        detail = f'{heading} · 区内 {n} 人，{len(groups)} 组；仅统计本张。'
    else:
        if groups and gap > _MAX_GAP:
            summary += f'，间隔超过 {_MAX_GAP} 秒，重新计时'
        elif groups and longest >= c['dwell'] and not staying:
            summary += f'，需至少 {_MIN_SAMPLES} 次观测'
        detail = f'{heading} · 近 {c["window"]} 秒较最低值增加 {growth} 人；{summary}。'
    metrics = {'全图人数': len(tags), '区内有效': n, '聚集人数': sum(map(len, groups)),
               '窗口增长': growth, '最密一组': max(map(len, groups), default=0),
               '持续秒': round(longest, 1), '排除': omitted}
    signals = dict(rise=rapid, stay=staying, muted=muted, baseline=baseline, groups=len(groups))
    return dict(boxes=tags, alarm=bool(why), detail=detail, metrics=metrics, value=n,
                signals=signals)
