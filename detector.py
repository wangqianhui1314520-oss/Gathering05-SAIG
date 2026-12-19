"""行人检测器：YOLOX-M/S、PP-YOLOE-L CrowdHuman / ONNX Runtime CPU，完全离线。"""

import hashlib
from functools import lru_cache
import os
import threading
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

ort.disable_telemetry_events()
NAMES = {"m": "YOLOX-M · COCO", "s": "YOLOX-S · COCO", "pp": "PP-YOLOE-L · CrowdHuman"}
DEFAULT = "m"
MODEL_NAME = NAMES[DEFAULT]
_MODELS = {
    "pp": "a89fc505fd6767627360496a64874057320af2c6ba103dcd8220fffd9a2f5838",
    "s": "c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063",
    "m": "21ff6cfdeb53b013bac2249599e55f00bff3cfdfdab37ed7a4620818c1d15b3f",
}
_SIZE = 640
_CONFIDENCE = 0.30
_NMS_IOU = 0.48
_sessions = {}
_lock = threading.Lock()


def _path(variant):
    if variant not in _MODELS:
        raise ValueError("未知的行人检测器。")
    name = "ppyoloe_l.onnx" if variant == "pp" else f"yolox_{variant}.onnx"
    return Path(__file__).resolve().parent / "models" / name


@lru_cache(maxsize=4)
def _verified(path, digest, size, modified):
    # Cache only the integrity verdict, not the weights. Recheck on size/time changes.
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest() == digest


def available(variant):
    try:
        path = _path(variant)
        stat = path.stat()
        return _verified(path, _MODELS[variant], stat.st_size, stat.st_mtime_ns)
    except (OSError, ValueError):
        return False


def release():
    """释放驻留的检测会话，不影响磁盘上的权重及校验结果。"""
    with _lock:
        _sessions.clear()


def _model(variant=DEFAULT):
    with _lock:
        if variant not in _sessions:
            path = _path(variant)
            if not available(variant):
                raise ValueError(f"{NAMES.get(variant,'行人检测')} 模型校验失败，请检查模型文件。")
            # 帧处理串行。先释放旧模型，再构建下一个会话，避免权重峰值叠加。
            _sessions.clear()
            options = ort.SessionOptions()
            options.enable_cpu_mem_arena = False
            options.enable_mem_pattern = False
            options.intra_op_num_threads = min(os.cpu_count() or 1, 4)
            options.inter_op_num_threads = 1
            options.add_session_config_entry("session.intra_op.allow_spinning", "0")
            _sessions[variant] = ort.InferenceSession(
                str(path), sess_options=options, providers=["CPUExecutionProvider"]
            )
        return _sessions[variant]


def ready(variant=DEFAULT) -> bool:
    """Validate and initialize once; never treat inference errors as an empty frame."""
    try:
        _model(variant)
        return True
    except Exception:
        return False


def _anchors():
    # YOLOX-S/M 的三个输出层按 8、16、32 像素步长依次展平。
    layers = []
    for stride in (8, 16, 32):
        side = _SIZE // stride
        y, x = np.indices((side, side), dtype=np.float32)
        layers.append(np.stack((x, y, np.full_like(x, stride)), axis=-1).reshape(-1, 3))
    return np.vstack(layers)


_GRID = _anchors()


def will_tile(img, precise, variant):
    return bool(precise and variant in ("m", "s") and max(img.shape[:2]) > 800)


def _windows(length):
    """约 20% 重叠。每维至多两块，整张图最多一次全图和四次切片推理。"""
    if length <= 800:
        return [(0, length)]
    size = round(length / 1.8)
    return [(0, size), (length - size, length)]


def _proposals(model, image, left, top, right, bottom):
    """一次前向计算。返回原图像素坐标下的候选行人框及分数。"""
    width, height = right - left, bottom - top
    scale = _SIZE / max(width, height)
    w, h = max(1, int(width * scale)), max(1, int(height * scale))
    # 官方导出的模型使用 BGR 0..255 和右、下填充，而非居中填充或 RGB / 255。
    padded = np.full((_SIZE, _SIZE, 3), 114, dtype=np.uint8)
    cv2.resize(image[top:bottom, left:right], (w, h), dst=padded[:h, :w])
    tensor = np.ascontiguousarray(padded.transpose(2, 0, 1)[None], dtype=np.float32)
    pred = model.run(None, {"images": tensor})[0][0]
    scores = pred[:, 4] * pred[:, 5]  # objectness × COCO person
    selected = scores >= _CONFIDENCE
    if not selected.any():
        return np.empty((0, 5), dtype=np.float32)
    rows, grid = pred[selected], _GRID[selected]
    step = grid[:, 2:] * np.array([width / w, height / h], dtype=np.float32)
    centers = (rows[:, :2] + grid[:, :2]) * step
    radii = np.exp(rows[:, 2:4]) * step / 2
    boxes = np.column_stack((centers - radii, centers + radii, scores[selected]))
    # 内部切片边缘的半身框容易重复计数，交给相邻切片和整图判断。
    margin = 4 / scale
    x1, y1, x2, y2 = boxes[:, :4].T
    valid = ((left == 0) | (x1 > margin)) & ((top == 0) | (y1 > margin))
    valid &= (right == image.shape[1]) | (x2 < width - margin)
    valid &= (bottom == image.shape[0]) | (y2 < height - margin)
    boxes = boxes[valid]
    boxes[:, :4] += (left, top, left, top)
    return boxes


def _merge(boxes, width, height, nms=_NMS_IOU):
    if len(boxes) == 0:
        return []
    bounds = np.array([width, height, width, height], dtype=np.float32)
    np.clip(boxes[:, :4], 0, bounds, out=boxes[:, :4])
    wh = boxes[:, 2:4] - boxes[:, :2]
    valid = (wh > 1).all(axis=1) & np.isfinite(boxes).all(axis=1)
    if not valid.any():
        return []
    boxes = boxes[valid]
    xywh = np.column_stack((boxes[:, :2], wh[valid]))
    indices = cv2.dnn.NMSBoxes(xywh.tolist(), boxes[:, 4].tolist(), 0.0, nms)
    kept = boxes[np.asarray(indices, dtype=int).ravel()]
    kept[:, :4] /= bounds
    return kept.tolist()


_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)
PP_THRESHOLD = 0.40


def _crowdhuman(model, img):
    # PaddleDetection EvalReader: 不保持长宽比，RGB，ImageNet 标准化。
    rgb = cv2.resize(img, (_SIZE, _SIZE), interpolation=cv2.INTER_CUBIC)[:, :, ::-1]
    norm = (rgb.astype(np.float32) / 255.0 - _MEAN) / _STD
    tensor = np.ascontiguousarray(norm.transpose(2, 0, 1)[None])
    boxes, scores = model.run(["boxes", "scores"], {"image": tensor})
    if boxes.shape != (1, 8400, 4) or scores.shape != (1, 8400):
        raise RuntimeError("PP-YOLOE-L 输出维度异常")
    if not (np.isfinite(boxes).all() and np.isfinite(scores).all()):
        raise RuntimeError("PP-YOLOE-L 输出数值异常")
    keep = np.flatnonzero(scores[0] >= PP_THRESHOLD)
    if len(keep) > 1000:
        keep = keep[np.argsort(-scores[0, keep])[:1000]]
    proposals = np.column_stack((boxes[0, keep], scores[0, keep]))
    return _merge(proposals, _SIZE, _SIZE, nms=0.60)


def detect(img, precise=False, *, variant=DEFAULT) -> list[list[float]]:
    """BGR uint8 单帧 → [左, 上, 右, 下, 分数] 列表，坐标与分数均为 0..1。"""
    if img is None or img.size == 0:
        return []
    if img.ndim != 3 or img.shape[2] != 3 or img.dtype != np.uint8:
        raise ValueError("需要三通道 BGR uint8 图像")
    model = _model(variant)
    if variant == "pp":
        return _crowdhuman(model, img)
    height, width = img.shape[:2]
    candidates = [_proposals(model, img, 0, 0, width, height)]
    if will_tile(img, precise, variant):
        for top, bottom in _windows(height):
            for left, right in _windows(width):
                candidates.append(_proposals(model, img, left, top, right, bottom))
    return _merge(np.vstack(candidates), width, height)
