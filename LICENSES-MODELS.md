# Photo Studio — Open-Source Model Registry & Licenses

All Photo Studio neural models run locally on the host machine and are downloaded on demand into the local `/models` directory with SHA-256 checksum verification. Review the license terms of each model before enabling it, especially for commercial deployments.

| Model ID | Name | Category | Version / Format | Approx. Size | License | Commercial Use | Upstream Project |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `realesrgan_x4plus` | Real-ESRGAN x4plus | Enhance / Upscale 4× | v0.2.5 / ONNX | ~67 MB | BSD-3-Clause | Permitted | `xinntao/Real-ESRGAN` |
| `realesrgan_x2plus` | Real-ESRGAN x2plus (Light) | Enhance / Upscale 2× | v0.2.1 / ONNX | ~67 MB | BSD-3-Clause | Permitted | `xinntao/Real-ESRGAN` |
| `rembg_isnet` | ISNet General Use | Background Removal | v1.0 / ONNX | ~176 MB | Apache-2.0 | Permitted | `xuebinqin/DIS` / `danielgatis/rembg` |
| `birefnet_general` | BiRefNet General Lite | Background Removal (High-Detail Hair) | v1.0 / ONNX | ~224 MB | MIT | Permitted | `ZhengPeng7/BiRefNet` |
| `lama_inpaint` | LaMa Inpainting (`lama-fourier`) | Background Magic Eraser / Repair | v1.0 / ONNX | ~196 MB | Apache-2.0 | Permitted | `advimman/lama` / `Sanster/IOPaint` |
| `gfpgan_v1_4` | GFPGAN v1.4 (Part B) | Face Restore | v1.4 / ONNX | ~348 MB | Apache-2.0 | Permitted | `TencentARC/GFPGAN` |
| `codeformer` | CodeFormer (Part B) | Face Restore (Fidelity Control) | v0.1.0 / ONNX | ~376 MB | **S-Lab License 1.0 (Non-Commercial)** | **NO — Non-Commercial Research / Personal Only** | `sczhou/CodeFormer` |
| `ddcolor` | DDColor Paper / Artistic (Part C) | B&W Photo Colorization | v1.0 / ONNX | ~230 MB | Apache-2.0 | Permitted | `piddnad/DDColor` |

## Important License Notices
- **CodeFormer (`S-Lab License 1.0`):** Strictly restricted to non-commercial, personal, or academic evaluation unless a commercial license is obtained directly from S-Lab / Nanyang Technological University. Do **not** enable or bundle `codeformer` in a commercial service without authorization.
- **GFPGAN (`Apache-2.0`), BiRefNet (`MIT`), LaMa (`Apache-2.0`), ISNet (`Apache-2.0`), Real-ESRGAN (`BSD-3-Clause`):** Open-source licenses permitting both personal and commercial self-hosting subject to their attribution/license notices.
- **Fast Fallback (`realesrgan-ncnn-vulkan`):** MIT-licensed native binary alternative if system PyTorch/ONNX execution is unavailable.
- **Application License:** This repository itself is licensed under **AGPL-3.0** (see [LICENSE](./LICENSE)).
