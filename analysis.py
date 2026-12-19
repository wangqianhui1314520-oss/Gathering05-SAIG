"""05：区分逐图行人检测、可选密度估计与按时间聚集判定。"""
import detector
import density
from grouping import gather


def step(project, im, s, t, c):
    if project != '05':
        raise ValueError("此版本仅用于 05 聚集趋势研判。")
    model = c.get('model', detector.DEFAULT)
    use_density = c.get('density', False)
    if not use_density:
        density.release()
    precise = detector.will_tile(im, c.get('precise', False), model)
    people = detector.detect(im, precise=precise, variant=model)
    estimate = None
    if use_density:
        # 估算值不替代任何脚点。先推理再更新状态，推理失败可以重试本帧。
        estimate = round(float(density.estimate(im).sum()), 1)
    result = gather(people, s, t, {**c, 'aspect': im.shape[1] / im.shape[0]})
    result['model'] = detector.NAMES[model]
    result['precise'] = precise
    if estimate is not None:
        result['density'] = estimate
    return result
