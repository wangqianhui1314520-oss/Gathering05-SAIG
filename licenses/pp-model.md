# PP-YOLOE-L · CrowdHuman（05 增强版）

- [PaddleDetection 官方模型表](https://github.com/PaddlePaddle/PaddleDetection/blob/release/2.9/configs/pphuman/README.md) 的 CrowdHuman 行人单类模型，不是聚集事件分类器。所用实现参照 PaddlePaddle Authors 的 PaddleDetection release/2.9；[Apache-2.0](PaddleDetection-LICENSE.txt)。
- 原件：[ppyoloe_crn_l_36e_crowdhuman.pdparams](https://paddledet.bj.bcebos.com/models/ppyoloe_crn_l_36e_crowdhuman.pdparams)。大小 212847568 字节。校验服务器元数据 MD5 3fbf1c08a2accd016f639ca503441158 和 CRC32 1624596786。原件 SHA256 60da0b0d6b4bfa01507b21affd412c4173ab46bcd034b85406864da53454e9f3。
- 已按官方配置转换为离线 ONNX 推理图，折叠 BN 和 RepVGG 分支，保留 753 个权重张量的信息，框筛选和 NMS 在图外进行；未重新训练。导出脚本在 ../../增强验证/work/export.py，读取同目录 pp_L.verified.pdparams。ONNX 完整性检查通过，未作 Paddle 原生输出的逐值等价验证。
- models/ppyoloe_l.onnx，205072316 字节，SHA256 a89fc505fd6767627360496a64874057320af2c6ba103dcd8220fffd9a2f5838。
- RGB、640×640、双三次插值，ImageNet 标准化；输出 8400 个候选及分数，置信度阈值 0.40、NMS IoU 0.60。模型提供行人框，后续聚集由 grouping.py 对脚点进行尺度自适应 DBSCAN 和跨帧组心稳定性判定。
