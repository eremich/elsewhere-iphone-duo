// Table textures → KTX2 (Basis Universal), 2K with mipmaps.
// Sources (CC0), downloaded by hand into one folder passed as the first argument:
//   ambientCG  Travertine004_2K-JPG  (Color, NormalGL, Roughness)       https://ambientcg.com/a/Travertine004
//   Poly Haven smoked_walnut_veneer 2k (diff, nor_gl, rough jpg)         https://polyhaven.com/a/smoked_walnut_veneer
// Usage: node scripts/build-textures.mjs <source folder>
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { encodeToKTX2 } from "ktx2-encoder";

const src = process.argv[2];
if (!src) throw new Error("pass the folder with the downloaded source images");

const SETS = {
  travertine: {
    color: "trav/Travertine004_2K-JPG_Color.jpg",
    normal: "trav/Travertine004_2K-JPG_NormalGL.jpg",
    rough: "trav/Travertine004_2K-JPG_Roughness.jpg",
  },
  walnut: { color: "walnut_diff.jpg", normal: "walnut_nor_gl.jpg", rough: "walnut_rough.jpg" },
};

const imageDecoder = async (buffer) => {
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
};

for (const [name, maps] of Object.entries(SETS)) {
  const out = join("public", "textures", name);
  await mkdir(out, { recursive: true });
  for (const [kind, file] of Object.entries(maps)) {
    const input = await sharp(await readFile(join(src, file))).resize(2048, 2048, { fit: "fill" }).png().toBuffer();
    // colour: ETC1S, small and perceptual (sRGB); normals: UASTC, ETC1S smears them; roughness: ETC1S linear
    const opts = {
      color: { isUASTC: false, qualityLevel: 200, compressionLevel: 2, isPerceptual: true },
      normal: { isUASTC: true, isNormalMap: true, isPerceptual: false, needSupercompression: true, enableRDO: true, rdoQualityLevel: 2 },
      rough: { isUASTC: false, qualityLevel: 160, compressionLevel: 2, isPerceptual: false },
    }[kind];
    const ktx = await encodeToKTX2(new Uint8Array(input), { ...opts, generateMipmap: true, imageDecoder });
    await writeFile(join(out, `${kind}.ktx2`), ktx);
    console.log(`${name}/${kind}.ktx2  ${(ktx.byteLength / 1024).toFixed(0)} KB`);
  }
}
